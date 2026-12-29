import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {ensureDefaultLocation,listLocations} from '@/lib/inventory-service';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const db=prisma as any;
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 try{
  // GET never mutates (see inventory route): default location is created
  // by the gated POST paths, not by reading this list.
  const locations=await listLocations(db,ctx.store.id);
  const levels=await db.inventoryLevel.groupBy({by:['locationId'],where:{storeId:ctx.store.id},
   _sum:{available:true,unavailable:true}});
  const units=new Map<string,any>(levels.map((l:any)=>[l.locationId,l._sum]));
  return NextResponse.json({data:locations.map((l:any)=>({...l,
   units:units.get(l.id)?.available||0,unavailableUnits:units.get(l.id)?.unavailable||0}))});
 }catch{return NextResponse.json({error:'Could not load locations.'},{status:500});}
}
const Body=z.object({name:z.string().trim().min(1).max(80),address:z.string().max(500).optional(),
 city:z.string().max(100).optional(),country:z.string().max(100).optional(),phone:z.string().max(50).optional(),
 fulfillOnline:z.boolean().optional(),pickupEnabled:z.boolean().optional(),
 pickupReadyHours:strictNumber(z.number().int().min(0).max(720).optional()),
 pickupInstructions:z.string().max(1000).optional(),isDefault:z.boolean().optional()});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Enter a location name.'},{status:400});
 const loc=await db.$transaction(async(tx:any)=>{
  // Serialize location writes per store: count-cap and isDefault
  // unset-then-set raced (parallel creates passed the cap; parallel
  // set-default left two defaults).
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'locations:'+ctx.store.id}))`;
  const count=await tx.location.count({where:{storeId:ctx.store.id}});
  if(count>=200)throw Object.assign(new Error('Location limit reached (200).'),{status:400});
  await ensureDefaultLocation(tx,ctx.store);
  if(p.data.isDefault)await tx.location.updateMany({where:{storeId:ctx.store.id},data:{isDefault:false}});
  return tx.location.create({data:{storeId:ctx.store.id,...p.data,rank:count}});
 }).catch((e:any)=>{if(e?.status===400)return null;throw e});
 if(!loc)return NextResponse.json({error:'Location limit reached (200).'},{status:400});
 return NextResponse.json({ok:true,data:loc});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
