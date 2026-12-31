// dec31-next113: WhatsApp OTP gateway — provider-agnostic, configured
// ONLY in Owner Settings (panel), never env/code. Keys are AES-256-GCM
// encrypted at rest (same envelope as platform integrations), masked in
// every status response, and never logged. When nothing is configured
// sending throws WhatsAppNotConfiguredError — callers must answer
// honestly and offer email fallback, never claim a code was sent.
//
// Providers:
//  - meta:    WhatsApp Business Cloud API (phone-number ID + access
//             token; approved authentication template name recommended,
//             plain text only works inside a 24h customer window)
//  - twilio:  Twilio WhatsApp (account SID + auth token + WhatsApp
//             sender number or messaging service SID; optional
//             approved content template SID)
//  - generic: any HTTPS gateway accepting JSON {to,code,message,
//             purpose} with a Bearer API key (SSRF-guarded public
//             https origin, DNS-checked like the site-URL test)
import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials} from './payment-connections';
import {mutatePlatformSetting} from './platform-setting-cas';
import {isPrivateIp} from './private-ip';
import {maskPhone,normalizePhoneInput} from './whatsapp-otp-shared';

const KEY='whatsapp:otp-gateway';
export type WhatsAppProvider='meta'|'twilio'|'generic';
export interface WhatsAppGatewayConfig{
 provider:string;
 // meta
 phoneNumberId:string;accessToken:string;templateName:string;templateLang:string;
 // twilio
 accountSid:string;authToken:string;fromNumber:string;messagingServiceSid:string;contentSid:string;
 // generic
 endpointUrl:string;apiKey:string;
 // bookkeeping (non-secret, inside the same encrypted doc)
 lastTestAt:string;lastTestOk:string;lastTestDetail:string;
}
const EMPTY:WhatsAppGatewayConfig={provider:'',phoneNumberId:'',accessToken:'',
 templateName:'',templateLang:'en',accountSid:'',authToken:'',fromNumber:'',
 messagingServiceSid:'',contentSid:'',endpointUrl:'',apiKey:'',
 lastTestAt:'',lastTestOk:'',lastTestDetail:''};

export class WhatsAppNotConfiguredError extends Error{
 code='WHATSAPP_NOT_CONFIGURED';
 constructor(){super('WhatsApp gateway is not configured.')}
}
export const isWhatsAppNotConfigured=(e:unknown)=>
 !!e&&typeof e==='object'&&(e as any).code==='WHATSAPP_NOT_CONFIGURED';

const bounded=(v:unknown,max:number)=>{
 if(v===undefined||v===null)return '';
 if(typeof v!=='string')throw new Error('WhatsApp values must be text. Reload and try again.');
 // next114: never silently truncate a secret/URL — a cut token or
 // gateway URL would save "connected" and then fail (or point
 // somewhere the owner did not type) at send time.
 if(v.trim().length>max)throw new Error('Ek value bohat lambi hai. Dobara copy karke paste karein.');
 return v.trim();};

function parseSaved(raw:string|null|undefined):WhatsAppGatewayConfig{
 if(!raw)return{...EMPTY};
 const c=decryptCredentials(raw);
 if(!c)throw new Error('Saved WhatsApp config could not be decrypted. Re-save it in Owner Settings.');
 return{...EMPTY,...Object.fromEntries(Object.keys(EMPTY).map(k=>{
  const v=(c as any)[k];
  if(v!==undefined&&v!==null&&typeof v!=='string')
   throw new Error('Saved WhatsApp config could not be decrypted. Re-save it in Owner Settings.');
  return[k,v||''];}))} as WhatsAppGatewayConfig;
}
async function savedConfig():Promise<WhatsAppGatewayConfig>{
 // Strict: a DB/decrypt failure throws instead of reading as
 // "not configured" (which would silently disable a working gateway
 // or resurrect a disconnected one).
 const row=await prisma.platformSetting.findUnique({where:{key:KEY}});
 return parseSaved(row?.value);
}

