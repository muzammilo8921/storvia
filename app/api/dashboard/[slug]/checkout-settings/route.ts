import {assertStoreWritable} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Agent 82 — Checkout settings API. Owner/admin only. Merges into
// Store.settings.checkout, preserving every other feature's keys.
import {NextResponse} from 'next/server';
import {requireStore,logActivity} from '@/lib/auth';
import {normalizeCheckoutSettings,parseCheckoutSettings,validateCheckoutSettings} from '@/lib/checkout-settings';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas,presentPatch} from '@/lib/store-settings-cas';

async function ctx(slug:string){
 const c=await requireStore(slug);
 if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
 if(!['owner','admin'].includes(c.role))
  return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
 return{c};
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
 return NextResponse.json({ok:true,checkout:parseCheckoutSettings(c!.store.settings)});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const body=await readJsonCapped(req,1048576);
 if(!body||typeof body!=='object')return NextResponse.json({error:'Invalid input'},{status:400});
 // Presence only: merge the keys actually sent over the FRESH stored
 // checkout object, then normalize. The old normalize(body) filled every
 // omitted field with defaults, so a partial save reset the rest; the
 // unconditional write also clobbered concurrent settings saves.
 const patch=presentPatch((body as any).checkout??body);
 const r=await updateStoreSettingsCas(c!.store.id,({settings:stored})=>{
  const storedCheckout=stored.checkout&&typeof stored.checkout==='object'&&!Array.isArray(stored.checkout)?stored.checkout:{};
  const checkout=normalizeCheckoutSettings({...storedCheckout,...patch});
  const invalid=validateCheckoutSettings(checkout);
  if(invalid)return{error:invalid};
  return{settings:{...stored,checkout},value:checkout};
 });
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 const checkout=r.value!;
 await logActivity(c!.user.email,'store.checkout-settings',
  `${slug} phone=${checkout.requirePhone} discounts=${checkout.allowDiscountCodes} giftCards=${checkout.allowGiftCards} terms=${checkout.termsRequired}`,c!.store.id);
 return NextResponse.json({ok:true,checkout});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
