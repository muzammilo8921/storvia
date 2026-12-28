import {assertStoreWritable} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Agent 67 — Meta Pixel connect API (owner/admin of the store only).
// GET    -> connection status (token masked, never returned raw)
// POST   -> {pixelId, capiToken?, testEventCode?} connect (verifies with Meta
//           when a token is supplied); {action:'test'} sends a CAPI test event
// DELETE -> disconnect (clears pixel id + token; storefront stops loading it)
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {metaStatus,validMetaPixelId,validCapiToken,validTestEventCode,verifyMetaPixel,sendCapiEvent,encryptMetaCapiToken,getMetaCapiToken} from '@/lib/meta-pixel';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas} from '@/lib/store-settings-cas';
import {sharedRateLimited} from '@/lib/auth-guard';
export const dynamic='force-dynamic';

async function ctx(slug:string){
 const c=await requireStore(slug);
 if(!c||!['owner','admin'].includes(c.role))
  return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
 const settings=parseJSON<any>(c.store.settings,{});
 return{c,settings:(settings&&typeof settings==='object'&&!Array.isArray(settings))?settings:{}};
}
// CAS merge over fresh blob; patch keys only, so a concurrent domain/
 // bank/token removal is never resurrected by this stale snapshot.
async function save(storeId:string,patch:any){
 const r=await updateStoreSettingsCas(storeId,({settings})=>{
  const p=typeof patch==='function'?patch(settings):patch;
  const next={...settings,...p};return{settings:next,value:next};});
 if(!r.ok)throw Object.assign(new Error(r.error),{status:r.status});
 return r.value;
}
// Only CAS contention (409) reads as "changed in another tab"; a DB
// failure used to claim the same, sending the seller to reload/retry
// a disconnect that never landed. Other errors throw honestly (500).
async function saveOr409(storeId:string,patch:any){
 try{return{next:await save(storeId,patch)}}
 catch(e:any){if(e?.status===409)return{next:null};throw e}
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,settings}=await ctx(slug);if(error)return error;
 return NextResponse.json({ok:true,...metaStatus(settings)});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c,settings}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const body=(await readJsonCapped(req,1048576))??{};
 if(body?.action==='test'){
  if(await sharedRateLimited(null,'meta-pixel-test',c!.store.id,10,3600_000))
   return NextResponse.json({error:'Too many test events. Try again later.'},{status:429});
  const st=metaStatus(settings);
  if(!st.connected)return NextResponse.json({error:'Connect a Meta Pixel first.'},{status:400});
  if(!st.capiConfigured)return NextResponse.json({ok:true,browserOnly:true,
   message:'Browser pixel is connected. Open your storefront, then check Meta Events Manager → Test Events. Add a Conversions API token to also test server events.'});
  const r=await sendCapiEvent(settings,{eventName:'PageView',
   eventSourceUrl:`https://storvia.example/s/${slug}`,testEventCode:body?.testEventCode});
  if(!r.ok)return NextResponse.json({error:r.error||'Test event failed.'},{status:502});
  await logActivity(c!.user.email,'store.meta_pixel.test',slug);
  return NextResponse.json({ok:true,message:`Test event received by Meta (${r.eventsReceived??1}). Check Events Manager → Test Events${metaStatus(settings).testEventCode?' with your test code':''}.`});
 }
 const pixelId=String(body?.pixelId||'').trim();
 const capiToken=String(body?.capiToken||'').trim();
 const testEventCode=String(body?.testEventCode||'').trim().toUpperCase();
 if(!validMetaPixelId(pixelId))
  return NextResponse.json({error:'Enter a valid Meta Pixel ID — numbers only, from Events Manager → Data Sources (e.g. 123456789012345).'},{status:400});
 if(capiToken&&!validCapiToken(capiToken))
  return NextResponse.json({error:'That Conversions API token looks invalid. Generate one in Events Manager → Settings → Conversions API.'},{status:400});
 if(testEventCode&&!validTestEventCode(testEventCode))
  return NextResponse.json({error:'Test event code must look like TEST12345 (Events Manager → Test Events).'},{status:400});
 let pixelName=String(settings.metaPixelName||'');
 if(capiToken){ // verify the pair with Meta before saving anything
  const v=await verifyMetaPixel(pixelId,capiToken);
  if(!v.ok)return NextResponse.json({error:`Meta could not verify this pixel/token: ${v.error}`},{status:400});
  pixelName=v.name||pixelName;
 }
 let enc='';try{enc=capiToken?encryptMetaCapiToken(capiToken):'';}catch{if(capiToken)return NextResponse.json({error:'Encryption is not configured on the server yet.'},{status:503});}
 // No new token: preserve the FRESH stored token inside the CAS merge
 // (never write back the snapshot's, which may have been disconnected).
 const base:any={metaPixelId:pixelId,metaPixelName:pixelName,
  metaTestEventCode:testEventCode,metaConnectedAt:new Date().toISOString(),metaCapiToken:''};
 if(capiToken){base.metaCapiTokenEnc=enc;base.metaVerifiedAt=new Date().toISOString();}
 // Decided on the FRESH blob inside the CAS merge, not the snapshot:
 // same-pixel re-save keeps token+stamp; a pixel CHANGE without a new
 // token must drop the old dataset's CAPI token + verified stamp —
 // otherwise server events keep firing at the new pixel with the old
 // pixel's credential and the panel claims CAPI is configured.
 const {next}=await saveOr409(c!.store.id,(fresh:any)=>({...base,
  ...(!capiToken&&String(fresh.metaPixelId||'')!==pixelId
    ?{metaCapiTokenEnc:'',metaVerifiedAt:''}:{})}));
 if(!next)return NextResponse.json({error:'Settings were just changed in another tab. Reload and save again.'},{status:409});
 await logActivity(c!.user.email,'store.meta_pixel.connect',`${slug} pixel=${pixelId} capi=${!!capiToken||!!getMetaCapiToken(settings)}`);
 return NextResponse.json({ok:true,...metaStatus(next),
  message:capiToken?'Meta Pixel connected and verified with Meta.':'Meta Pixel connected. Events now fire on your storefront.'});
}
async function DELETEHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c,settings}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const {next}=await saveOr409(c!.store.id,{metaPixelId:'',metaCapiToken:'',metaCapiTokenEnc:'',metaTestEventCode:'',metaPixelName:'',metaConnectedAt:'',metaVerifiedAt:''});
 if(!next)return NextResponse.json({error:'Settings were just changed in another tab. Reload and save again.'},{status:409});
 await logActivity(c!.user.email,'store.meta_pixel.disconnect',slug);
 return NextResponse.json({ok:true,...metaStatus(next),message:'Meta Pixel disconnected.'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
