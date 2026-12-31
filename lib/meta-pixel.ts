// Agent 67 — Meta (Facebook) Pixel connect: validation, currency mapping,
// Conversions API (server events) helpers. Browser pixel lives in
// components/pixels.tsx; connect/disconnect/test API in
// app/api/dashboard/[slug]/meta-pixel/route.ts. Settings keys (in the
// Store.settings JSON blob, preserved by normalizeStoreSettings' spread):
//   metaPixelId (public), metaCapiToken (SECRET — never send to storefront),
//   metaTestEventCode, metaConnectedAt, metaPixelName.
import {createHash} from 'node:crypto';
import {validMetaPixelId,isoCurrency,publicPixelSettings} from './pixel-ids';
import {encryptCredentials,decryptCredentials} from './payment-connections';
export function getMetaCapiToken(s:any):string{
 // Encrypted token present but undecryptable (key rotation/corrupt):
 // never resurrect the legacy plaintext field beside it — that token
 // was superseded when the encrypted one was saved. Plaintext-only
 // legacy rows (no enc field) still work.
 if(s?.metaCapiTokenEnc){try{const d=decryptCredentials(String(s.metaCapiTokenEnc));return typeof d?.token==='string'?d.token:''}catch{return ''}}
 // Legacy plaintext field: wrong-type is absent, never '[object Object]'
 // manufactured into a token/mask (dec29-next77).
 return typeof s?.metaCapiToken==='string'?s.metaCapiToken:'';}
export function encryptMetaCapiToken(token:string){return encryptCredentials({token});}
export {validMetaPixelId,publicPixelSettings};

export const validCapiToken=(v:unknown)=>/^[A-Za-z0-9._-]{20,512}$/.test(String(v??'').trim());
export const validTestEventCode=(v:unknown)=>/^TEST\d{3,10}$/i.test(String(v??'').trim());

/** Meta requires ISO-4217 currency; map Storvia display symbols. */
export const metaCurrency=isoCurrency;
export const sha256=(v:string)=>createHash('sha256').update(v.trim().toLowerCase()).digest('hex');
export const maskToken=(t?:string)=>t?`••••${t.slice(-4)}`:'';

export type MetaStatus={connected:boolean;pixelId:string;pixelName:string;capiConfigured:boolean;capiTokenMasked:string;testEventCode:string;connectedAt:string;verified:boolean;verifiedAt:string};
export function metaStatus(settings:any):MetaStatus{
 const s=settings&&typeof settings==='object'?settings:{};
 const pixelId=validMetaPixelId(s.metaPixelId)?String(s.metaPixelId).trim():'';
 // Wrong-type stored fields read as absent, never '[object Object]'
 // in the DTO — and a wrong-type metaVerifiedAt must not manufacture
 // verified:true (dec29-next77).
 const str=(v:any)=>typeof v==='string'?v:'';
 return{connected:!!pixelId,pixelId,pixelName:str(s.metaPixelName),
  capiConfigured:validCapiToken(getMetaCapiToken(s)),capiTokenMasked:maskToken(getMetaCapiToken(s)),
  testEventCode:str(s.metaTestEventCode),connectedAt:str(s.metaConnectedAt),
  // Verified ONLY when Meta accepted this pixel+token pair (metaVerifiedAt
  // is stamped by the connect route at that moment). A saved token alone
  // proves nothing: the pixel ID can be changed later with the old token
  // kept, and legacy saves predate verification stamping.
  verified:!!pixelId&&validCapiToken(getMetaCapiToken(s))&&!!str(s.metaVerifiedAt),
  verifiedAt:str(s.metaVerifiedAt)};
}

const GRAPH='https://graph.facebook.com/v21.0';
async function graph(path:string,init?:RequestInit){
 const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),8000);
 try{const r=await fetch(`${GRAPH}/${path}`,{...init,signal:ctrl.signal});
  const d:any=await r.json().catch(()=>({}));
  return{ok:r.ok,status:r.status,data:d,error:d?.error?.message||''};
 }catch(e:any){return{ok:false,status:0,data:{},error:e?.name==='AbortError'?'Meta timed out':'Could not reach Meta'}}
 finally{clearTimeout(t)}
}
/** Verify a pixel ID + CAPI token pair against Meta; returns pixel name. */
export async function verifyMetaPixel(pixelId:string,token:string){
 const r=await graph(`${pixelId}?fields=name`,{headers:{Authorization:`Bearer ${token}`}});
 if(!r.ok)return{ok:false as const,error:r.error||'Meta rejected this Pixel ID / token pair.'};
 return{ok:true as const,name:String(r.data?.name||'')};
}
export type CapiEvent={eventName:string;eventId?:string;eventSourceUrl?:string;value?:number;currency?:string;
 email?:string;phone?:string;contentIds?:string[];orderId?:string;testEventCode?:string;consent?:boolean};
