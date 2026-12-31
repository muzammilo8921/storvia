import nodemailer from 'nodemailer';
import {sanitizeHeaderValue,sanitizeDisplayName} from './sanitize';
import {singleMailAddress,cleanMailHeaders} from './mail-boundary'; // dec30-next95
import {isUndeliverableEmail} from './whatsapp-otp-shared'; // dec31-next117

/**
 * Platform SMTP config, normalized the way people actually paste values
 * into a hosting dashboard (Vercel env UI):
 * - surrounding quotes / whitespace / trailing newlines are stripped
 * - a Gmail app password pasted as "xxxx xxxx xxxx xxxx" has its spaces
 *   removed (Google shows it grouped; SMTP auth needs it ungrouped —
 *   this was a real cause of "verification email could not be sent")
 * - a host pasted as "smtp.gmail.com:587" or "https://smtp.gmail.com"
 *   is reduced to the bare hostname
 * Secrets are only ever read here; nothing below returns the password.
 */
function cleanEnv(v:string|undefined):string{
 let s=String(v??'').trim();
 for(let i=0;i<3;i++){
  if(s.length>=2&&((s[0]==='"'&&s.endsWith('"'))||(s[0]==="'"&&s.endsWith("'"))))s=s.slice(1,-1).trim();
  else break;
 }
 return s;
}
export interface SmtpConfig{host:string;port:number;user:string;pass:string;from:string}
export function normalizeSmtpEnv(env:Record<string,string|undefined>=process.env):SmtpConfig{
 let host=cleanEnv(env.SMTP_HOST).toLowerCase()
  .replace(/^[a-z][a-z0-9+.-]*:\/\//,'').split('/')[0].split(':')[0].trim();
 const rawUser=cleanEnv(env.SMTP_USER);
 const user=/^[^@\s]+@[^@\s]+$/.test(rawUser)?rawUser.toLowerCase():rawUser;
 const pass=cleanEnv(env.SMTP_PASS).replace(/\s+/g,'');
 let port=Number(cleanEnv(env.SMTP_PORT));
 if(!Number.isInteger(port)||port<1||port>65535)port=host==='smtp.gmail.com'?587:587;
 // From: keep a display name, but the address must be one the SMTP
 // account is allowed to send as. Gmail (and most providers) reject or
 // silently rewrite a From that is not the authenticated user, and a
 // placeholder like no-reply@example.com always fails — fall back to
 // the authenticated user in those cases.
 const rawFrom=cleanEnv(env.SMTP_FROM);
 const fromMatch=rawFrom.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>$/);
 const fromAddr=(fromMatch?fromMatch[2]:rawFrom).toLowerCase();
 const fromName=sanitizeDisplayName((fromMatch?fromMatch[1]:'').replace(/^"|"$/g,''),80)||'Storvia';
 const userIsEmail=/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user);
 let from:string;
 if(userIsEmail&&(!fromAddr||fromAddr!==user.toLowerCase()||/@example\.(com|org|net)$/.test(fromAddr)))
  from=`"${fromName}" <${user.toLowerCase()}>`;
 else if(fromAddr&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fromAddr))
  from=`"${fromName}" <${fromAddr}>`;
 else from=user;
 return{host,port,user,pass,from};
}
export function smtpConfig():SmtpConfig{return normalizeSmtpEnv()}
/** True only when mail can actually be sent (SMTP_FROM defaults to SMTP_USER). */
export function smtpConfigured(){const c=smtpConfig();return !!(c.host&&c.user&&c.pass)||!!httpProvider()}
/**
 * Free HTTP email providers — the escape hatch when Gmail SMTP keeps
 * rejecting the App Password (EAUTH). Set ONE of these in Vercel
 * Production env and redeploy; it is tried before SMTP:
 * - BREVO_API_KEY (brevo.com free: 300/day; verify ONE sender email in
 *   Brevo, no domain needed) + MAIL_FROM_EMAIL = that verified sender.
 * - RESEND_API_KEY (resend.com free: 100/day; needs a verified domain
 *   to send to anyone) + MAIL_FROM_EMAIL on that domain.
 * MAIL_FROM_NAME optional (default Storvia). Keys are server-only env,
 * never returned by diagnostics.
 */
