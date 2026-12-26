import nodemailer from 'nodemailer';
import { lookup } from 'node:dns/promises';
import { prisma } from './prisma';
import { encryptCredentials, decryptCredentials } from './payment-connections';
import { sanitizeHeaderValue } from './sanitize';

export const MAIL_PRESETS: Record<string,{label:string;host:string;port:number;help:string}> = {
  gmail:{label:'Gmail',host:'smtp.gmail.com',port:587,help:'Google Account → Security → App passwords. Paste the 16-character app password, never your normal password.'},
  outlook:{label:'Outlook / Hotmail',host:'smtp.office365.com',port:587,help:'Use an app password if two-step verification is on.'},
  yahoo:{label:'Yahoo',host:'smtp.mail.yahoo.com',port:587,help:'Yahoo Account Security → Generate app password.'},
  zoho:{label:'Zoho',host:'smtp.zoho.com',port:587,help:'Use a Zoho app-specific password.'},
  custom:{label:'Custom SMTP',host:'',port:587,help:'Your mail provider SMTP host. App password recommended.'},
};
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|0\.)/i;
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
function isPrivateIp(ip:string):boolean{
  const v4=ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if(v4){const[a,b]=[Number(v4[1]),Number(v4[2])];
    return a===0||a===10||a===127||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===169&&b===254)||a>=224;}
  const v6=ip.toLowerCase();
  return v6==='::1'||v6.startsWith('fe8')||v6.startsWith('fe9')||v6.startsWith('fea')||v6.startsWith('feb')
    ||v6.startsWith('fc')||v6.startsWith('fd')||v6.startsWith('::ffff:127.')||v6.startsWith('::ffff:10.')
    ||v6.startsWith('::ffff:192.168.')||v6.startsWith('::ffff:169.254.');
}
async function assertPublicHost(host:string){
  let addrs:{address:string}[]=[];
  try{addrs=await lookup(host,{all:true});}catch{return;}
  // ANY private answer refuses: mixed public+private DNS is rebinding
  // bait — the SMTP client may pick the private address.
  if(addrs.length&&addrs.some(a=>isPrivateIp(a.address)))
    throw new Error('Enter a valid public SMTP host.');
}
function transport(host:string,port:number,username:string,password:string){
  return nodemailer.createTransport({host,port,secure:port===465,requireTLS:port===587,
    auth:{user:username,pass:password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
    tls:{servername:host,minVersion:'TLSv1.2'}});
}
/** Secret-free, seller-actionable label for a store-mail failure. */
export function storeMailError(e:any):string{
  const code=String(e?.code||'').toUpperCase();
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
  const SHARED=new Set(['gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','yahoo.com','ymail.com','icloud.com','me.com','aol.com','proton.me','protonmail.com']);
  if(SHARED.has(username.split('@')[1])&&fromEmail!==username)
    throw new Error('From email must be your own mail login address for Gmail/Outlook/Yahoo-style accounts.');
  // Reply-To is where shoppers send order details/codes: same binding,
  // else a seller login could route replies to a foreign lookalike inbox.
  if(replyTo&&(replyTo.split('@')[1]!==username.split('@')[1]
    ||(SHARED.has(username.split('@')[1])&&replyTo!==username)))
    throw new Error('Reply-to email must use the same domain as your mail login.');
  // Display-name impersonation: inbox shows the name first.
  if(/storvia|official|security team|billing team|support team|account team/i.test(String(input.fromName||'')))
    throw new Error('Sender name cannot claim to be Storvia or an official/security/billing team. Use your store name.');
  const existing=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  const password=String(input.appPassword||'').replace(/\s+/g,'')
    ||(existing?.encryptedPassword?String(decryptCredentials(existing.encryptedPassword)?.password||''):'');
  if(!password) throw new Error('App password is required.');
  if(host==='smtp.gmail.com'&&password.length!==16)
    throw new Error('Gmail needs a 16-character App Password, not the normal password.');
  await assertPublicHost(host);
  // Verify BEFORE saving when the connection itself changed: a wrong app
  // password must never replace a working connection or show as
  // "connected" while every order email fails. Alert/name-only edits skip
  // verification so a provider blip cannot block them.
  const connChanged=!existing||existing.host!==host||existing.port!==port
    ||existing.username!==username||!!String(input.appPassword||'').trim();
  if(connChanged){
    try{await transport(host,port,username,password).verify();}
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
export function publicStoreMail(row:any){
  if(!row) return null;
  let alerts={}; try{alerts=JSON.parse(row.alerts||'{}')}catch{}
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
  const cred=decryptCredentials(row.encryptedPassword);
  if(!cred?.password){downUntil.set(storeId,Date.now()+5*60_000);
    throw Object.assign(new Error('Saved mail password could not be read. Reconnect your mail.'),{code:'STORE_MAIL_UNREADABLE'});}
  const t=transport(row.host,row.port,row.username,cred.password);
  // Legacy rows saved before the domain binding: fall back to the
  // authenticated address rather than sending as a foreign domain.
  const SHARED=new Set(['gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','yahoo.com','ymail.com','icloud.com','me.com','aol.com','proton.me','protonmail.com']);
  const fromAddr=(String(row.fromEmail||'').toLowerCase().split('@')[1]
    !==String(row.username||'').toLowerCase().split('@')[1]
    ||SHARED.has(String(row.username||'').toLowerCase().split('@')[1])
      &&row.fromEmail.toLowerCase()!==row.username.toLowerCase())
    ?row.username:row.fromEmail;
  const fromName=/storvia|official|security team|billing team|support team|account team/i.test(String(row.fromName||''))
    ?'':row.fromName;
  try{
    await t.sendMail({from:fromName?`"${sanitizeHeaderValue(fromName,80)}" <${fromAddr}>`:fromAddr,
      // Legacy rows: a foreign-domain Reply-To is dropped, never honoured.
      replyTo:(row.replyTo&&String(row.replyTo).toLowerCase().split('@')[1]
        ===String(row.username||'').toLowerCase().split('@')[1]
        &&!(SHARED.has(String(row.username||'').toLowerCase().split('@')[1])
          &&String(row.replyTo).toLowerCase()!==String(row.username).toLowerCase()))
        ?row.replyTo:undefined,to,subject:sanitizeHeaderValue(subject,300),html,text,headers});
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
