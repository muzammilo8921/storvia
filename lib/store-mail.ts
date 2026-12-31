import nodemailer from 'nodemailer';
import { lookup } from 'node:dns/promises';
import { prisma } from './prisma';
import { encryptCredentials, decryptCredentials } from './payment-connections';
import { sanitizeHeaderValue, sanitizeDisplayName } from './sanitize';
import { singleMailAddress, cleanMailHeaders } from './mail-boundary'; // dec30-next95
import { isImpersonatingSenderName } from './slug-guard';
import { isPrivateIp } from './private-ip';
import { isOnValue } from './validation'; // dec30-next83
import { isUndeliverableEmail } from './whatsapp-otp-shared'; // dec31-next117

export const MAIL_PRESETS: Record<string,{label:string;host:string;port:number;help:string}> = {
  gmail:{label:'Gmail',host:'smtp.gmail.com',port:587,help:'Google Account → Security → App passwords. Paste the 16-character app password, never your normal password.'},
  outlook:{label:'Outlook / Hotmail',host:'smtp.office365.com',port:587,help:'Use an app password if two-step verification is on.'},
  yahoo:{label:'Yahoo',host:'smtp.mail.yahoo.com',port:587,help:'Yahoo Account Security → Generate app password.'},
  zoho:{label:'Zoho',host:'smtp.zoho.com',port:587,help:'Use a Zoho app-specific password.'},
  custom:{label:'Custom SMTP',host:'',port:587,help:'Your mail provider SMTP host. App password recommended.'},
};
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|0\.)|\.(localhost|local|internal|home\.arpa)\.?$/i; // x.localhost / host.local. dodged the ^localhost anchor (DNS pin still blocked send, save/test lied)
export function validateSmtpHost(host:string,port:number){
  host=host.trim().toLowerCase().replace(/\.+$/,''); // trailing dot = same host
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

/** Canonical mail domain: case + trailing dot are the same identity
 *  (gmail.com. split the shared-mailbox check, dec30-next82). */
export const canonicalMailDomain=(v:unknown)=>
  String(v||'').trim().toLowerCase().replace(/\.+$/,'');
const canonicalMailAddress=(v:unknown)=>{
  const s=String(v||'').trim().toLowerCase();
  const at=s.lastIndexOf('@');
  return at<1?s:`${s.slice(0,at)}@${canonicalMailDomain(s.slice(at+1))}`;};

/** Shared mailbox domains: same-domain is not ownership — a login on
 *  one of these must send only as itself, and only through that
 *  provider's own SMTP hosts. Regional spellings (outlook.co.uk,
 *  hotmail.fr, yahoo.co.in, zoho.eu, gmx.at, yandex.kz…) are the same
 *  shared identity as the .com — next82: they were absent, so a login
 *  could send as another mailbox on the same shared domain. */
export const SHARED_MAILBOX_DOMAINS = new Set([
  'gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','msn.com',
  'yahoo.com','ymail.com','icloud.com','me.com','mac.com','aol.com',
  'proton.me','protonmail.com','protonmail.ch','zoho.com','zoho.eu','zoho.in',
  'zoho.com.au','zoho.jp','gmx.com','gmx.net','gmx.de','gmx.at','gmx.ch',
  'mail.com','yandex.com','yandex.ru','yandex.kz','yandex.by',
  'fastmail.com','fastmail.fm','tutanota.com','tutanota.de','tuta.com',
  'qq.com','163.com','126.com','rediffmail.com','inbox.com','hushmail.com',
  'mail.ru','rambler.ru','ukr.net','i.ua','naver.com','daum.net','hanmail.net',
  'sina.com','sohu.com','yeah.net','foxmail.com','aliyun.com','web.de',
  't-online.de','orange.fr','free.fr','sfr.fr','laposte.net','libero.it',
  'wp.pl','o2.pl','interia.pl','seznam.cz','centrum.cz','azet.sk','post.sk',
  'freemail.hu','abv.bg',
]);
const SHARED_REGIONAL_RE =
  /^(outlook|hotmail|live|msn|yahoo|aol|gmx|zoho|yandex)\.[a-z]{2,}(\.[a-z]{2})?$/;
export function isSharedMailboxDomain(domain:unknown):boolean{
  const d=canonicalMailDomain(domain);
  return SHARED_MAILBOX_DOMAINS.has(d)||SHARED_REGIONAL_RE.test(d);
}
const SHARED_PROVIDER_HOSTS: Record<string,string[]> = {
  'gmail.com':['smtp.gmail.com'],'googlemail.com':['smtp.gmail.com'],
  'icloud.com':['smtp.mail.me.com'],'me.com':['smtp.mail.me.com'],'mac.com':['smtp.mail.me.com'],
  'proton.me':['smtp.protonmail.ch'],'protonmail.com':['smtp.protonmail.ch'],
  'protonmail.ch':['smtp.protonmail.ch'],
  'mail.com':['smtp.mail.com'],
  'fastmail.com':['smtp.fastmail.com'],'fastmail.fm':['smtp.fastmail.com'],
  'tutanota.com':['mail.tutanota.com'],'tutanota.de':['mail.tutanota.com'],
  'tuta.com':['mail.tuta.com'],
  'qq.com':['smtp.qq.com'],'foxmail.com':['smtp.qq.com'],
  '163.com':['smtp.163.com'],'126.com':['smtp.126.com'],'yeah.net':['smtp.yeah.net'],
  'rediffmail.com':['smtp.rediffmail.com'],
  'inbox.com':['smtp.inbox.com'],'hushmail.com':['smtp.hushmail.com'],
  'mail.ru':['smtp.mail.ru'],'rambler.ru':['smtp.rambler.ru'],
  'ukr.net':['smtp.ukr.net'],'i.ua':['smtp.i.ua'],
  'naver.com':['smtp.naver.com'],'daum.net':['smtp.daum.net'],'hanmail.net':['smtp.daum.net'],
  'sina.com':['smtp.sina.com'],'sohu.com':['smtp.sohu.com'],'aliyun.com':['smtp.aliyun.com'],
  'web.de':['smtp.web.de'],'t-online.de':['securesmtp.t-online.de'],
  'orange.fr':['smtp.orange.fr'],'free.fr':['smtp.free.fr'],'sfr.fr':['smtp.sfr.fr'],
  'laposte.net':['smtp.laposte.net'],'libero.it':['smtp.libero.it'],
  'wp.pl':['smtp.wp.pl'],'o2.pl':['poczta.o2.pl'],'interia.pl':['poczta.interia.pl'],
  'seznam.cz':['smtp.seznam.cz'],'centrum.cz':['smtp.centrum.cz'],
  'azet.sk':['smtp.azet.sk'],'post.sk':['smtp.post.sk'],
  'freemail.hu':['mail.freemail.hu'],'abv.bg':['smtp.abv.bg'],
};
/** Provider SMTP hosts for a shared domain, by family (regional
 *  spellings share the family's hosts). Unknown shared shape = no
 *  hosts = fail closed, never a guessed relay. */
function sharedProviderHosts(d:string):string[]{
  if(Object.prototype.hasOwnProperty.call(SHARED_PROVIDER_HOSTS,d))
    return SHARED_PROVIDER_HOSTS[d];
  const fam=d.split('.')[0];
  if(['outlook','hotmail','live','msn'].includes(fam))
    return ['smtp.office365.com','smtp-mail.outlook.com'];
  if(fam==='yahoo'||d==='ymail.com')return ['smtp.mail.yahoo.com'];
  if(fam==='aol')return ['smtp.aol.com'];
  if(fam==='zoho')return ['smtp.zoho.com','smtp.zoho.eu','smtp.zoho.in',
    'smtp.zoho.com.au','smtp.zoho.jp'];
  if(fam==='gmx')return [`mail.gmx.${d.split('.').slice(1).join('.')}`,
    'mail.gmx.com','mail.gmx.net','mail.gmx.de'];
  if(fam==='yandex')return [`smtp.yandex.${d.split('.').slice(1).join('.')}`,
    'smtp.yandex.com','smtp.yandex.ru'];
  return [];
}
/** Known relay SMTP hosts a custom-domain login may legitimately send
 *  through (Google Workspace, Microsoft 365, Zoho, Brevo, SES, …).
 *  EXACT hosts only (dec30-next82): the old suffix list trusted ANY
 *  subdomain of ovh.net / hostinger.com / bluehost.com /
 *  secureserver.net / siteground.biz / brevo.com / sendgrid.net / … —
 *  suffixes that host customer subdomains and servers, so a seller's
 *  own box under one posed as a trusted relay and "verified" an
 *  invented ceo@bank.com login. Anything else must be on the
 *  sender's own domain (mail.yourdomain.com). */
const KNOWN_RELAY_HOSTS = new Set([
  'smtp.gmail.com','smtp.office365.com','smtp-mail.outlook.com',
  'smtp.zoho.com','smtp.zoho.eu','smtp.zoho.in','smtp.zoho.com.au','smtp.zoho.jp',
  'smtp.mail.yahoo.com','smtp.mail.me.com','smtp.aol.com','smtp.protonmail.ch',
  'smtp.fastmail.com','mail.gmx.com','mail.gmx.net','mail.gmx.de','smtp.mail.com',
  'smtp.yandex.com','smtp.yandex.ru',
  'smtp-relay.brevo.com','smtp-relay.sendinblue.com','smtp.sendgrid.net',
  'smtp.mailgun.org','smtp.eu.mailgun.org','smtp.postmarkapp.com',
  'smtp.sparkpostmail.com','smtp.eu.sparkpostmail.com','in-v3.mailjet.com',
  'smtp.elasticemail.com','mail.smtp2go.com','smtp.mailersend.net',
  'smtp.resend.com','smtp.mandrillapp.com','smtp-pulse.com',
  'smtp.hostinger.com','mail.privateemail.com','smtp.titan.email',
  'secure.emailsrvr.com','smtp.dreamhost.com','mail.bluehost.com',
  'smtpout.secureserver.net','smtp.ionos.com','smtp.ionos.co.uk',
  'smtp.ionos.de','smtp.ionos.fr','smtp.ionos.es','smtp.ionos.it',
  'smtp.strato.de','smtp.strato.com','ssl0.ovh.net','smtp.mail.ovh.net',
  'smtp.mailtrap.io','live.smtp.mailtrap.io',
]);
const KNOWN_RELAY_HOST_PATTERNS = [
  // SES regional endpoints only — never other amazonaws.com hostnames
  // (EC2 instance names live under the same suffix).
  /^email-smtp\.[a-z]{2}-[a-z]+-\d\.amazonaws\.com$/,
  // OVH mail clusters (pro1.mail.ovh.net, ex2.mail.ovh.net).
  /^(pro|ex)\d*\.mail\.ovh\.net$/,
];
/** Sender-domain host binding: verifying against an attacker-run SMTP
 *  server proves nothing about owning the From domain (their server
 *  accepts any password they invent, then sends as ceo@bank.com).
 *  The host must be the provider's own (shared mailbox), on the
 *  sender's domain, or an exact known relay host. */
export function smtpHostAllowedForSender(host:string, usernameDomain:string):boolean{
  const h=canonicalMailDomain(host), d=canonicalMailDomain(usernameDomain);
  if(!h||!d) return false;
  if(isSharedMailboxDomain(d))return sharedProviderHosts(d).includes(h);
  if(h===d||h.endsWith('.'+d)) return true;
  return KNOWN_RELAY_HOSTS.has(h)
    ||KNOWN_RELAY_HOST_PATTERNS.some(re=>re.test(h));
}

export async function saveStoreMail(storeId:string,input:any){
  // dec30-next78: provider='constructor' resolved via the prototype
  // chain and was stored as the mail provider; own presets only.
  const provider=Object.prototype.hasOwnProperty.call(MAIL_PRESETS,input.provider)?input.provider:'custom';
  const preset=MAIL_PRESETS[provider];
  const host=validateSmtpHost(String(input.host||preset.host),Number(input.port||preset.port));
  const port=Number(input.port||preset.port);
  // Canonical addresses (trailing-dot domain = same mailbox, next82):
  // stored + compared in one spelling only.
  const username=canonicalMailAddress(input.username);
  const fromEmail=canonicalMailAddress(input.fromEmail||username);
  const replyTo=canonicalMailAddress(input.replyTo);
  // dec30-next95: one bare mailbox each — the old regex accepted
  // list/group spellings ("x,attacker@domain") nodemailer parses as
  // an address list in From/Reply-To.
  if(!singleMailAddress(username)||!singleMailAddress(fromEmail)
    ||(replyTo&&!singleMailAddress(replyTo))) throw new Error('Enter valid email addresses.');
  // Sender-domain binding: From must be on the authenticated account's
  // domain. A seller SMTP login must never send as another domain
  // (bank/platform/brand spoofing) just because a provider allows it.
  if(fromEmail.split('@')[1]!==username.split('@')[1])
    throw new Error('From email must use the same domain as your mail login.');
  // Shared mailbox domains: same-domain is not ownership — a Gmail
  // login must not send as another Gmail address (victim/brand spoof
  // where a provider honours the From). Own-domain aliases stay allowed.
  if(isSharedMailboxDomain(username.split('@')[1])&&fromEmail!==username)
    throw new Error('From email must be your own mail login address for Gmail/Outlook/Yahoo-style accounts.');
  // Reply-To is where shoppers send order details/codes: same binding,
  // else a seller login could route replies to a foreign lookalike inbox.
  if(replyTo&&(replyTo.split('@')[1]!==username.split('@')[1]
    ||(isSharedMailboxDomain(username.split('@')[1])&&replyTo!==username)))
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
    fromName:sanitizeDisplayName(String(input.fromName||''),80),replyTo,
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
    out[k]=isOnValue(v); // dec30-next83: ' TRUE ' alert read off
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
  // dec30-next95: same one-mailbox gate as lib/mailer (this path is
  // also called directly for the test email) — a list/group spelling
  // must never reach nodemailer's address-list parser.
  const addr=singleMailAddress(to);
  // dec31-next117: reserved/special-use recipient never mailed (mailer parity)
  if(!addr||isUndeliverableEmail(addr))throw Object.assign(new Error('Invalid email address.'),{code:'EENVELOPE'});
  to=addr; headers=headers?cleanMailHeaders(headers):undefined;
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
  const canonUser=canonicalMailAddress(row.username);
  const canonFrom=canonicalMailAddress(row.fromEmail);
  // dec30-next95: legacy list/group spellings in username/from/reply-to
  // must not reach nodemailer's address-list parser. An unusable login
  // address falls back to platform mail (not EENVELOPE: the recipient
  // is fine); an unusable From falls back to the login; Reply-To drops.
  if(!singleMailAddress(canonUser)){
    downUntil.set(storeId,Date.now()+5*60_000);
    throw Object.assign(new Error('Saved mail address could not be read. Reconnect your mail.'),{code:'STORE_MAIL_UNREADABLE'});}
  const fromAddr=(canonFrom.split('@')[1]!==canonUser.split('@')[1]
    ||isSharedMailboxDomain(canonUser.split('@')[1]||'')
      &&canonFrom!==canonUser)
    ?canonUser:(singleMailAddress(canonFrom)||canonUser);
  const canonReply=row.replyTo?canonicalMailAddress(row.replyTo):'';
  const fromName=isImpersonatingSenderName(row.fromName)?'':row.fromName;
  try{
    await withPinnedSmtp(row.host,row.port,row.username,cred.password,t=>t.sendMail({from:fromName?`"${sanitizeDisplayName(fromName,80)}" <${fromAddr}>`:fromAddr,
      // Legacy rows: a foreign-domain Reply-To is dropped, never honoured.
      replyTo:(canonReply&&singleMailAddress(canonReply)&&canonReply.split('@')[1]
        ===canonUser.split('@')[1]
        &&!(isSharedMailboxDomain(canonUser.split('@')[1]||'')
          &&canonReply!==canonUser))
        ?canonReply:undefined,to,subject:sanitizeHeaderValue(subject,300),html,text,headers}));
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
