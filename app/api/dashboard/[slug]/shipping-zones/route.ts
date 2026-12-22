import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeZones,validateZones,starterZones} from '@/lib/shipping-zones';

// GET: current zones (+ starter template when none configured yet).
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const settings=parseJSON<any>(ctx.store.settings,{});
 const zones=normalizeZones(settings.shippingZones);
 return NextResponse.json({zones,starter:zones.length?null:starterZones(),
  flatFee:Number(settings.shippingFee??250),freeShippingOver:Number(settings.freeShippingOver??0)});
}
// POST {zones:[...]} — owner/admin only. Merges into settings JSON so other
// settings keys (pixels, payments, …) are never wiped.
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const body=await req.json().catch(()=>null);
 if(!body||!Array.isArray(body.zones))return NextResponse.json({error:'Send {zones:[...]}.'},{status:400});
 const zones=normalizeZones(body.zones);
 const err=validateZones(zones);
 if(err)return NextResponse.json({error:err},{status:400});
 const settings={...parseJSON<any>(ctx.store.settings,{}),shippingZones:zones};
 await prisma.store.update({where:{id:ctx.store.id},data:{settings:JSON.stringify(settings)}});
 return NextResponse.json({ok:true,zones});
}
