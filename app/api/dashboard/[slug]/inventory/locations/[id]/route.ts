import {NextResponse} from 'next/server';import {z} from 'zod';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {resyncVariantTotals} from '@/lib/inventory-service';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next147
import {notifyBackInStockSafe} from '@/lib/back-in-stock'; // dec31-next147
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const db=prisma as any;
const Body=z.object({name:z.string().trim().min(1).max(80).optional(),address:z.string().max(500).optional(),
 city:z.string().max(100).optional(),country:z.string().max(100).optional(),phone:z.string().max(50).optional(),
 fulfillOnline:z.boolean().optional(),pickupEnabled:z.boolean().optional(),
 pickupReadyHours:strictNumber(z.number().int().min(0).max(720).optional()),
 pickupInstructions:z.string().max(1000).optional(),isDefault:z.boolean().optional(),
 active:z.boolean().optional(),rank:strictNumber(z.number().int().min(0).max(10000).optional())});
// PATCH: edit / set default / deactivate (soft; blocked with stock or open
// transfers, and the default must be moved first). DELETE = deactivate.
async function patch(req:Request,slug:string,id:string,forceDeactivate=false){
 const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const __pw=assertStoreWritable(ctx.store as any);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const p=Body.safeParse(forceDeactivate?{active:false}:await readJsonCapped(req,1048576));
 if(!p.success||!Object.keys(p.data).length)return NextResponse.json({error:'Invalid input'},{status:400});
 try{
  const{loc,webhookProducts,restocked}=await db.$transaction(async(tx:any)=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'locations:'+ctx.store.id}))`;
   const cur=await tx.location.findFirst({where:{id,storeId:ctx.store.id}});
   if(!cur)throw Object.assign(new Error('Location not found.'),{status:404});
   if(p.data.active===false&&cur.active){
    if(cur.isDefault)throw Object.assign(new Error('Set another default location first.'),{status:400});
    const stock=await tx.inventoryLevel.aggregate({where:{locationId:id},
     _sum:{available:true,unavailable:true}});
    if((stock._sum.available||0)+(stock._sum.unavailable||0)>0)
     throw Object.assign(new Error('Move stock out of this location first.'),{status:400});
    const open=await tx.transfer.count({where:{storeId:ctx.store.id,
     status:{in:['draft','in_transit','partially_received']},
     OR:[{originLocationId:id},{destinationLocationId:id}]}});
    if(open)throw Object.assign(new Error('Finish open transfers for this location first.'),{status:400});
   }
   // dec30-next108: active toggle moves the same invariant (a level at
   // an inactive location is not sellable; reactivating restores it),
   // so resync on either toggle, not fulfillOnline alone.
   const toggle=(p.data.fulfillOnline!==undefined&&p.data.fulfillOnline!==cur.fulfillOnline)
    ||(p.data.active!==undefined&&p.data.active!==cur.active);
   // dec31-next147: the resync moves sellable stock for every product
   // stocked here at once, but emitted nothing — a catalogue/stock
   // integration subscribed to product.updated went stale with no
   // error (next142/143 residual), and shoppers waiting on a
   // back-in-stock alert were never told when a location coming back
   // online restored stock. Snapshot only products with a level at
   // this location (the only ones the toggle can move), diff after.
   const stockBefore=new Map<string,number>();
   if(toggle){
    const levels=await tx.inventoryLevel.findMany({where:{locationId:id},select:{variantId:true}});
    const variantIds=[...new Set(levels.map((l:any)=>l.variantId))];
    if(variantIds.length){
     const vars=await tx.variant.findMany({where:{id:{in:variantIds}},select:{productId:true}});
     const pids=[...new Set(vars.map((v:any)=>v.productId))];
     const before=await tx.product.findMany({where:{id:{in:pids},storeId:ctx.store.id},
      select:{id:true,stock:true}});
     for(const b of before)stockBefore.set(b.id,b.stock);
    }
   }
   if(p.data.isDefault)await tx.location.updateMany({where:{storeId:ctx.store.id},data:{isDefault:false}});
   const updated=await tx.location.update({where:{id},data:p.data});
   if(toggle)await resyncVariantTotals(tx,ctx.store.id);
   const webhookProducts:any[]=[];const restocked:string[]=[];
   if(stockBefore.size){
    const after=await tx.product.findMany({where:{id:{in:[...stockBefore.keys()]},storeId:ctx.store.id}});
    for(const p of after)if(p.stock!==stockBefore.get(p.id)){
     webhookProducts.push(p);
     if(stockBefore.get(p.id)===0&&p.stock>0)restocked.push(p.id);
    }
   }
   return{loc:updated,webhookProducts,restocked};
  });
  // After commit, fire-and-forget like every other product.updated
  // door: a webhook failure can never fail the committed toggle.
  for(const p of webhookProducts)emitWebhook(ctx.store.id,'product.updated',productWebhookData(p)).catch(()=>{});
  for(const pid of restocked)await notifyBackInStockSafe(pid);
  return NextResponse.json({ok:true,data:loc});
 }catch(e:any){if(e?.status)return NextResponse.json({error:e.message},{status:e.status});
  logEvent('error','inventory.location_update_failed',{message:e instanceof Error?e.message:String(e)});return NextResponse.json({error:'Could not update location.'},{status:500});}
}
async function PATCHHandler(req:Request,{params}:{params:Promise<{slug:string;id:string}>}){
 const{slug,id}=await params;return patch(req,slug,id);}
async function DELETEHandler(req:Request,{params}:{params:Promise<{slug:string;id:string}>}){
 const{slug,id}=await params;return patch(req,slug,id,true);}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const PATCH=jsonRoute(PATCHHandler);
export const DELETE=jsonRoute(DELETEHandler);
