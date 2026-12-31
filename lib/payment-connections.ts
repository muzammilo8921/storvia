// Seller payment-provider connections — SERVER ONLY (node:crypto, secrets).
// Credentials are encrypted at rest (AES-256-GCM), decrypted only server-side
// at charge/webhook time, and never returned to the browser. OAuth connect is
// preferred where a provider offers it (Stripe Connect); until the platform
// OAuth app is registered, sellers paste their own keys here instead.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {isPlaceholderEnvValue,isUnusableSecretValue} from './env-placeholders';
import type {ProviderId} from './markets';

export const CREDENTIAL_FIELDS:Partial<Record<ProviderId,{key:string;label:string;secret:boolean}[]>>={
  safepay:[{key:'apiKey',label:'API key',secret:true},{key:'secretKey',label:'Secret key',secret:true},{key:'webhookSecret',label:'Webhook secret',secret:true}],
  payfast:[{key:'merchantId',label:'Merchant ID',secret:false},{key:'merchantName',label:'Merchant name (as registered with PayFast)',secret:false},{key:'securedKey',label:'Secured key',secret:true}],
  jazzcash:[{key:'merchantId',label:'Merchant ID',secret:false},{key:'password',label:'Password',secret:true},{key:'integritySalt',label:'Integrity salt',secret:true}],
  easypaisa:[{key:'storeId',label:'Store ID',secret:false},{key:'hashKey',label:'Hash key',secret:true}],
  raast:[{key:'merchantId',label:'Merchant ID / IBAN alias',secret:false},{key:'apiKey',label:'API key',secret:true}],
  stripe:[{key:'secretKey',label:'Secret key',secret:true},{key:'webhookSecret',label:'Webhook signing secret',secret:true}],
};

const GENERIC_FIELDS=[{key:'merchantId',label:'Merchant / Client ID',secret:false},{key:'apiKey',label:'API key',secret:true},{key:'secretKey',label:'Secret key',secret:true},{key:'webhookSecret',label:'Webhook secret (if any)',secret:true}];
import {ALL_PROVIDERS} from './markets';
for(const p of ALL_PROVIDERS){ if(!CREDENTIAL_FIELDS[p]&&p!=='cod'&&p!=='bank_transfer') CREDENTIAL_FIELDS[p]=GENERIC_FIELDS; }
function encKey():Buffer{
  // Placeholder values copied from .env.example are known strings:
  // encrypting seller payment credentials (or signing retry tokens)
  // under one is plaintext-equivalent. Skip them, fail closed below.
  const raw=process.env.PAYMENT_ENCRYPTION_KEY||'';
  if(raw.length>=32&&!isUnusableSecretValue('PAYMENT_ENCRYPTION_KEY',raw))
    return createHash('sha256').update(raw).digest();
  const auth=process.env.AUTH_SECRET||'';
  if(auth.length>=32&&!isUnusableSecretValue('AUTH_SECRET',auth))
    return createHash('sha256').update('storvia-payments:'+auth).digest();
  throw new Error('Payment encryption is not configured on the server.');
}
export function encryptCredentials(obj:Record<string,string>):string{
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',encKey(),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(obj),'utf8'),cipher.final()]);
  return ['v1',iv.toString('base64'),cipher.getAuthTag().toString('base64'),data.toString('base64')].join('.');
}
export function decryptCredentials(blob:string):Record<string,string>|null{
  try{
    const [v,iv,tag,data]=String(blob||'').split('.');
    if(v!=='v1'||!iv||!tag||!data)return null;
    const d=createDecipheriv('aes-256-gcm',encKey(),Buffer.from(iv,'base64'));
    d.setAuthTag(Buffer.from(tag,'base64'));
    const out=JSON.parse(Buffer.concat([d.update(Buffer.from(data,'base64')),d.final()]).toString('utf8'));
    // Plain object only: an array blob is not a credential set.
    if(!out||typeof out!=='object'||Array.isArray(out))return null;
    // Wrong-type values = unreadable doc (dec29-next77, next76 stored-
    // doc rule at the shared envelope): String({})='[object Object]'
    // was manufactured into a platform-mail API key, Meta token,
    // store-mail password and webhook secret by consumers that coerced,
    // while others kept the object as a "saved" credential. Every
    // writer stores strings (platform-mail port included); a legacy
    // numeric port is the one tolerated non-string, null = absent.
    for(const[k,v]of Object.entries(out))
      if(v!==null&&typeof v!=='string'&&!(k==='port'&&typeof v==='number'&&Number.isFinite(v)))
        return null;
    return out;
  }catch{return null}
}