export function httpProvider():'brevo'|'resend'|null{
 if(cleanEnv(process.env.BREVO_API_KEY))return'brevo';
 if(cleanEnv(process.env.RESEND_API_KEY))return'resend';
 return null;
}
export function mailFromEmail():string{
 const c=smtpConfig();
 const raw=cleanEnv(process.env.MAIL_FROM_EMAIL).toLowerCase();
 if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw))return raw;
 return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.user)?c.user:'';
}
export function mailConfigured(){return smtpConfigured()}
/** Env OR owner-saved (Owner → Settings) mail config. Async: DB read. */
export async function mailReady():Promise<boolean>{
 // Saved config wins over env at send time, so readiness must check
 // it first (next45): env-configured + unreadable saved row claimed
 // ready, OTP was issued, then the send refused. Unreadable = not
 // ready; absent saved row = env decides.
 try{const {getPlatformMailConfig}=await import('./platform-mail');
  if(await getPlatformMailConfig())return true;
 }catch{return false}
 return smtpConfigured();
}
/** Owner-only diagnostics: where mail will try to go, never any secret. */
export function smtpDiagnostics(){
 const c=smtpConfig();
 const domain=(a:string)=>{const m=a.match(/@([^>\s]+)/);return m?m[1].replace(/>$/,''):''};
 return{configured:!!(c.host&&c.user&&c.pass)||!!httpProvider(),provider:httpProvider(),
  smtpUser:c.user||null,mailFromEmail:mailFromEmail()||null,host:c.host||null,port:c.port,
  secure:c.port===465,userDomain:domain(c.user)||null,fromDomain:domain(c.from)||null,
  // Secret-free shape check: a Gmail App Password is exactly 16 chars
  // (spaces stripped). Anything else in SMTP_PASS will get EAUTH.
  passLength:c.pass.length,passLooksLikeAppPassword:c.pass.length===16};
}
/** Safe, secret-free error label for logs / API responses (e.g. EAUTH). */
export function mailErrorCode(e:any):string{
 const code=String(e?.code||'').toUpperCase();
 if(/^[A-Z][A-Z0-9_]{2,30}$/.test(code))return code;
 const rc=Number(e?.responseCode);
 if(Number.isInteger(rc)&&rc>=400&&rc<600)return`SMTP_${rc}`;
 return'SMTP_SEND_FAILED';
}

/** Safe EAUTH sub-diagnosis from the provider response (no secrets):
 *  tells the owner exactly which credential problem Gmail reported. */
export function mailErrorDetail(e:any):string{
 const t=String(e?.response||e?.message||'').toLowerCase();
 if(t.includes('application-specific password')||t.includes('application specific password'))return'APP_PASSWORD_REQUIRED: Gmail wants a 16-character App Password, not the normal password. Enable 2-Step Verification on that Gmail, create an App Password, paste it as SMTP_PASS in Vercel Production.';
 if(t.includes('username and password not accepted'))return'USERNAME_PASSWORD_NOT_ACCEPTED: SMTP_PASS is not a valid App Password for the Gmail in SMTP_USER (wrong account, revoked, or normal password). Create a fresh App Password while signed in as SMTP_USER.';
 if(t.includes('log in with your web browser')||t.includes('please log in via your web browser'))return'GOOGLE_WEB_LOGIN_REQUIRED: Google blocked the sign-in. Open that Gmail in a browser, confirm the security alert, then create a fresh App Password.';
 if(t.includes('brevo')||t.includes('resend'))return String(e?.message||'').slice(0,220);
 return'';
}
export class MailNotConfiguredError extends Error{
 code='SMTP_NOT_CONFIGURED';
 constructor(){super('SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASS), so email cannot be sent.')}
}

