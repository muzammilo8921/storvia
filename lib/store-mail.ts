import nodemailer from 'nodemailer';
import { lookup } from 'node:dns/promises';
import { prisma } from './prisma';
import { encryptCredentials, decryptCredentials } from './payment-connections';
import { sanitizeHeaderValue } from './sanitize';
import { isImpersonatingSenderName } from './slug-guard';
import { isPrivateIp } from './private-ip';

export const MAIL_PRESETS: Record<string,{label:string;host:string;port:number;help:string}> = {
  gmail:{label:'Gmail',host:'smtp.gmail.com',port:587,help:'Google Account → Security → App passwords. Paste the 16-character app password, never your normal password.'},
  outlook:{label:'Outlook / Hotmail',host:'smtp.office365.com',port:587,help:'Use an app password if two-step verification is on.'},
  yahoo:{label:'Yahoo',host:'smtp.mail.yahoo.com',port:587,help:'Yahoo Account Security → Generate app password.'},
  zoho:{label:'Zoho',host:'smtp.zoho.com',port:587,help:'Use a Zoho app-specific password.'},
  custom:{label:'Custom SMTP',host:'',port:587,help:'Your mail provider SMTP host. App password recommended.'},
};
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|0\.)|\.(localhost|local|internal|home\.arpa)\.?$/i; // x.localhost / host.local. dodged the ^localhost anchor (DNS pin still blocked send, save/test lied)
export function validateSmtpHost(host:string,port:number){
  host=host.trim().toLowerCase();
  if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)||PRIVATE.test(host)) throw new Error('Enter a valid public SMTP host.');
  if(![465,587,2525].includes(port)) throw new Error('Port must be 465, 587 or 2525.');
  return host;
}
/** A public-looking hostname can still resolve to a private address
 *  (seller-supplied custom SMTP = SSRF surface). Resolve and refuse
 *  private/loopback/link-local answers before we ever connect. DNS
 *  failure is not fatal here — the SMTP verify below reports it honestly. */