export interface ConnectionStatus{provider:string;status:string;mode:string;publicLabel:string;hasCredentials:boolean;updatedAt:string|null;lastVerifiedAt:string|null}
/** Masked statuses only — safe for the browser. */
export async function connectionStatuses(storeId:string):Promise<ConnectionStatus[]>{
  const rows=await (prisma as any).storePaymentConnection.findMany({where:{storeId}});
  // Honest status (dec29-next77): hasCredentials was !!blob, so an
  // incomplete/undecryptable/disabled/sandbox-mode row claimed
  // connected live keys on the dashboard ("Live at checkout", pay
  // truth) while getConnection/connectedProviderIds refused it.
  // Claim credentials only for a usable row with a complete set —
  // the same rule checkout uses. Corrupt dates read as null, never
  // a RangeError that 500s the whole payments page.
  const iso=(v:any)=>{if(!v)return null;const d=new Date(v);
    return Number.isNaN(d.getTime())?null:d.toISOString()};
  return rows.map((r:any)=>{
    const complete=!!r.encryptedCredentials&&isUsableConnection(r)
      &&credentialsComplete(r.provider,decryptCredentials(r.encryptedCredentials));
    return{provider:r.provider,status:complete?r.status:'ready',
     mode:r.mode==='test'?'test':'live',
     publicLabel:typeof r.publicLabel==='string'?r.publicLabel:'',
     hasCredentials:complete,
     updatedAt:iso(r.updatedAt),lastVerifiedAt:iso(r.lastVerifiedAt)};});
}
/** Fields that must all be present before a provider may take money.
 *  A half-saved connection (e.g. Stripe secret without webhook secret)
 *  must never show as available at checkout. */
export const REQUIRED_FIELDS:Partial<Record<ProviderId,string[]>>={
  safepay:['apiKey','secretKey','webhookSecret'],
  payfast:['merchantId','merchantName','securedKey'],
  stripe:['secretKey','webhookSecret'],
  jazzcash:['merchantId','password','integritySalt'],
  easypaisa:['storeId','hashKey'],
  raast:['merchantId','apiKey'],
};
for(const p of ALL_PROVIDERS){ if(!REQUIRED_FIELDS[p]&&p!=='cod'&&p!=='bank_transfer') REQUIRED_FIELDS[p]=['merchantId','secretKey']; }
export function credentialsComplete(provider:string,creds:Record<string,string>|null):boolean{
  const req=REQUIRED_FIELDS[provider as ProviderId];
  if(!req||!creds||typeof creds!=='object'||Array.isArray(creds))return false;
  // String values only (next51): String({})='[object Object]' and
  // String(['x'])='x' counted a wrong-type secret as connected, so
  // checkout offered a provider that could never charge/verify.
  return req.every(k=>typeof creds[k]==='string'&&!!creds[k].trim());
}
/** Provider ids with COMPLETE saved LIVE credentials (market/checkout
 *  availability). Test/sandbox keys are deliberately excluded: a real
 *  shopper must never be sent to a sandbox checkout that takes no money. */