async function sendViaHttpProvider(to:string,subject:string,html:string,text:string,headers?:Record<string,string>,
 saved?:{provider:'brevo'|'resend';apiKey:string;fromEmail:string;fromName:string}){
 const provider=saved?.provider||httpProvider();if(!provider)return null;
 const fromEmail=saved?.fromEmail||mailFromEmail();
 const fromName=sanitizeDisplayName(saved?.fromName||cleanEnv(process.env.MAIL_FROM_NAME),80)||'Storvia';
 if(!fromEmail)throw Object.assign(new Error(`${provider}: set MAIL_FROM_EMAIL to the verified sender address.`),{code:'MAIL_FROM_MISSING'});
 const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),15000);
 try{
  if(provider==='brevo'){
   const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',signal:ctrl.signal,
    headers:{'api-key':saved?.apiKey||cleanEnv(process.env.BREVO_API_KEY),'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({sender:{name:fromName,email:fromEmail},to:[{email:to}],subject,htmlContent:html,textContent:text,headers})});
   if(!r.ok){const b=await r.text().catch(()=> '');throw Object.assign(new Error(`Brevo ${r.status}: ${b.slice(0,180)}`),{code:r.status===401?'EAUTH':'PROVIDER_ERROR'});}
   return{dev:false,sent:true,via:'brevo'};
  }
  const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:ctrl.signal,
   headers:{Authorization:`Bearer ${saved?.apiKey||cleanEnv(process.env.RESEND_API_KEY)}`,'Content-Type':'application/json'},
   body:JSON.stringify({from:`${fromName} <${fromEmail}>`,to:[to],subject,html,text,headers})});
  if(!r.ok){const b=await r.text().catch(()=> '');throw Object.assign(new Error(`Resend ${r.status}: ${b.slice(0,180)}`),{code:r.status===401?'EAUTH':'PROVIDER_ERROR'});}
  return{dev:false,sent:true,via:'resend'};
 }finally{clearTimeout(timer)}
}
const CONNECTION_ERRORS=new Set(['ECONNECTION','ETIMEDOUT','ESOCKET','ECONNRESET','ECONNREFUSED','EAI_AGAIN','ENOTFOUND','EGREETING','ETLS']);
/** Send through a DNS-pinned transport (lib/store-mail withPinnedSmtp):
 *  resolve once, refuse private answers, connect to that exact public
 *  IP with TLS identity bound to the hostname — a rebinding flip
 *  between validation and connect can no longer reach a private host.
 *  `allowHostnameFallback` is ONLY for operator env config (trusted,
 *  may legitimately be an internal relay / IP literal): if pinning
 *  refuses it, fall back to the plain hostname transport. Owner-panel
 *  saved config gets no fallback — it was validated public on save. */
async function sendSmtpPinned(c:SmtpConfig,port:number,msg:any,allowHostnameFallback:boolean){
 try{
  const {withPinnedSmtp}=await import('./store-mail');
  return await withPinnedSmtp(c.host,port,c.user,c.pass,t=>t.sendMail(msg));
 }catch(e:any){
  if(!allowHostnameFallback||String(e?.message||'')!=='Enter a valid public SMTP host.')throw e;
  return transportFor(c,port).sendMail(msg);
 }
}
function transportFor(c:SmtpConfig,port:number){
 return nodemailer.createTransport({
  host:c.host,port,secure:port===465,requireTLS:port===587||port===2525,
  auth:{user:c.user,pass:c.pass},
  connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
  tls:{servername:c.host,minVersion:'TLSv1.2'},
 });
}

export interface SendMailOptions{
 storeId?:string;headers?:Record<string,string>;
 /** Persist to the email outbox first, attempt once immediately, and
  *  let /api/cron/email-outbox retry with backoff on provider failure
  *  (lib/email-outbox.ts). Order/status/newsletter mail sets this;
  *  OTP and test mail must NOT — they stay immediate and throw. */
 queue?:boolean;
 /** Dedupe key for queued mail: same key never mails twice. */
 idempotencyKey?:string;
 /** Outbox classification, e.g. template key / 'newsletter'. */
 kind?:string;
}

/**
 * Send mail, failing loudly: in production, missing SMTP config throws
 * MailNotConfiguredError and transport errors propagate — callers must
 * never report "sent" for mail that did not go out. Only in development
 * is unconfigured mail logged to the terminal instead ({dev:true,sent:false}).
 * On a connection-level failure on 587/465 the other standard port is
 * tried once (some networks/hosts block one of them); auth/envelope
 * errors are not retried, they would fail identically.
 */