export async function assertPublicSmtpHost(host:string){
  let addrs:{address:string}[]=[];
  try{addrs=await lookup(host,{all:true});}catch{return;}
  // ANY private answer refuses: mixed public+private DNS is rebinding
  // bait — the SMTP client may pick the private address.
  if(addrs.length&&addrs.some(a=>isPrivateIp(a.address)))
    throw new Error('Enter a valid public SMTP host.');
}
function transport(host:string,port:number,username:string,password:string,address?:string){
  // DNS-rebinding pin: when `address` is given we connect to that exact
  // pre-validated public IP instead of letting the SMTP client resolve
  // the hostname again at connect time (a second resolution could flip
  // to a private address after assertPublicSmtpHost passed — TOCTOU).
  // TLS SNI + certificate identity stay bound to the real hostname, and
  // EHLO uses the hostname, so providers see a normal connection.
  return nodemailer.createTransport({host:address||host,port,secure:port===465,requireTLS:port===587||port===2525,
    name:host,
    auth:{user:username,pass:password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
    tls:{servername:host,minVersion:'TLSv1.2'}});
}
/** Resolve once, refuse ANY private answer (mixed answers = rebinding
 *  bait), return up to 3 public addresses (IPv4 first) to pin connects
 *  to. Throws the same seller-facing error as the host validation. */
export async function pinnedSmtpAddresses(host:string):Promise<string[]>{
  let addrs:{address:string;family:number}[]=[];
  try{addrs=await lookup(host,{all:true});}catch{addrs=[];}
  if(!addrs.length||addrs.some(a=>isPrivateIp(a.address)))
    throw new Error('Enter a valid public SMTP host.');
  const sorted=[...addrs].sort((a,b)=>a.family-b.family);
  return [...new Set(sorted.map(a=>a.address))].slice(0,3);
}
const SMTP_CONN_ERRORS=new Set(['ECONNECTION','ETIMEDOUT','ESOCKET','ECONNRESET','ECONNREFUSED','EAI_AGAIN','ENOTFOUND','EGREETING','ETLS']);
/** Run `fn` against a transport pinned to a validated public IP,
 *  trying the next pinned address only on connection-level failure
 *  (auth/envelope errors would fail identically on every address). */
export async function withPinnedSmtp<T>(host:string,port:number,username:string,password:string,
  fn:(t:ReturnType<typeof nodemailer.createTransport>)=>Promise<T>):Promise<T>{
  const addresses=await pinnedSmtpAddresses(host);
  let lastError:any=null;
  for(const address of addresses){
    try{return await fn(transport(host,port,username,password,address));}
    catch(e:any){lastError=e;
      if(!SMTP_CONN_ERRORS.has(String(e?.code||'').toUpperCase()))throw e;}
  }
  throw lastError;
}
/** Secret-free, seller-actionable label for a store-mail failure. */
export function storeMailError(e:any):string{
  const code=String(e?.code||'').toUpperCase();
  if(code==='STORE_MAIL_HOST_UNTRUSTED')return 'Saved mail host is not your provider or your own domain, so it was not used. Reconnect your mail with the provider SMTP host (e.g. smtp.gmail.com).';
  if(code==='EAUTH')return 'The mail provider rejected the sign-in. Check the email and use a fresh app password (not your normal password).';
  if(['ECONNECTION','ETIMEDOUT','ESOCKET','ECONNRESET','ECONNREFUSED','EAI_AGAIN','ENOTFOUND','EGREETING','ETLS'].includes(code))
    return 'Could not reach the mail server. Check the SMTP host and port, then try again.';
  return 'Mail could not be sent. Check the email, app password and provider settings.';
}
// Circuit breaker: when a store's mail is broken, every send would otherwise
// pay a full SMTP timeout before the platform fallback — fatal inside a
// 1,000-recipient campaign loop. After a failure, skip store mail for
// 5 minutes (per server instance); saving new settings or a manual test
// (force) clears it immediately.
const downUntil=new Map<string,number>();
export function clearStoreMailBreaker(storeId:string){downUntil.delete(storeId);}

/** Shared mailbox domains: same-domain is not ownership — a login on
 *  one of these must send only as itself, and only through that
 *  provider's own SMTP hosts. */
export const SHARED_MAILBOX_DOMAINS = new Set([
  'gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','msn.com',
  'yahoo.com','ymail.com','icloud.com','me.com','mac.com','aol.com',
  'proton.me','protonmail.com','zoho.com','gmx.com','gmx.net','gmx.de',
  'mail.com','yandex.com','yandex.ru','fastmail.com','tutanota.com','tuta.com',
  'qq.com','163.com','126.com','rediffmail.com','inbox.com','hushmail.com',
]);
const SHARED_PROVIDER_HOSTS: Record<string,string[]> = {
  'gmail.com':['smtp.gmail.com'],'googlemail.com':['smtp.gmail.com'],
  'outlook.com':['smtp.office365.com','smtp-mail.outlook.com'],
  'hotmail.com':['smtp.office365.com','smtp-mail.outlook.com'],
  'live.com':['smtp.office365.com','smtp-mail.outlook.com'],
  'msn.com':['smtp.office365.com','smtp-mail.outlook.com'],
  'yahoo.com':['smtp.mail.yahoo.com'],'ymail.com':['smtp.mail.yahoo.com'],
  'icloud.com':['smtp.mail.me.com'],'me.com':['smtp.mail.me.com'],'mac.com':['smtp.mail.me.com'],
  'aol.com':['smtp.aol.com'],
  'proton.me':['smtp.protonmail.ch'],'protonmail.com':['smtp.protonmail.ch'],
  'zoho.com':['smtp.zoho.com','smtp.zoho.eu','smtp.zoho.in','smtp.zoho.com.au','smtp.zoho.jp'],
  'gmx.com':['mail.gmx.com'],'gmx.net':['mail.gmx.net'],'gmx.de':['mail.gmx.de'],
  'mail.com':['smtp.mail.com'],
  'yandex.com':['smtp.yandex.com'],'yandex.ru':['smtp.yandex.ru'],
  'fastmail.com':['smtp.fastmail.com'],
  'tutanota.com':['mail.tutanota.com'],'tuta.com':['mail.tuta.com'],
  'qq.com':['smtp.qq.com'],'163.com':['smtp.163.com'],'126.com':['smtp.126.com'],
  'rediffmail.com':['smtp.rediffmail.com'],
  'inbox.com':['smtp.inbox.com'],'hushmail.com':['smtp.hushmail.com'],
};
/** Known mail relays/hosts a custom-domain login may legitimately send
 *  through (Google Workspace, Microsoft 365, Zoho, Brevo, SES, cPanel
 *  hosts, …). Anything else must be on the sender's own domain. */
const KNOWN_RELAY_SUFFIXES = [
  'google.com','office365.com','outlook.com','zoho.com','zoho.eu','zoho.in',
  'yahoo.com','me.com','aol.com','protonmail.ch','fastmail.com',
  'gmx.com','gmx.net','gmx.de','mail.com','yandex.com','yandex.ru',
  'brevo.com','sendinblue.com','sendgrid.net','mailgun.org','amazonses.com',
  'postmarkapp.com','sparkpostmail.com','mailjet.com','elasticemail.com',
  'smtp2go.com','mailersend.net','resend.com','mandrillapp.com','sendpulse.com',
  'hostinger.com','privateemail.com','titan.email','rackspace.com',
  'dreamhost.com','bluehost.com','secureserver.net','ionos.com','strato.de',
  'ovh.net','ovh.com','mailtrap.io','siteground.biz','namecheap.com',
];
/** Sender-domain host binding: verifying against an attacker-run SMTP
 *  server proves nothing about owning the From domain (their server
 *  accepts any password they invent, then sends as ceo@bank.com).
 *  The host must be the provider's own (shared mailbox), on the
 *  sender's domain, or a known relay. */
export function smtpHostAllowedForSender(host:string, usernameDomain:string):boolean{
  const h=host.trim().toLowerCase(), d=usernameDomain.trim().toLowerCase();
  if(!h||!d) return false;
  if(SHARED_MAILBOX_DOMAINS.has(d))
    return (SHARED_PROVIDER_HOSTS[d]||[]).includes(h);
  if(h===d||h.endsWith('.'+d)) return true;
  return KNOWN_RELAY_SUFFIXES.some(sfx=>h===sfx||h.endsWith('.'+sfx));
}

export async function saveStoreMail(storeId:string,input:any){
  const provider=MAIL_PRESETS[input.provider]?input.provider:'custom';
  const preset=MAIL_PRESETS[provider];
  const host=validateSmtpHost(String(input.host||preset.host),Number(input.port||preset.port));
  const port=Number(input.port||preset.port);
  const username=String(input.username||'').trim().toLowerCase();
  const fromEmail=String(input.fromEmail||username).trim().toLowerCase();
  const replyTo=String(input.replyTo||'').trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(username)||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fromEmail)
    ||(replyTo&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo))) throw new Error('Enter valid email addresses.');
  // Sender-domain binding: From must be on the authenticated account's
  // domain. A seller SMTP login must never send as another domain
  // (bank/platform/brand spoofing) just because a provider allows it.
  if(fromEmail.split('@')[1]!==username.split('@')[1])
    throw new Error('From email must use the same domain as your mail login.');
  // Shared mailbox domains: same-domain is not ownership — a Gmail
  // login must not send as another Gmail address (victim/brand spoof
  // where a provider honours the From). Own-domain aliases stay allowed.
  if(SHARED_MAILBOX_DOMAINS.has(username.split('@')[1])&&fromEmail!==username)
    throw new Error('From email must be your own mail login address for Gmail/Outlook/Yahoo-style accounts.');
  // Reply-To is where shoppers send order details/codes: same binding,
  // else a seller login could route replies to a foreign lookalike inbox.
  if(replyTo&&(replyTo.split('@')[1]!==username.split('@')[1]
    ||(SHARED_MAILBOX_DOMAINS.has(username.split('@')[1])&&replyTo!==username)))
    throw new Error('Reply-to email must use the same domain as your mail login.');
  if(!smtpHostAllowedForSender(host,username.split('@')[1]))
    throw new Error('SMTP host must belong to your mail provider or your own domain (e.g. smtp.gmail.com for Gmail, or mail.yourdomain.com).');
  // Display-name impersonation: inbox shows the name first.
  if(isImpersonatingSenderName(input.fromName))
    throw new Error('Sender name cannot claim to be Storvia or an official/security/billing team. Use your store name.');
  const existing=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  const password=String(input.appPassword||'').replace(/\s+/g,'')
    ||(existing?.encryptedPassword?String(decryptCredentials(existing.encryptedPassword)?.password||''):'');
  if(!password) throw new Error('App password is required.');
  if(host==='smtp.gmail.com'&&password.length!==16)
    throw new Error('Gmail needs a 16-character App Password, not the normal password.');
  await assertPublicSmtpHost(host);
  // Verify BEFORE saving when the connection itself changed: a wrong app
  // password must never replace a working connection or show as
  // "connected" while every order email fails. Alert/name-only edits skip
  // verification so a provider blip cannot block them.
  const connChanged=!existing||existing.host!==host||existing.port!==port
    ||existing.username!==username||!!String(input.appPassword||'').trim();
  if(connChanged){
    try{await withPinnedSmtp(host,port,username,password,t=>t.verify());}
    catch(e:any){throw new Error(storeMailError(e));}
  }
  const data={provider,host,port,username,fromEmail,
    fromName:sanitizeHeaderValue(String(input.fromName||''),80),replyTo,
    alerts:JSON.stringify(input.alerts||{}),status:'connected',
    lastVerifiedAt:connChanged?new Date():(existing?.lastVerifiedAt??null),
    encryptedPassword:encryptCredentials({password})};
  const row=await (prisma as any).storeEmailConnection.upsert({where:{storeId},create:{storeId,...data},update:data});
  clearStoreMailBreaker(storeId);
  return publicStoreMail(row);
}
/** Stored alert prefs: absent/empty keeps defaults (alert on);
 *  corrupt/non-object or wrong-type "false" must not re-enable an
 *  alert the seller turned off. */