// Only these statuses may use saved credentials, and only an exact
// 'live'/'test' mode. Availability already allowlisted status, but
// getConnection/getCredentials accepted ANY non-'disabled' status
// (legacy 'error'/'revoked'/'pending') and mapped any unknown mode
// ('sandbox'/'TEST') to live — a connection the dashboard showed as
// not-connected could still charge, verify webhooks and refund, and
// sandbox keys could take real orders. Fail closed (store-mail
// already allowlists status==='connected').
export const isUsableConnection=(row:any):boolean=>
  !!row&&['keys_saved','connected'].includes(row.status)
  &&(row.mode==='live'||row.mode==='test');
export async function connectedProviderIds(storeId:string):Promise<ProviderId[]>{
  const rows=await (prisma as any).storePaymentConnection.findMany({
    where:{storeId,status:{in:['keys_saved','connected']},mode:'live'},
    select:{provider:true,encryptedCredentials:true}});
  return rows.filter((r:any)=>r.encryptedCredentials&&credentialsComplete(r.provider,decryptCredentials(r.encryptedCredentials)))
    .map((r:any)=>r.provider);
}
export interface Connection{creds:Record<string,string>;mode:'test'|'live';status:string}
export async function getConnection(storeId:string,provider:string):Promise<Connection|null>{
  const row=await (prisma as any).storePaymentConnection.findUnique({
    where:{storeId_provider:{storeId,provider}}});
  if(!row?.encryptedCredentials||!isUsableConnection(row))return null;
  const creds=decryptCredentials(row.encryptedCredentials);
  if(!creds||!credentialsComplete(provider,creds))return null;
  return{creds,mode:row.mode,status:row.status};
}
export async function getCredentials(storeId:string,provider:string):Promise<Record<string,string>|null>{
  const row=await (prisma as any).storePaymentConnection.findUnique({
    where:{storeId_provider:{storeId,provider}}});
  if(!row?.encryptedCredentials||!isUsableConnection(row))return null;
  return decryptCredentials(row.encryptedCredentials);
}

/** Stripe hosted Checkout session (seller's own Stripe account, server total). */
export async function createStripeCheckoutSession(args:{
  secretKey:string;amountMinor:number;currency:string;orderNumber:string;
  storeSlug:string;storeName:string;successUrl:string;cancelUrl:string;customerEmail:string;
  /** Reservation expiry: session must not stay payable after stock/gift/
   *  loyalty are released. Stripe requires 30min..24h from creation. */
  expiresAt?:Date;
  /** Defaults to one session per order; retry passes a per-attempt key
   *  only after the previous session is known expired/failed. */
  idempotencyKey?:string;
}):Promise<{url:string;id:string}|{error:string}>{
  const body=new URLSearchParams({
    mode:'payment',
    success_url:args.successUrl,cancel_url:args.cancelUrl,
    customer_email:args.customerEmail,
    'line_items[0][quantity]':'1',
    'line_items[0][price_data][currency]':args.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]':String(args.amountMinor),
    'line_items[0][price_data][product_data][name]':`${args.storeName} order ${args.orderNumber}`,
    'metadata[orderNumber]':args.orderNumber,
    'metadata[storeSlug]':args.storeSlug,
    'payment_intent_data[metadata][orderNumber]':args.orderNumber,
    'payment_intent_data[metadata][storeSlug]':args.storeSlug,
  });
  if(args.expiresAt){
    const exp=Math.floor(args.expiresAt.getTime()/1000);
    const min=Math.floor(Date.now()/1000)+31*60;
    body.set('expires_at',String(Math.max(exp,min)));
  }
  try{
    const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{
      method:'POST',
      headers:{Authorization:`Bearer ${args.secretKey}`,'Content-Type':'application/x-www-form-urlencoded',
        'Idempotency-Key':args.idempotencyKey||`storvia-${args.storeSlug}-${args.orderNumber}`},
      body:body.toString(),signal:AbortSignal.timeout(15_000)});
    const d:any=await r.json().catch(()=>({}));
    // Session id shape (batch65): d.id unchecked meant a missing/
    // foreign id became paymentRef — retry/retrieve/expire then
    // operated on a ref that was never a checkout session, and the
    // webhook binding could never match. cs_ or fail closed.
    if(!r.ok||!d.url||!/^cs_[A-Za-z0-9_]+$/.test(String(d.id||'')))return{error:'Card payment could not start. Try another method.'};
    try{const u=new URL(d.url);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.port||u.username||u.password)throw 0} // :8443 on the right host is still a non-canonical destination
    catch{return{error:'Card payment could not start. Try another method.'}}
    return{url:d.url,id:d.id};
  }catch{return{error:'Card payment could not start. Try another method.'}}
}

