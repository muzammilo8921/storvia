// Platform OTP/email config saved by the owner in Owner → Settings.
// Secrets are AES-256-GCM encrypted (same scheme as payment/store mail),
// decrypted only server-side at send time, never returned to the browser.
// Saved config wins over env, so the owner can change the OTP mail and
// its app password here without touching Vercel env or redeploying.
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials} from './payment-connections';
import {sanitizeDisplayName} from './sanitize';
import {singleMailAddress} from './mail-boundary'; // dec30-next95
import {assertPublicSmtpHost,smtpHostAllowedForSender,storeMailError,withPinnedSmtp} from './store-mail';

const KEY='mail:platform';
export type PlatformMailProvider='smtp'|'brevo'|'resend';
export interface PlatformMailConfig{
 provider:PlatformMailProvider;host:string;port:number;user:string;
 pass:string;fromEmail:string;fromName:string;apiKey:string;
}
// dec30-next95: one bare mailbox (list/group spellings refused).
const PRIVATE=/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|0\.)|\.(localhost|local|internal|home\.arpa)\.?$/i; // x.localhost sibling, see lib/store-mail

export const SAVED_MAIL_UNREADABLE='Saved mail config could not be read. Re-save it in Owner Settings.';
export async function getPlatformMailConfig():Promise<PlatformMailConfig|null>{
  // No catch-to-null (next45, billing/integrations sibling): a saved
  // row that is undecryptable/incomplete, or a failed DB read, read
  // as "nothing saved" and sendMail fell through to ENV credentials —
  // resurrecting rotated-away OTP mail secrets. Only a genuinely
  // absent row is null (env-only setups unaffected). Throw instead;
  // re-saving full config in Owner Settings is the recovery path.
  const row=await prisma.platformSetting.findUnique({where:{key:KEY}});
  if(!row?.value)return null;
  const c=decryptCredentials(row.value);
  if(!c)throw new Error(SAVED_MAIL_UNREADABLE);
  const cfg:PlatformMailConfig={
   provider:(c.provider==='brevo'||c.provider==='resend')?c.provider:'smtp',
   host:String(c.host||'').toLowerCase(),port:Number(c.port)||587,
   user:String(c.user||'').toLowerCase(),pass:String(c.pass||''),
   fromEmail:String(c.fromEmail||'').toLowerCase(),
   fromName:String(c.fromName||'Storvia'),apiKey:String(c.apiKey||'')};
  // Legacy saved rows predate the host binding: OTP codes must never
  // be routed through a foreign SMTP server — and must not silently
  // fall back to env either (same resurrection). Refuse loudly;
  // re-saving in Owner Settings re-validates host + password.
  const usable=cfg.provider==='smtp'
   ?!!(cfg.host&&singleMailAddress(cfg.user)&&cfg.pass
     &&smtpHostAllowedForSender(cfg.host,cfg.user.split('@')[1]||''))
   :!!(cfg.apiKey&&singleMailAddress(cfg.fromEmail));
  if(!usable)throw new Error(SAVED_MAIL_UNREADABLE);
  return cfg;
}

/** Masked status for the owner browser — never any secret value. */
export async function platformMailStatus(){
 // Honest unreadable state, not env/none: claiming env configured
 // while sends refuse on the saved row hid the breakage, and a throw
 // here 500'd the whole Owner Settings page (no recovery UI).
 let cfg:PlatformMailConfig|null;
 try{cfg=await getPlatformMailConfig()}
 catch{return{configured:false,source:'saved' as const,provider:'smtp' as const,host:null,port:587,
  user:null,fromEmail:null,fromName:'Storvia',hasSecret:false,passLooksLikeAppPassword:null,
  unreadable:true,error:SAVED_MAIL_UNREADABLE}}
 const envSmtp=!!(process.env.SMTP_HOST&&process.env.SMTP_USER&&process.env.SMTP_PASS);
 const envProvider=process.env.BREVO_API_KEY?'brevo':process.env.RESEND_API_KEY?'resend':null;
 if(cfg)return{configured:true,source:'saved' as const,provider:cfg.provider,
  host:cfg.provider==='smtp'?cfg.host:null,port:cfg.provider==='smtp'?cfg.port:null,
  user:cfg.provider==='smtp'?cfg.user:null,fromEmail:cfg.fromEmail||cfg.user||null,
  fromName:cfg.fromName,hasSecret:true,
  passLooksLikeAppPassword:cfg.provider==='smtp'?cfg.pass.length===16:null};
 if(envProvider||envSmtp)return{configured:true,source:'env' as const,
  provider:envProvider||'smtp',host:process.env.SMTP_HOST||null,
  port:Number(process.env.SMTP_PORT)||587,
  user:(process.env.SMTP_USER||'').toLowerCase()||null,
  fromEmail:(process.env.MAIL_FROM_EMAIL||process.env.SMTP_USER||'').toLowerCase()||null,
  fromName:process.env.MAIL_FROM_NAME||'Storvia',hasSecret:true,
  passLooksLikeAppPassword:envSmtp?String(process.env.SMTP_PASS||'').replace(/\s+/g,'').length===16:null};
 return{configured:false,source:'none' as const,provider:'smtp',host:null,port:587,
  user:null,fromEmail:null,fromName:'Storvia',hasSecret:false,passLooksLikeAppPassword:null};
}