export function parseStoreMailAlerts(raw:unknown):Record<string,boolean>{
  if(raw===undefined||raw===null||raw==='')return{};
  let o:any=raw;
  if(typeof raw==='string'){try{o=JSON.parse(raw)}catch{return{newSubscriber:false}}}
  if(!o||typeof o!=='object'||Array.isArray(o))return{newSubscriber:false};
  const out:Record<string,boolean>={};
  for(const[k,v]of Object.entries(o))
    out[k]=v===true||v==='true'||v===1||v==='1';
  return out;
}
export function publicStoreMail(row:any){
  if(!row) return null;
  const alerts=parseStoreMailAlerts(row.alerts);
  return {provider:row.provider,host:row.host,port:row.port,username:row.username,fromEmail:row.fromEmail,
    fromName:row.fromName,replyTo:row.replyTo,status:row.status,alerts,hasPassword:!!row.encryptedPassword,
    lastVerifiedAt:row.lastVerifiedAt};
}
export async function getStoreMail(storeId:string){
  const row=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  return publicStoreMail(row);
}
/** Returns null when no usable store mail is connected (caller falls back
 *  to platform mail); throws on a real send failure (caller decides
 *  fallback vs. surfacing — see sendMail in lib/mailer.ts). */
export async function sendViaStoreMail(storeId:string,to:string,subject:string,html:string,text?:string,headers?:Record<string,string>,opts:{force?:boolean}={}){
  if(!opts.force&&(downUntil.get(storeId)||0)>Date.now()) return null;
  const row=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  if(!row?.encryptedPassword||row.status!=='connected') return null;
  // Legacy rows saved before the host binding: never route order mail
  // (customer PII) or the saved password through a foreign SMTP server
  // that merely accepts it. Throwing lets sendMail fall back to
  // platform mail; the test button surfaces the reconnect message.
  if(!smtpHostAllowedForSender(String(row.host||''),String(row.username||'').split('@')[1]||''))
    throw Object.assign(new Error('Saved mail host is not trusted for this sender.'),{code:'STORE_MAIL_HOST_UNTRUSTED'});
  const cred=decryptCredentials(row.encryptedPassword);
  if(!cred?.password){downUntil.set(storeId,Date.now()+5*60_000);
    throw Object.assign(new Error('Saved mail password could not be read. Reconnect your mail.'),{code:'STORE_MAIL_UNREADABLE'});}
  // Legacy rows saved before the domain binding: fall back to the
  // authenticated address rather than sending as a foreign domain.
  const fromAddr=(String(row.fromEmail||'').toLowerCase().split('@')[1]
    !==String(row.username||'').toLowerCase().split('@')[1]
    ||SHARED_MAILBOX_DOMAINS.has(String(row.username||'').toLowerCase().split('@')[1])
      &&row.fromEmail.toLowerCase()!==row.username.toLowerCase())
    ?row.username:row.fromEmail;
  const fromName=isImpersonatingSenderName(row.fromName)?'':row.fromName;
  try{
    await withPinnedSmtp(row.host,row.port,row.username,cred.password,t=>t.sendMail({from:fromName?`"${sanitizeHeaderValue(fromName,80)}" <${fromAddr}>`:fromAddr,
      // Legacy rows: a foreign-domain Reply-To is dropped, never honoured.
      replyTo:(row.replyTo&&String(row.replyTo).toLowerCase().split('@')[1]
        ===String(row.username||'').toLowerCase().split('@')[1]
        &&!(SHARED_MAILBOX_DOMAINS.has(String(row.username||'').toLowerCase().split('@')[1])
          &&String(row.replyTo).toLowerCase()!==String(row.username).toLowerCase()))
        ?row.replyTo:undefined,to,subject:sanitizeHeaderValue(subject,300),html,text,headers}));
  }catch(e:any){
    // Recipient rejection is about the address, not the connection —
    // don't trip the breaker for one bad mailbox.
    if(String(e?.code||'').toUpperCase()!=='EENVELOPE')downUntil.set(storeId,Date.now()+5*60_000);
    throw e;
  }
  downUntil.delete(storeId);
  await (prisma as any).storeEmailConnection.update({where:{storeId},data:{lastVerifiedAt:new Date()}}).catch(()=>{});
  return {sent:true,via:'store'};
}
export async function logEmail(storeId:string|null,key:string,to:string,subject:string,status:string,error=''){
  await (prisma as any).emailLog.create({data:{storeId,templateKey:key,toEmail:to,subject:subject.slice(0,300),status,error:error.slice(0,500)}}).catch(()=>{});
}