/** Read back a Stripe Checkout session (retry: reuse while still open so
 *  a second payable session for the same order is never created). */
export async function retrieveStripeCheckoutSession(secretKey:string,id:string):
 Promise<{url:string;status:string;paymentStatus:string}|null>{
  if(!secretKey||!/^cs_/.test(id))return null;
  try{
    const r=await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`,
      {headers:{Authorization:`Bearer ${secretKey}`},signal:AbortSignal.timeout(15_000)});
    const d:any=await r.json().catch(()=>({}));
    if(!r.ok)return null;
    // Same destination pin as create: a retrieved session URL is only
    // ever reused as a redirect, so https+checkout.stripe.com or ''.
    let url='';try{const u=new URL(String(d.url||''));
     if(u.protocol==='https:'&&u.hostname==='checkout.stripe.com'&&!u.port&&!u.username&&!u.password)url=u.toString()}catch{}
    return{url,status:String(d.status||''),paymentStatus:String(d.payment_status||'')};
  }catch{return null}
}
/** Best-effort expire an open Stripe session (unbound/orphaned session). */
export async function expireStripeCheckoutSession(secretKey:string,id:string):Promise<void>{
  if(!secretKey||!/^cs_/.test(id))return;
  await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}/expire`,
    {method:'POST',headers:{Authorization:`Bearer ${secretKey}`},signal:AbortSignal.timeout(15_000)}).catch(()=>null);
}

/** Signed payment-retry token: binds store slug + order number + the
 *  reservation expiry. The link in the confirmation email can reopen
 *  payment for that one unpaid order until expiry, nothing else. */