/** Save (owner reauth is enforced by the API route). Blank secret fields
 *  keep the previously saved secret, so changing only the email works. */
export async function savePlatformMailConfig(input:any){
 // Present-but-wrong-type is rejected, never coerced (dec29-next77,
 // next76 sibling): apiKey:{} saved '[object Object]' as the Brevo/
 // Resend key (no verify step on that branch) and status claimed
 // configured while every send failed; fromEmail/host/user arrays
 // coerced through their checks. Absent/null = blank, as before.
 if(!input||typeof input!=='object'||Array.isArray(input)
   ||['provider','fromName','host','user','pass','fromEmail','apiKey']
     .some(k=>input[k]!==undefined&&input[k]!==null&&typeof input[k]!=='string')
   ||(input.port!==undefined&&input.port!==null
     &&typeof input.port!=='number'&&typeof input.port!=='string'))
  throw new Error('Mail settings must be text. Reload and try again.');
 // Recovery path: an unreadable saved row must not block re-saving
 // (owner reauth is enforced by the route, and with prev=null a full
 // new secret is required below — blank-keep has nothing to keep).
 const prev=await getPlatformMailConfig().catch(()=>null);
 const provider:PlatformMailProvider=
  input?.provider==='brevo'||input?.provider==='resend'?input.provider:'smtp';
 const fromName=sanitizeDisplayName(String(input?.fromName||'Storvia'),80)||'Storvia';
 let cfg:PlatformMailConfig;
 if(provider==='smtp'){
  const host=String(input?.host||'smtp.gmail.com').trim().toLowerCase()
   .replace(/^[a-z][a-z0-9+.-]*:\/\//,'').split('/')[0].split(':')[0];
  const port=Number(input?.port)||587;
  if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)||PRIVATE.test(host))
   throw new Error('Enter a valid public SMTP host (e.g. smtp.gmail.com).');
  if(![465,587,2525].includes(port))throw new Error('Port must be 465, 587 or 2525.');
  const user=String(input?.user||'').trim().toLowerCase();
  if(!singleMailAddress(user))throw new Error('Enter the email address that sends OTP codes.');
  const pass=String(input?.pass||'').replace(/\s+/g,'')||
   (prev?.provider==='smtp'&&prev.user===user?prev.pass:'');
  if(!pass)throw new Error('Enter the app password for that email.');
  if(host==='smtp.gmail.com'&&pass.length!==16)
   throw new Error('Gmail needs a 16-character App Password, not the normal password.');
  // Same sender-domain rules as store mail: a public-looking host can
  // resolve private (SSRF), and an arbitrary SMTP server proves no
  // ownership of the From domain. Verify before saving so a wrong app
  // password never replaces a working OTP sender.
  await assertPublicSmtpHost(host);
  if(!smtpHostAllowedForSender(host,user.split('@')[1]))
   throw new Error('SMTP host must belong to your mail provider or your own domain (e.g. smtp.gmail.com for Gmail, or mail.yourdomain.com).');
  try{
   await withPinnedSmtp(host,port,user,pass,t=>t.verify());
  }catch(e:any){throw new Error(storeMailError(e));}
  cfg={provider,host,port,user,pass,fromEmail:user,fromName,apiKey:''};
 }else{
  const fromEmail=String(input?.fromEmail||'').trim().toLowerCase();
  if(!singleMailAddress(fromEmail))throw new Error('Enter the verified sender email.');
  const apiKey=String(input?.apiKey||'').trim()||
   (prev?.provider===provider?prev.apiKey:'');
  if(!apiKey)throw new Error(`Enter the ${provider==='brevo'?'Brevo':'Resend'} API key.`);
  cfg={provider,host:'',port:587,user:'',pass:'',fromEmail,fromName,apiKey};
 }
 await prisma.platformSetting.upsert({where:{key:KEY},
  create:{key:KEY,value:encryptCredentials({...cfg,port:String(cfg.port)})},
  update:{value:encryptCredentials({...cfg,port:String(cfg.port)})}});
 return platformMailStatus();
}

export async function clearPlatformMailConfig(){
 await prisma.platformSetting.deleteMany({where:{key:KEY}});
 return platformMailStatus();
}