export async function sendMailImmediate(to:string,rawSubject:string,html:string,text?:string,opts:{storeId?:string;headers?:Record<string,string>}={}){
 // dec30-next95: recipient is ONE bare mailbox or nothing sends — a
 // stored list/group/CRLF spelling ("victim,attacker@y") was parsed by
 // nodemailer as an address list and rerouted/copied the mail. Header
 // names are gated too (Bcc/Reply-To via the headers bag). EENVELOPE =
 // permanent recipient rejection: outbox dead-letters, no retry loop.
 const addr=singleMailAddress(to);
 // dec31-next117: central last line — reserved phone-only (.invalid
 // embeds the full phone) and RFC special-use addresses never get
 // mail from ANY caller (trial reminders, test sends, alerts seeded
 // before next116). EENVELOPE: outbox dead-letters, no retry loop.
 if(!addr||isUndeliverableEmail(addr))throw Object.assign(new Error('Invalid email address.'),{code:'EENVELOPE'});
 to=addr;
 const headers=opts.headers?cleanMailHeaders(opts.headers):undefined;
 let storeMailError='';
 if(opts.storeId){
  const {sendViaStoreMail}=await import('./store-mail');
  try{const r=await sendViaStoreMail(opts.storeId,to,rawSubject,html,text,headers);
   if(r)return{dev:false,sent:true,via:'store'};}
  catch(e:any){
   // Recipient/envelope rejection is about the address — platform mail
   // would fail identically and only burn platform reputation. Every
   // other store-mail failure (bad app password, provider down, unreadable
   // saved password) falls back to platform mail so order/newsletter mail
   // is never lost because a seller's mailbox broke.
   if(String(e?.code||'').toUpperCase()==='EENVELOPE')throw e;
   storeMailError=mailErrorCode(e);
   console.error('[Storvia mail] store mail failed, falling back to platform mail',{code:storeMailError,storeId:opts.storeId});
  }
 }
 const subject=sanitizeHeaderValue(rawSubject,300); // CRLF/header-injection guard for every caller
 // Owner-saved config (Owner → Settings) wins over env: changing the OTP
 // mail/app password there takes effect immediately, no redeploy.
 // No catch-to-null: an unreadable saved config must not fall
 // through to env credentials (rotated-away secret resurrection).
 const saved=await import('./platform-mail').then(m=>m.getPlatformMailConfig());
 if(saved){
  const body=text||html.replace(/<[^>]+>/g,' ');
  if(saved.provider!=='smtp'){
   const r=await sendViaHttpProvider(to,subject,html,body,headers,
    {provider:saved.provider,apiKey:saved.apiKey,fromEmail:saved.fromEmail,fromName:saved.fromName});
   if(r)return storeMailError?{...r,via:'platform-fallback',storeMailError}:r;throw new Error('Email provider is not configured.');
  }
  const from=`"${sanitizeDisplayName(saved.fromName,80)||'Storvia'}" <${saved.user}>`;
  const ports=[saved.port,...((saved.port===587||saved.port===465)?[saved.port===587?465:587]:[])];
  let lastError:any=null;
  for(const port of ports){
   try{
    await sendSmtpPinned({host:saved.host,port,user:saved.user,pass:saved.pass,from},port,
     {from,to,subject,html,text:body,headers},false);
    return{dev:false,sent:true,via:storeMailError?'platform-fallback':'platform-saved',port,...(storeMailError?{storeMailError}:{})};
   }catch(e:any){lastError=e;
    console.error('[Storvia mail] saved-config send failed',{code:mailErrorCode(e),host:saved.host,port});
    if(!CONNECTION_ERRORS.has(String(e?.code||'').toUpperCase()))break;}
  }
  if(storeMailError&&lastError)lastError.storeMailError=storeMailError;
  throw lastError;
 }
 const c=smtpConfig();
 if(httpProvider()){
  try{const r=await sendViaHttpProvider(to,subject,html,text||html.replace(/<[^>]+>/g,' '),headers);if(r)return storeMailError?{...r,via:'platform-fallback',storeMailError}:r;}
  catch(e:any){console.error('[Storvia mail] provider send failed',{code:mailErrorCode(e),provider:httpProvider()});
   if(!(c.host&&c.user&&c.pass))throw e;}
 }
 if(!(c.host&&c.user&&c.pass)){
  if(process.env.NODE_ENV==='production')throw new MailNotConfiguredError();
  // Never log an OTP: redact digit runs (subject is code-free by
  // design — see sendOtpMail — but bodies/other subjects may carry codes).
  console.log(`[Storvia mail - SMTP not configured, dev only] To:${to} Subject:${subject.replace(/\d{4,}/g,'•••')}`);
  return{dev:true,sent:false,...(storeMailError?{storeMailError}:{})};
 }
 const ports=[c.port,...((c.port===587||c.port===465)?[c.port===587?465:587]:[])];
 let lastError:any=null;
 for(const port of ports){
  try{
   await sendSmtpPinned(c,port,{from:c.from,to,subject,html,
    text:text||html.replace(/<[^>]+>/g,' '),headers},true);
   return{dev:false,sent:true,via:storeMailError?'platform-fallback':'platform',port,...(storeMailError?{storeMailError}:{})};
  }catch(e:any){
   lastError=e;
   // Secret-free server log so Vercel logs show the real cause
   // (EAUTH = wrong/app password, ECONNECTION = host/port, ...).
   console.error('[Storvia mail] send failed',{code:mailErrorCode(e),
    responseCode:Number(e?.responseCode)||undefined,host:c.host,port});
   if(!CONNECTION_ERRORS.has(String(e?.code||'').toUpperCase()))break;
  }
 }
 if(storeMailError&&lastError)lastError.storeMailError=storeMailError;
 throw lastError;
}
/**
 * Public entry point, same signature/result as before for existing
 * callers. Default is the immediate send above (throws on failure).
 * With opts.queue the email is persisted to the outbox first and one
 * attempt is made right away; a provider failure then returns
 * {sent:false,queued:true,...} for cron retry instead of throwing and
 * losing the email. Enqueue itself throwing (DB down) still propagates.
 */