/** Send one server-side Conversions API event. No-op result when not configured.
 *  Hardening: Purchase requires a dedupe eventId; hash fields are only sent
 *  when well-formed (callers must still only pass VERIFIED email/phone —
 *  a bare checkout email is unverified and must not be hashed to Meta);
 *  content ids are deduped/capped; value must be finite and non-negative. */
export async function sendCapiEvent(settings:any,ev:CapiEvent){
 const st=metaStatus(settings);const token=getMetaCapiToken(settings);
 if(!st.connected||!st.capiConfigured)return{ok:false,skipped:true,error:'Meta CAPI not configured'};
 const eventId=String(ev.eventId||'').trim().slice(0,100);
 if(ev.eventName==='Purchase'&&!eventId)return{ok:false,skipped:true,error:'Purchase requires a dedupe eventId'};
 if(ev.value!=null&&(!Number.isFinite(Number(ev.value))||Number(ev.value)<0))
  return{ok:false,skipped:true,error:'Invalid event value'};
 const user_data:Record<string,string[]>={};
 // Consent gate: hashed personal data (email/phone) is sent only with the
 // shopper's explicit marketing consent. No consent = event still fires
 // (merchant-connected pixel), but with no user_data identifiers.
 if(ev.consent===true){
  const email=String(ev.email||'').trim().toLowerCase();
  if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))user_data.em=[sha256(email)];
  if(ev.phone){let ph=ev.phone.replace(/\D/g,'');if(ph.startsWith('00'))ph=ph.slice(2);
   if(ph.length>=7&&ph.length<=15)user_data.ph=[sha256(ph)];}
 }
 const custom_data:Record<string,unknown>={};
 if(ev.value!=null){custom_data.value=Number(ev.value);custom_data.currency=metaCurrency(ev.currency);}
 const ids=[...new Set((ev.contentIds||[]).map(x=>String(x).slice(0,100)).filter(Boolean))].slice(0,100);
 if(ids.length){custom_data.content_ids=ids;custom_data.content_type='product';}
 if(ev.orderId)custom_data.order_id=String(ev.orderId).slice(0,100);
 const body:any={data:[{event_name:ev.eventName,event_time:Math.floor(Date.now()/1000),
  event_id:eventId||undefined,action_source:'website',event_source_url:ev.eventSourceUrl||undefined,
  user_data,custom_data}]};
 const code=ev.testEventCode||st.testEventCode;
 if(code&&validTestEventCode(code))body.test_event_code=code.toUpperCase();
 const r=await graph(`${st.pixelId}/events`,
  {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body)});
 return{ok:r.ok,skipped:false,error:r.ok?'':(r.error||'Meta rejected the event'),eventsReceived:r.data?.events_received};
}
/** Fire Purchase for an order that has just become paid (payment webhook) or
 *  delivered/collected (COD dashboard transition). Never for unpaid,
 *  cancelled, refunded or returned orders. Same dedupe eventId as checkout's
 *  paid-in-full path and the browser pixel, so Meta counts it once.
 *  Email is included only when the caller verified it (signed-in session);
 *  phone is never taken from the order (unverified at checkout). */
export async function sendPurchaseCapiForPaidOrder(settings:any,order:{
 number:string;total:number;currency?:string;status?:string;paymentStatus?:string;
 email?:string;emailVerified?:boolean;consent?:boolean;refundedMinor?:number;
 productIds?:string[];eventSourceUrl?:string}){
 if(!order?.number)return{ok:false,skipped:true,error:'No order'};
 if(['cancelled','refunded','returned','draft'].includes(String(order.status||'')))
  return{ok:false,skipped:true,error:'Order not purchasable'};
 if(order.paymentStatus==='refunded')
  return{ok:false,skipped:true,error:'Order refunded'};
 if(!(order.paymentStatus==='paid'||order.status==='delivered'))
  return{ok:false,skipped:true,error:'Order not paid yet'};
 // Value = amount actually paid for this order. order.total is the amount
 // due after gift-card/loyalty tenders, so gift-card value is already
 // excluded; net off any partial refund. Nothing paid beyond gift/loyalty
 // (value 0) fires no Purchase.
 const exp=({JPY:0,KRW:0,VND:0,KWD:3,BHD:3,OMR:3} as Record<string,number>)[
  metaCurrency(order.currency)]??2;
 const value=Math.round((Number(order.total||0)
  -Math.max(0,Number(order.refundedMinor)||0)/10**exp)*100)/100;
 if(!Number.isFinite(value)||value<=0)
  return{ok:false,skipped:true,error:'No paid value (gift/loyalty only)'};
 return sendCapiEvent(settings,{eventName:'Purchase',eventId:'purchase-'+order.number,
  value,currency:order.currency,orderId:order.number,consent:order.consent===true,
  ...(order.emailVerified&&order.email?{email:order.email}:{}),
  contentIds:order.productIds||[],eventSourceUrl:order.eventSourceUrl});
}
