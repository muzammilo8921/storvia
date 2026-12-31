import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {adjustStock,InvError} from '@/lib/inventory-service';
import {notifyBackInStockSafe} from '@/lib/back-in-stock';import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142
export const dynamic='force-dynamic';
const db=prisma as any;
const Body=z.object({action:z.enum(['ship','receive','cancel']),
 items:z.array(z.object({itemId:z.string().min(1).max(100),
  qty:strictNumber(z.number().int().min(0).max(1_000_000).optional()),
  rejectedQty:strictNumber(z.number().int().min(0).max(1_000_000).optional())})).max(100).optional()});
// ship: draft -> in_transit (origin stock out, incoming at destination)
// receive: accept qty per line (default all remaining); rejectedQty goes to
//   unavailable (damaged) at destination; partial receipt stays open.
// cancel: draft -> cancelled; in-transit remainder returns to origin.
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid action.'},{status:400});
 const restocked:string[]=[];
 try{
  const{transfer,webhookProducts}=await db.$transaction(async(tx:any)=>{
   // Serialize ship/receive/cancel per transfer: stale-status reads let
   // concurrent receive+cancel both credit stock (origin refund + dest
   // receipt) when locations are non-fulfilling (variant CAS is a no-op).
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'transfer:'+id}))`;
   const t=await tx.transfer.findFirst({where:{id,storeId:ctx.store.id},include:{items:true}});
   if(!t)throw new InvError('NOT_FOUND','Transfer not found.');
   // next142: product.updated parity, deduped per product; before-stock
   // captured on first move so non-fulfilling-location moves (product
   // total unchanged) stay silent.
   const stockBefore=new Map<string,number>();
   const move=async(item:any,locationId:string,delta:number,reason:string,deltaUnavailable=0)=>{
    const product=await tx.product.findFirst({where:{id:item.productId,storeId:ctx.store.id},include:{variants:true}});
    const variant=product?.variants.find((v:any)=>v.id===item.variantId);
    if(!product||!variant)throw new InvError('NOT_FOUND','A transfer item no longer exists.');
    if(!stockBefore.has(product.id))stockBefore.set(product.id,product.stock);
    const r=await adjustStock(tx,{store:ctx.store,product,variant,delta,locationId,reason,
     deltaUnavailable,actor:ctx.user.email,refType:'transfer',refId:t.id,note:t.number});
    if(delta>0)restocked.push(product.id);return r;};
   const finish=async(transferRow:any)=>{
    const webhookProducts:any[]=[];
    for(const pid of stockBefore.keys()){
     const fresh=await tx.product.findFirst({where:{id:pid,storeId:ctx.store.id}});
     if(fresh&&fresh.stock!==stockBefore.get(fresh.id))webhookProducts.push(fresh);}
    return{transfer:transferRow,webhookProducts};};
   if(p.data.action==='ship'){
    if(t.status!=='draft')throw new InvError('BAD','Only a draft transfer can ship.');
    for(const item of t.items){
     await move(item,t.originLocationId,-item.qty,'transfer_out');
     await tx.transferItem.update({where:{id:item.id},data:{shippedQty:item.qty}});}
    return finish(await tx.transfer.update({where:{id},data:{status:'in_transit'},include:{items:true}}));
   }
   if(p.data.action==='cancel'){
    if(!['draft','in_transit','partially_received'].includes(t.status))
     throw new InvError('BAD','This transfer cannot be cancelled.');
    if(t.status!=='draft')for(const item of t.items){
     const left=item.shippedQty-item.receivedQty-item.rejectedQty;
     if(left>0)await move(item,t.originLocationId,left,'transfer_cancel');}
    return finish(await tx.transfer.update({where:{id},data:{status:'cancelled'},include:{items:true}}));
   }
   // receive
   if(!['in_transit','partially_received'].includes(t.status))
    throw new InvError('BAD','Only an in-transit transfer can be received.');
   const wanted=new Map((p.data.items||[]).map(i=>[i.itemId,i]));
   for(const item of t.items){
    const left=item.shippedQty-item.receivedQty-item.rejectedQty;
    if(left<=0)continue;
    const w=wanted.get(item.id);
    const qty=w?(w.qty??0):left;const rejected=w?.rejectedQty||0;
    if(qty+rejected>left)throw new InvError('BAD',`Receiving more than shipped for ${item.title}.`);
    if(qty>0)await move(item,t.destinationLocationId,qty,'transfer_in');
    if(rejected>0)await move(item,t.destinationLocationId,0,'damaged',rejected);
    if(qty||rejected)await tx.transferItem.update({where:{id:item.id},
     data:{receivedQty:{increment:qty},rejectedQty:{increment:rejected}}});
   }
   const fresh=await tx.transfer.findFirst({where:{id},include:{items:true}});
   const done=fresh.items.every((i:any)=>i.receivedQty+i.rejectedQty>=i.shippedQty);
   return finish(await tx.transfer.update({where:{id},
    data:{status:done?'transferred':'partially_received'},include:{items:true}}));
  });
  for(const pid of[...new Set(restocked)])await notifyBackInStockSafe(pid);
  for(const p of webhookProducts)emitWebhook(ctx.store.id,'product.updated',productWebhookData(p)).catch(()=>{});
  return NextResponse.json({ok:true,data:transfer});
 }catch(e:any){
  if(e instanceof InvError)return NextResponse.json({error:e.message},
   {status:e.code==='NOT_FOUND'?404:e.code==='CONFLICT'?409:e.code==='SUSPENDED'?403:400});
  return NextResponse.json({error:'Could not update transfer.'},{status:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