export async function sendMail(to:string,subject:string,html:string,text?:string,opts:SendMailOptions={}){
 if(!opts.queue)return sendMailImmediate(to,subject,html,text,opts);
 const {enqueueAndAttemptEmail}=await import('./email-outbox');
 const r=await enqueueAndAttemptEmail({to,subject,html,text,
  storeId:opts.storeId,headers:opts.headers,
  kind:opts.kind,idempotencyKey:opts.idempotencyKey});
 return{dev:r.dev,sent:r.sent,queued:r.queued,duplicate:r.duplicate,
  outboxId:r.outboxId,outboxStatus:r.status,via:r.via||'outbox'};
}
export function otpHtml(code:string,label:string){
 return `<div style="font-family:Inter,system-ui,sans-serif;background:#f4f7ec;padding:32px 12px"><div style="max-width:520px;margin:auto;background:#fff;border:1px solid #d9f99d;border-radius:22px;overflow:hidden;box-shadow:0 18px 45px rgba(77,124,15,.14)"><div style="background:linear-gradient(135deg,#ecfccb,#bef264);padding:26px;text-align:center"><div style="font-size:28px;font-weight:800;color:#365314">Storvia</div><div style="color:#4d7c0f;margin-top:4px">Your ${label} code</div></div><div style="padding:30px;text-align:center;color:#1f2937"><p style="margin:0 0 18px">Enter this code to continue. It expires in 10 minutes.</p><div style="display:inline-block;background:#f7fee7;border:1px dashed #84cc16;border-radius:16px;padding:16px 28px;font-size:36px;letter-spacing:10px;font-weight:800;color:#365314">${code}</div><p style="color:#6b7280;font-size:13px;margin:22px 0 0">Never share this code. Storvia will never ask for it.</p></div></div></div>`;
}
export async function sendOtpMail(email:string,code:string,purpose:string){
 const label=purpose==='login'?'login':purpose==='reset'?'password reset':'verification';
 // Immediate only, never the outbox: the code expires in 10 minutes, so
 // a queued retry would deliver a dead code — and the caller must know
 // at once when sending failed. The code is NEVER in the subject line
 // (subjects show in lock-screen previews and mail logs); body only.
 return sendMailImmediate(email,`Your Storvia ${label} code`,otpHtml(code,label),`Your Storvia ${label} code is ${code}. Valid for 10 minutes. Do not share it.`);
}