/** Which fields a provider needs before it may send. */
function missingFields(c:WhatsAppGatewayConfig):string[]{
 if(c.provider==='meta')
  return[!c.phoneNumberId&&'phone number ID',!c.accessToken&&'access token'].filter(Boolean) as string[];
 if(c.provider==='twilio')
  return[!c.accountSid&&'account SID',!c.authToken&&'auth token',
   !(c.fromNumber||c.messagingServiceSid)&&'WhatsApp sender number'].filter(Boolean) as string[];
 if(c.provider==='generic')
  return[!c.endpointUrl&&'gateway URL',!c.apiKey&&'API key'].filter(Boolean) as string[];
 return['provider'];
}
export const whatsappGatewayConfigured=(c:WhatsAppGatewayConfig)=>missingFields(c).length===0;

/** Masked status — safe for the browser. Never returns a secret. */
export async function whatsappGatewayStatus(){
 const c=await savedConfig();
 const configured=whatsappGatewayConfigured(c);
 return{
  configured,
  provider:['meta','twilio','generic'].includes(c.provider)?c.provider:'',
  missing:configured?[]:missingFields(c),
  // Non-secret identifiers the owner typed, shown back so they can
  // recognise the connection; secrets only as has* booleans.
  phoneNumberId:c.phoneNumberId||'',hasAccessToken:!!c.accessToken,
  templateName:c.templateName||'',templateLang:c.templateLang||'en',
  accountSidMasked:c.accountSid?(c.accountSid.length>8?c.accountSid.slice(0,4)+'…'+c.accountSid.slice(-4):'•••'):'',
  hasAuthToken:!!c.authToken,
  fromNumberMasked:c.fromNumber?maskPhone(c.fromNumber.replace(/\D/g,'')):'',
  hasMessagingService:!!c.messagingServiceSid,hasContentTemplate:!!c.contentSid,
  endpointHost:(()=>{try{return c.endpointUrl?new URL(c.endpointUrl).host:''}catch{return ''}})(),
  hasApiKey:!!c.apiKey,
  lastTestAt:c.lastTestAt||null,
  lastTestOk:c.lastTestOk==='1'?true:c.lastTestOk==='0'?false:null,
  lastTestDetail:c.lastTestDetail||'',
 };
}
/** Fast readiness check for the auth routes (uniform, before any
 *  account lookup). Throws on DB failure — callers fail honestly. */
export async function whatsappGatewayReady():Promise<boolean>{
 return whatsappGatewayConfigured(await savedConfig());
}

/** Public https URL guard for the generic gateway (owner-supplied URL
 *  is fetched server-side with an API key: no userinfo/port/IP/local). */
function publicHttpsUrl(raw:string):string{
 let u:URL;try{u=new URL(raw)}catch{return ''}
 const host=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return '';
 if(!/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(host))return '';
 if(host.endsWith('.local')||host.endsWith('.internal'))return '';
 return u.toString();
}
/** next114 SSRF fix: the generic gateway POST is PINNED to a validated
 *  public IP (custom lookup, TLS SNI/cert on the hostname), exactly
 *  like lib/webhooks-out / platform-integrations. The old
 *  check-then-fetch re-resolved DNS at connect time, so a rebinding
 *  answer could send the OTP + Bearer key to a private address; and
 *  fetch followed redirects, so a public gateway could 302 the
 *  request (status as oracle) at an internal service. Any private
 *  DNS answer refuses the send; redirects are never followed. */
async function postJsonPinned(url:string,headers:Record<string,string>,body:unknown){
 const u=new URL(url);
 const addrs=await lookup(u.hostname,{all:true})
  .catch(()=>[] as {address:string;family:number}[]);
 if(!addrs.length||addrs.some(a=>isPrivateIp(a.address)))
  throw new Error('Gateway URL public address par resolve nahi hota.');
 const payload=JSON.stringify(body);
 const status=await new Promise<number|null>(resolve=>{
  const req=httpsRequest({host:u.hostname,port:443,path:u.pathname||'/',
   method:'POST',servername:u.hostname,timeout:12_000,
   headers:{'content-type':'application/json',
    'content-length':String(Buffer.byteLength(payload)),...headers},
   lookup:(_h:string,_o:any,cb:any)=>cb(null,addrs[0].address,addrs[0].family)},
   res=>{let drained=0;
    res.on('data',(chunk:Buffer)=>{drained+=chunk.length;
     if(drained>65_536)req.destroy(new Error('TIMEOUT'));});
    res.on('end',()=>resolve(res.statusCode||0));});
  // Absolute deadline: socket timeout only fires on inactivity, a
  // slow-drip gateway must not hold the OTP request open.
  const deadline=setTimeout(()=>req.destroy(new Error('TIMEOUT')),12_000);
  req.on('timeout',()=>req.destroy(new Error('TIMEOUT')));
  req.on('error',()=>{clearTimeout(deadline);resolve(null);});
  req.on('close',()=>clearTimeout(deadline));
  req.end(payload);});
 if(status===null)throw new Error('WhatsApp gateway tak nahi pahuncha.');
 if(status<200||status>=300)
  throw new Error(`WhatsApp gateway ne mana kiya (${status}). Settings check karein.`);
}

