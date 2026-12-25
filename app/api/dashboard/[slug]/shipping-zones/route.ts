import {NextResponse} from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import {prisma} from '@/lib/prisma';
import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeZones,normalizePickupLocations,validateZones,starterZones} from '@/lib/shipping-zones';
import {jsonRoute} from '@/lib/api-error';

// GET: current zones (+ starter template when none configured yet).
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const settings=parseJSON<any>(ctx.store.settings,{});
 const zones=normalizeZones(settings.shippingZones);
 return NextResponse.json({zones,starter:zones.length?null:starterZones(),
  pickupLocations:normalizePickupLocations(settings.pickupLocations),
  shippingUncovered:settings.shippingUncovered==='block'?'block':'flat',
  shippingHidePaidWhenFree:settings.shippingHidePaidWhenFree!==false,
  flatFee:Number(settings.shippingFee??250),freeShippingOver:Number(settings.freeShippingOver??0)});
}
// POST {zones:[...]} — owner/admin only. Merges into settings JSON so other
// settings keys (pixels, payments, …) are never wiped.
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const body=await req.json().catch(()=>null);
 if(!body||!Array.isArray(body.zones))return NextResponse.json({error:'Send {zones:[...]}.'},{status:400});
 const zones=normalizeZones(body.zones);
 const pickupLocations=normalizePickupLocations(body.pickupLocations);
 const err=validateZones(zones,pickupLocations);
 if(err)return NextResponse.json({error:err},{status:400});
 const shippingUncovered=body.shippingUncovered==='block'?'block':'flat';
 const shippingHidePaidWhenFree=body.shippingHidePaidWhenFree!==false;
 const settings={...parseJSON<any>(ctx.store.settings,{}),shippingZones:zones,
  pickupLocations,shippingUncovered,shippingHidePaidWhenFree};
 await prisma.store.update({where:{id:ctx.store.id},data:{settings:JSON.stringify(settings)}});
 return NextResponse.json({ok:true,zones,pickupLocations,shippingUncovered,shippingHidePaidWhenFree});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
