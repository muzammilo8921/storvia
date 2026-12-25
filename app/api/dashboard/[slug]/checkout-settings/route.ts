import {assertStoreWritable} from '@/lib/tenant';
// Agent 82 — Checkout settings API. Owner/admin only. Merges into
// Store.settings.checkout, preserving every other feature's keys.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeCheckoutSettings,parseCheckoutSettings,validateCheckoutSettings} from '@/lib/checkout-settings';
import {jsonRoute} from '@/lib/api-error';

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
 const body=await req.json().catch(()=>null);
 if(!body||typeof body!=='object')return NextResponse.json({error:'Invalid input'},{status:400});
 const checkout=normalizeCheckoutSettings((body as any).checkout??body);
 const invalid=validateCheckoutSettings(checkout);
 if(invalid)return NextResponse.json({error:invalid},{status:400});
 const stored=parseJSON<any>(c!.store.settings,{});
 const settings={...(stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:{}),checkout};
 await prisma.store.update({where:{id:c!.store.id},data:{settings:JSON.stringify(settings)}});
 await logActivity(c!.user.email,'store.checkout-settings',
  `${slug} phone=${checkout.requirePhone} discounts=${checkout.allowDiscountCodes} giftCards=${checkout.allowGiftCards} terms=${checkout.termsRequired}`,c!.store.id);
 return NextResponse.json({ok:true,checkout});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