/** Connect/save. Blank secret keeps the saved secret (same rule as
 *  platform integrations). Owner reauth happens in the API route. */
export async function saveWhatsAppGateway(input:any){
 if(!input||typeof input!=='object'||Array.isArray(input))
  throw new Error('WhatsApp values must be text. Reload and try again.');
 const provider=bounded(input.provider,20).toLowerCase();
 if(!['meta','twilio','generic'].includes(provider))
  throw new Error('Provider chunein: Meta WhatsApp, Twilio, ya Generic gateway.');
 await mutatePlatformSetting(KEY,raw=>{
  const prev=parseSaved(raw);
  const next:WhatsAppGatewayConfig={...prev,provider,
   phoneNumberId:bounded(input.phoneNumberId,40),
   accessToken:bounded(input.accessToken,1000)||prev.accessToken,
   templateName:bounded(input.templateName,120).toLowerCase(),
   templateLang:bounded(input.templateLang,12)||'en',
   accountSid:bounded(input.accountSid,60),
   authToken:bounded(input.authToken,200)||prev.authToken,
   fromNumber:bounded(input.fromNumber,24),
   messagingServiceSid:bounded(input.messagingServiceSid,60),
   contentSid:bounded(input.contentSid,60),
   endpointUrl:bounded(input.endpointUrl,300),
   apiKey:bounded(input.apiKey,1000)||prev.apiKey,
  };
  if(provider==='meta'){
   if(next.phoneNumberId&&!/^\d{5,25}$/.test(next.phoneNumberId))
    throw new Error('Meta phone number ID sirf numbers hota hai (WhatsApp Manager se copy karein).');
   if(next.templateName&&!/^[a-z0-9_]+$/.test(next.templateName))
    throw new Error('Template name chhoti letters, numbers aur _ mein hota hai.');
  }
  if(provider==='twilio'&&next.fromNumber){
   const n=normalizePhoneInput('',next.fromNumber.startsWith('+')?next.fromNumber:'+'+next.fromNumber.replace(/\D/g,''));
   if(!n)throw new Error('Twilio WhatsApp sender number country code ke saath likhein, maslan +923001234567.');
   next.fromNumber='+'+n.digits;
  }
  if(provider==='generic'&&next.endpointUrl){
   const ok=publicHttpsUrl(next.endpointUrl);
   if(!ok)throw new Error('Gateway URL plain public https:// address ho (no port/IP/local).');
   next.endpointUrl=ok;
  }
  const missing=missingFields(next);
  if(missing.length)
   throw new Error('Ye bhi chahiye: '+missing.join(', ')+'.');
  return encryptCredentials({...next});
 });
 return whatsappGatewayStatus();
}
/** Disconnect: removes the panel config entirely. WhatsApp codes stop
 *  immediately; signup/login offer email instead. */
export async function clearWhatsAppGateway(){
 await mutatePlatformSetting(KEY,()=>null);
 return whatsappGatewayStatus();
}

const otpMessage=(code:string)=>
 `Storvia code: ${code}\nYe code 10 minute valid hai. Kisi ke saath share na karein — Storvia kabhi code nahi mangta.`;
const testMessage='Storvia WhatsApp test — agar ye message mila, WhatsApp OTP gateway chal raha hai.';

async function postJson(url:string,headers:Record<string,string>,body:unknown){
 // Fixed provider hosts only (Meta); redirect:'error' so a redirect
 // can never carry the Authorization header / code elsewhere.
 const r=await fetch(url,{method:'POST',redirect:'error',
  headers:{'content-type':'application/json',...headers},
  body:JSON.stringify(body),signal:AbortSignal.timeout(12_000)}).catch(()=>null);
 if(!r)throw new Error('WhatsApp gateway tak nahi pahuncha.');
 if(!r.ok){
  // Provider status only — response bodies can echo request detail
  // (and the code) into logs; never read/log them here.
  await r.body?.cancel().catch(()=>{});
  throw new Error(`WhatsApp gateway ne mana kiya (${r.status}). Settings check karein.`);
 }
 await r.body?.cancel().catch(()=>{});
}

