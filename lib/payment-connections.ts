// Seller payment-provider connections — SERVER ONLY (node:crypto, secrets).
// Credentials are encrypted at rest (AES-256-GCM), decrypted only server-side
// at charge/webhook time, and never returned to the browser. OAuth connect is
// preferred where a provider offers it (Stripe Connect); until the platform
// OAuth app is registered, sellers paste their own keys here instead.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import type {ProviderId} from './markets';

export const CREDENTIAL_FIELDS:Partial<Record<ProviderId,{key:string;label:string;secret:boolean}[]>>={
  safepay:[{key:'apiKey',label:'API key',secret:true},{key:'secretKey',label:'Secret key',secret:true},{key:'webhookSecret',label:'Webhook secret',secret:true}],
  payfast:[{key:'merchantId',label:'Merchant ID',secret:false},{key:'securedKey',label:'Secured key',secret:true},{key:'webhookSecret',label:'Webhook secret',secret:true}],
  jazzcash:[{key:'merchantId',label:'Merchant ID',secret:false},{key:'password',label:'Password',secret:true},{key:'integritySalt',label:'Integrity salt',secret:true}],
  easypaisa:[{key:'storeId',label:'Store ID',secret:false},{key:'hashKey',label:'Hash key',secret:true}],
  raast:[{key:'merchantId',label:'Merchant ID / IBAN alias',secret:false},{key:'apiKey',label:'API key',secret:true}],
  stripe:[{key:'secretKey',label:'Secret key',secret:true},{key:'webhookSecret',label:'Webhook signing secret',secret:true}],
};

function encKey():Buffer{
  const raw=process.env.PAYMENT_ENCRYPTION_KEY||'';
  if(raw.length>=32)return createHash('sha256').update(raw).digest();
  const auth=process.env.AUTH_SECRET||'';
  if(auth.length>=32)return createHash('sha256').update('storvia-payments:'+auth).digest();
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
    return out&&typeof out==='object'?out:null;
  }catch{return null}
}

export interface ConnectionStatus{provider:string;status:string;mode:string;publicLabel:string;hasCredentials:boolean;updatedAt:string|null}
/** Masked statuses only — safe for the browser. */
export async function connectionStatuses(storeId:string):Promise<ConnectionStatus[]>{
  const rows=await (prisma as any).storePaymentConnection.findMany({where:{storeId}});
  return rows.map((r:any)=>({provider:r.provider,status:r.status,mode:r.mode,
    publicLabel:r.publicLabel||'',hasCredentials:!!r.encryptedCredentials,
    updatedAt:r.updatedAt?new Date(r.updatedAt).toISOString():null}));
}
/** Provider ids with saved credentials (for market method availability). */
export async function connectedProviderIds(storeId:string):Promise<ProviderId[]>{
  const rows=await (prisma as any).storePaymentConnection.findMany({
    where:{storeId,status:{in:['keys_saved','connected']}},select:{provider:true,encryptedCredentials:true}});
  return rows.filter((r:any)=>r.encryptedCredentials).map((r:any)=>r.provider);
}
export async function getCredentials(storeId:string,provider:string):Promise<Record<string,string>|null>{
  const row=await (prisma as any).storePaymentConnection.findUnique({
    where:{storeId_provider:{storeId,provider}}});
  if(!row?.encryptedCredentials||row.status==='disabled')return null;
  return decryptCredentials(row.encryptedCredentials);
}

/** Stripe hosted Checkout session (seller's own Stripe account, server total). */
export async function createStripeCheckoutSession(args:{
  secretKey:string;amountMinor:number;currency:string;orderNumber:string;
  storeSlug:string;storeName:string;successUrl:string;cancelUrl:string;customerEmail:string;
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
  try{
    const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{
      method:'POST',
      headers:{Authorization:`Bearer ${args.secretKey}`,'Content-Type':'application/x-www-form-urlencoded',
        'Idempotency-Key':`storvia-${args.storeSlug}-${args.orderNumber}`},
      body:body.toString()});
    const d:any=await r.json().catch(()=>({}));
    if(!r.ok||!d.url)return{error:'Card payment could not start. Try another method.'};
    return{url:d.url,id:d.id};
  }catch{return{error:'Card payment could not start. Try another method.'}}
}

const safeEq=(a:string,b:string)=>{
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
};
/** Verify a Stripe webhook signature header (t=…,v1=…) over the raw body. */
export function verifyStripeSignature(rawBody:string,header:string,secret:string):boolean{
  if(!header||!secret)return false;
  const parts=Object.fromEntries(header.split(',').map(p=>p.split('=').map(s=>s.trim())));
  const t=Number(parts.t);if(!t||Math.abs(Date.now()/1000-t)>300)return false;
  const expected=createHmac('sha256',secret).update(`${parts.t}.${rawBody}`).digest('hex');
  return safeEq(expected,String(parts.v1||''));
}
/** Generic signed webhook: header = hex HMAC-SHA256(secret, rawBody). */
export function verifyHmacSignature(rawBody:string,header:string,secret:string):boolean{
  if(!header||!secret)return false;
  const expected=createHmac('sha256',secret).update(rawBody).digest('hex');
  return safeEq(expected,header.replace(/^sha256=/,'').trim());
}
