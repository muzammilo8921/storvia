// Agent 67 — Meta (Facebook) Pixel connect: validation, currency mapping,
// Conversions API (server events) helpers. Browser pixel lives in
// components/pixels.tsx; connect/disconnect/test API in
// app/api/dashboard/[slug]/meta-pixel/route.ts. Settings keys (in the
// Store.settings JSON blob, preserved by normalizeStoreSettings' spread):
//   metaPixelId (public), metaCapiToken (SECRET — never send to storefront),
//   metaTestEventCode, metaConnectedAt, metaPixelName.
import {createHash} from 'node:crypto';

/** Real Meta pixel/dataset IDs are numeric (typically 15-16 digits). */
export const validMetaPixelId=(v:unknown)=>/^\d{10,20}$/.test(String(v??'').trim());
export const validCapiToken=(v:unknown)=>/^[A-Za-z0-9._-]{20,512}$/.test(String(v??'').trim());
export const validTestEventCode=(v:unknown)=>/^TEST\d{3,10}$/i.test(String(v??'').trim());

/** Meta requires ISO-4217 currency; map Storvia display symbols. */
export function metaCurrency(c?:string):string{
 const m:Record<string,string>={Rs:'PKR',PKR:'PKR','$':'USD',USD:'USD','€':'EUR',EUR:'EUR','£':'GBP',GBP:'GBP',AED:'AED',SAR:'SAR',INR:'INR',BDT:'BDT'};
 return m[String(c||'Rs').trim()]||'PKR';
}
export const sha256=(v:string)=>createHash('sha256').update(v.trim().toLowerCase()).digest('hex');
export const maskToken=(t?:string)=>t?`••••${t.slice(-4)}`:'';

export type MetaStatus={connected:boolean;pixelId:string;pixelName:string;capiConfigured:boolean;capiTokenMasked:string;testEventCode:string;connectedAt:string};
export function metaStatus(settings:any):MetaStatus{
 const s=settings&&typeof settings==='object'?settings:{};
 const pixelId=validMetaPixelId(s.metaPixelId)?String(s.metaPixelId).trim():'';
 return{connected:!!pixelId,pixelId,pixelName:String(s.metaPixelName||''),
  capiConfigured:validCapiToken(s.metaCapiToken),capiTokenMasked:maskToken(String(s.metaCapiToken||'')),
  testEventCode:String(s.metaTestEventCode||''),connectedAt:String(s.metaConnectedAt||'')};
}
/** Strip secrets before settings reach any client component / storefront. */
export function publicPixelSettings(settings:any){
 const s=settings&&typeof settings==='object'?settings:{};
 return{metaPixelId:s.metaPixelId||'',tiktokPixelId:s.tiktokPixelId||'',gaId:s.gaId||'',gtmId:s.gtmId||'',currency:s.currency||'Rs'};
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
 const r=await graph(`${pixelId}?fields=name&access_token=${encodeURIComponent(token)}`);
 if(!r.ok)return{ok:false as const,error:r.error||'Meta rejected this Pixel ID / token pair.'};
 return{ok:true as const,name:String(r.data?.name||'')};
}
export type CapiEvent={eventName:string;eventId?:string;eventSourceUrl?:string;value?:number;currency?:string;
 email?:string;phone?:string;contentIds?:string[];orderId?:string;testEventCode?:string};
/** Send one server-side Conversions API event. No-op result when not configured. */
export async function sendCapiEvent(settings:any,ev:CapiEvent){
 const st=metaStatus(settings);const token=String(settings?.metaCapiToken||'');
 if(!st.connected||!st.capiConfigured)return{ok:false,skipped:true,error:'Meta CAPI not configured'};
 const user_data:Record<string,string[]>={};
 if(ev.email)user_data.em=[sha256(ev.email)];
 if(ev.phone){const p=ev.phone.replace(/\D/g,'');if(p)user_data.ph=[sha256(p)];}
 const custom_data:Record<string,unknown>={};
 if(ev.value!=null){custom_data.value=Number(ev.value);custom_data.currency=metaCurrency(ev.currency);}
 if(ev.contentIds?.length){custom_data.content_ids=ev.contentIds;custom_data.content_type='product';}
 if(ev.orderId)custom_data.order_id=ev.orderId;
 const body:any={data:[{event_name:ev.eventName,event_time:Math.floor(Date.now()/1000),
  event_id:ev.eventId||undefined,action_source:'website',event_source_url:ev.eventSourceUrl||undefined,
  user_data,custom_data}]};
 const code=ev.testEventCode||st.testEventCode;
 if(code&&validTestEventCode(code))body.test_event_code=code.toUpperCase();
 const r=await graph(`${st.pixelId}/events?access_token=${encodeURIComponent(token)}`,
  {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return{ok:r.ok,skipped:false,error:r.ok?'':(r.error||'Meta rejected the event'),eventsReceived:r.data?.events_received};
}