/** Send one WhatsApp message. `code` set = OTP message (template when
 *  configured); otherwise the owner test message. Throws
 *  WhatsAppNotConfiguredError when unconfigured — never fakes a send. */
export async function sendWhatsAppMessage(digits:string,code:string|null,purpose='verify'){
 const c=await savedConfig();
 if(!whatsappGatewayConfigured(c))throw new WhatsAppNotConfiguredError();
 const to=String(digits).replace(/\D/g,'');
 const text=code?otpMessage(code):testMessage;
 if(c.provider==='meta'){
  const url=`https://graph.facebook.com/v21.0/${encodeURIComponent(c.phoneNumberId)}/messages`;
  const body=c.templateName&&code
   ?{messaging_product:'whatsapp',to,type:'template',template:{
      name:c.templateName,language:{code:c.templateLang||'en'},
      components:[{type:'body',parameters:[{type:'text',text:code}]}]}}
   :{messaging_product:'whatsapp',to,type:'text',text:{body:text}};
  await postJson(url,{authorization:`Bearer ${c.accessToken}`},body);
  return{sent:true,via:'meta'};
 }
 if(c.provider==='twilio'){
  const url=`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/Messages.json`;
  const form=new URLSearchParams({To:`whatsapp:+${to}`});
  if(c.messagingServiceSid)form.set('MessagingServiceSid',c.messagingServiceSid);
  else form.set('From',`whatsapp:${c.fromNumber}`);
  if(c.contentSid&&code){
   form.set('ContentSid',c.contentSid);
   form.set('ContentVariables',JSON.stringify({'1':code}));
  }else form.set('Body',text);
  const r=await fetch(url,{method:'POST',redirect:'error',
   headers:{'content-type':'application/x-www-form-urlencoded',
    authorization:'Basic '+Buffer.from(`${c.accountSid}:${c.authToken}`).toString('base64')},
   body:form.toString(),signal:AbortSignal.timeout(12_000)}).catch(()=>null);
  if(!r)throw new Error('WhatsApp gateway tak nahi pahuncha.');
  if(!r.ok){await r.body?.cancel().catch(()=>{});
   throw new Error(`WhatsApp gateway ne mana kiya (${r.status}). Settings check karein.`);}
  await r.body?.cancel().catch(()=>{});
  return{sent:true,via:'twilio'};
 }
 // generic
 const endpoint=publicHttpsUrl(c.endpointUrl);
 if(!endpoint)throw new Error('Gateway URL sahi nahi hai — Owner Settings mein theek karein.');
 await postJsonPinned(endpoint,{authorization:`Bearer ${c.apiKey}`},
  {to:'+'+to,code:code||'',message:text,purpose:code?purpose:'test'});
 return{sent:true,via:'generic'};
}

/** Owner test send to a number the owner types (reauth + rate limit in
 *  the API route). Records last-test status in the config doc. */
export async function testWhatsAppGateway(rawPhone:unknown,country:unknown){
 const n=normalizePhoneInput(country,rawPhone);
 if(!n)throw new Error('Test number country code ke saath likhein, maslan +923001234567.');
 let ok=true,detail='';
 try{
  const r=await sendWhatsAppMessage(n.digits,null,'test');
  detail=`Test message ${maskPhone(n.digits)} par bheja (${r.via}). Phone par check karein.`;
 }catch(e){
  ok=false;
  detail=isWhatsAppNotConfigured(e)
   ?'Pehle WhatsApp gateway connect karein, phir test karein.'
   :(e instanceof Error?e.message:'Test nahi gaya. Dobara try karein.');
 }
 await mutatePlatformSetting(KEY,raw=>{
  if(!raw)return raw;
  const prev=parseSaved(raw);
  return encryptCredentials({...prev,lastTestAt:new Date().toISOString(),
   lastTestOk:ok?'1':'0',lastTestDetail:detail.slice(0,300)});
 }).catch(()=>{});
 return{ok,message:detail,status:await whatsappGatewayStatus()};
}