export function signPaymentRetryToken(storeSlug:string,orderNumber:string,expiresAt:Date):string{
  const payload=Buffer.from(JSON.stringify({s:storeSlug,o:orderNumber,e:expiresAt.getTime()})).toString('base64url');
  const sig=createHmac('sha256',encKey()).update('retry:'+payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyPaymentRetryToken(token:string,storeSlug:string,orderNumber:string):boolean{
  try{
    const parts=String(token||'').split('.');
    if(parts.length!==2)return false; // canonical form only
    const [payload,sig]=parts;
    if(!payload||!sig)return false;
    const expected=createHmac('sha256',encKey()).update('retry:'+payload).digest('base64url');
    const a=Buffer.from(sig),b=Buffer.from(expected);
    if(a.length!==b.length||!timingSafeEqual(a,b))return false;
    const d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    const exp=Number(d.e);
    return d.s===storeSlug&&d.o===orderNumber&&Number.isFinite(exp)
      &&exp>Date.now()&&exp<=Date.now()+31*86400_000;
  }catch{return false}
}

const safeEq=(a:string,b:string)=>{
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
};
/** Verify a Stripe webhook signature header (t=…,v1=…) over the raw body. */
export function verifyStripeSignature(rawBody:string,header:string,secret:string):boolean{
  if(!header||!secret)return false;
  const pairs=header.split(',').map(p=>p.split('=').map(s=>s.trim()));
  const tRaw=pairs.find(p=>p[0]==='t')?.[1]||'';
  const t=Number(tRaw);if(!t||Math.abs(Date.now()/1000-t)>300)return false;
  const expected=createHmac('sha256',secret).update(`${tRaw}.${rawBody}`).digest('hex');
  // Secret rotation: Stripe may send two v1 values; any match verifies.
  return pairs.filter(p=>p[0]==='v1').some(p=>safeEq(expected,String(p[1]||'')));
}
/** Generic signed webhook: header = hex HMAC-SHA256(secret, rawBody). */
export function verifyHmacSignature(rawBody:string,header:string,secret:string):boolean{
  if(!header||!secret)return false;
  const expected=createHmac('sha256',secret).update(rawBody).digest('hex');
  return safeEq(expected,header.replace(/^sha256=/,'').trim());
}

/** Verify a Safepay webhook: X-SFPY-SIGNATURE = hex HMAC-SHA512(secret, rawBody). */
export function verifySafepaySignature(rawBody:string,header:string,secret:string):boolean{
  if(!header||!secret)return false;
  const expected=createHmac('sha512',secret).update(rawBody).digest('hex');
  return safeEq(expected,header.trim().toLowerCase());
}

/** dec30-next81: ONE Safepay event outcome. The route used to derive
 *  paid/failed/refund independently (paid = succeeded OR success:true),
 *  so a contradictory signed shape credited the paid leg: payment.failed
 *  + success:true paid the order, payment.created + success:true
 *  manufactured a payment from an unknown type, payment.refunded +
 *  success:true ran the paid amount check and blocked the refund, and
 *  payment.refunded + success:false still confirmed the refund. Now:
 *  a known type and the success flag must agree, an unknown non-empty
 *  type is never a payment, and only the legacy type-less success:true
 *  shape still credits. Contradiction = 'ignored' (no claim consumed). */
export function safepayEventOutcome(type:string,success:unknown):
  'paid'|'failed'|'refunded'|'ignored'{
  const t=String(type||'').trim().toLowerCase();
  const yes=success===true||success==='true';
  const no=success===false||success==='false';
  if(t==='payment.succeeded')return no?'ignored':'paid';
  if(t==='payment.failed'||t==='payment.cancelled'||t==='payment.canceled')
    return yes?'ignored':'failed';
  if(t==='payment.refunded')return no?'ignored':'refunded';
  if(!t)return yes?'paid':'ignored';
  return 'ignored';
}

/**
 * Safepay hosted checkout (Express Checkout flow, Safepay docs):
 * POST /order/payments/v3/ (X-SFPY-MERCHANT-SECRET) creates a tracker for
 * the server total in minor units; POST /client/passport/v1/token mints the
 * short-lived tbt; shopper redirects to the hosted page. Payment is only
 * confirmed by the signed webhook — never by the redirect.
 */
export async function createSafepayCheckout(args:{
  apiKey:string;secretKey:string;mode:'test'|'live';
  amountMinor:number;currency:string;orderId:string;
  metadata?:Record<string,string>;successUrl:string;cancelUrl:string;
}):Promise<{url:string;tracker:string}|{error:string}>{
  const host=args.mode==='test'?'https://sandbox.api.getsafepay.com':'https://api.getsafepay.com';
  const headers={'X-SFPY-MERCHANT-SECRET':args.secretKey,'Content-Type':'application/json'};
  try{
    const r=await fetch(`${host}/order/payments/v3/`,{method:'POST',headers,body:JSON.stringify({
      merchant_api_key:args.apiKey,intent:'CYBERSOURCE',mode:'payment',entry_mode:'raw',
      currency:args.currency,amount:args.amountMinor,
      metadata:{source:'hosted',order_id:args.orderId,...(args.metadata||{})}}),signal:AbortSignal.timeout(15_000)});
    const d:any=await r.json().catch(()=>({}));
    const tracker=String(d?.data?.tracker?.token||d?.tracker?.token||'');
    if(!r.ok||!tracker)return{error:'Safepay payment could not start. Try another method.'};
    const t=await fetch(`${host}/client/passport/v1/token`,{method:'POST',headers,body:'{}',signal:AbortSignal.timeout(15_000)});
    const td:any=await t.json().catch(()=>({}));
    const tbt=typeof td?.data==='string'?td.data:String(td?.data?.token||'');
    if(!t.ok||!tbt)return{error:'Safepay payment could not start. Try another method.'};
    const base=args.mode==='test'?'https://sandbox.api.getsafepay.com/checkout/pay':'https://getsafepay.com/checkout/pay';
    const q=new URLSearchParams({tracker,tbt,source:'hosted',
      environment:args.mode==='test'?'sandbox':'production',
      redirect_url:args.successUrl,cancel_url:args.cancelUrl});
    return{url:`${base}?${q.toString()}`,tracker};
  }catch{return{error:'Safepay payment could not start. Try another method.'}}
}

const payfastHost=(mode:'test'|'live')=>mode==='test'
  ?'https://ipguat.apps.net.pk/Ecommerce/api/Transaction'
  :'https://ipg1.apps.net.pk/Ecommerce/api/Transaction';
export const payfastAmount=(amountMinor:number)=>(amountMinor/100).toFixed(2);

/**
 * PayFast (Pakistan) hosted checkout: server requests a one-time access
 * token bound to basket+amount, then the browser form-posts to
 * PostTransaction. Result arrives at CHECKOUT_URL (IPN) and SUCCESS_URL;
 * both carry validation_hash = sha256(basket|securedKey|merchantId|err_code).
 * PKR only. Cards + JazzCash/Easypaisa/Raast on PayFast's hosted page when
 * the merchant account has them enabled.
 */
export async function createPayFastCheckout(args:{
  merchantId:string;merchantName:string;securedKey:string;mode:'test'|'live';
  amountMinor:number;basketId:string;email:string;phone:string;
  successUrl:string;failureUrl:string;ipnUrl:string;description:string;
}):Promise<{action:string;fields:Record<string,string>}|{error:string}>{
  const amount=payfastAmount(args.amountMinor);
  try{
    const body=new URLSearchParams({merchant_id:args.merchantId,secured_key:args.securedKey,
      grant_type:'client_credentials',basket_id:args.basketId,txnamt:amount,currency_code:'PKR'});
    const r=await fetch(`${payfastHost(args.mode)}/GetAccessToken`,{method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},body:body.toString(),signal:AbortSignal.timeout(15_000)});
    const d:any=await r.json().catch(()=>({}));
    const token=String(d?.token||d?.access_token||d?.Token||'');
    if(!r.ok||!token)return{error:'PayFast payment could not start. Try another method.'};
    const signature=createHash('md5')
      .update(`${args.merchantId}:${args.merchantName}:${amount}:${args.basketId}`).digest('hex');
    return{action:`${payfastHost(args.mode)}/PostTransaction`,fields:{
      MERCHANT_ID:args.merchantId,MERCHANT_NAME:args.merchantName,TOKEN:token,PROCCODE:'00',
      TXNAMT:amount,CUSTOMER_MOBILE_NO:args.phone||'',CUSTOMER_EMAIL_ADDRESS:args.email,
      SIGNATURE:signature,VERSION:'STORVIA-PAYMENT-1.0',TXNDESC:args.description.slice(0,200),
      SUCCESS_URL:args.successUrl,FAILURE_URL:args.failureUrl,BASKET_ID:args.basketId,
      ORDER_DATE:new Date().toISOString().slice(0,19).replace('T',' '),CHECKOUT_URL:args.ipnUrl}};
  }catch{return{error:'PayFast payment could not start. Try another method.'}}
}
/** PayFast IPN/return validation hash (constant-time compare). */
export function verifyPayFastHash(args:{basketId:string;securedKey:string;merchantId:string;errCode:string;hash:string}):boolean{
  if(!args.hash||!args.securedKey)return false;
  const expected=createHash('sha256')
    .update(`${args.basketId}|${args.securedKey}|${args.merchantId}|${args.errCode}`).digest('hex');
  return safeEq(expected,args.hash.trim().toLowerCase());
}
