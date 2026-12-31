import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {parseBulkItems,normalizeReason} from '@/lib/inventory';
import {adjustStock,reconcileVariant,InvError} from '@/lib/inventory-service';
import {notifyBackInStockSafe} from '@/lib/back-in-stock';import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142
export const dynamic='force-dynamic';
const db=prisma as any;
// POST {items:[{productId,variantId?,locationId?,setTo,expectedStock,lowStockThreshold?}],reason?,note?}
// All-or-nothing. 409 {conflicts:[{productId,variantId,expectedStock,currentStock}]}
// when any row changed since editing started — never silently overwrite sales.
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const raw=await readJsonCapped(req,1048576);
 const parsed=parseBulkItems(raw);
 if(parsed.error)return NextResponse.json({error:parsed.error},{status:400});
 const reason=normalizeReason(raw?.reason||'count');
 const note=typeof raw?.note==='string'?raw.note.slice(0,500):'';
 try{
  const out=await db.$transaction(async(tx:any)=>{
   const prepared:any[]=[];const conflicts:any[]=[];
   for(const it of parsed.items!){
    const product=await tx.product.findFirst({where:{id:it.productId,storeId:ctx.store.id},include:{variants:true}});
    if(!product)throw new InvError('NOT_FOUND','Product not found in this store.');
    const variant=it.variantId?product.variants.find((v:any)=>v.id===it.variantId)
     :(product.variants.length===1?product.variants[0]:null);
    if(it.variantId&&!variant)throw new InvError('NOT_FOUND','Variant not found in this store.');
    if(!variant&&product.variants.length>1)throw new InvError('NOT_FOUND','Choose a variant.');
    let current=variant?Math.max(0,variant.stock):Math.max(0,product.stock);
    if(variant&&it.locationId){
     const{levels,locations}=await reconcileVariant(tx,ctx.store,product,variant);
     if(!locations.find((l:any)=>l.id===it.locationId&&l.active))
      throw new InvError('NOT_FOUND','Location not found in this store.');
     current=Math.max(0,levels.find((l:any)=>l.locationId===it.locationId)?.available||0);
    }
    if(current!==it.expectedStock)
     conflicts.push({productId:it.productId,variantId:variant?.id||null,title:product.title,
      expectedStock:it.expectedStock,currentStock:current});
    prepared.push({it,product,variant});
   }
   if(conflicts.length)return{conflicts};
   // next142: product.updated parity, deduped per product (several
   // variant rows of one product = one event with the final total).
   const stockBefore=new Map<string,number>();const thresholdTouched=new Set<string>();
   for(const{it,product}of prepared){
    if(!stockBefore.has(product.id))stockBefore.set(product.id,product.stock);
    if(it.lowStockThreshold!==undefined)thresholdTouched.add(product.id);}
   const results:any[]=[];
   for(const{it,product,variant}of prepared){
    // Re-read: an earlier row for another variant of same product resynced totals.
    const freshP=await tx.product.findFirst({where:{id:product.id},include:{variants:true}});
    const freshV=variant?freshP.variants.find((v:any)=>v.id===variant.id):null;
    const r=await adjustStock(tx,{store:ctx.store,product:freshP,variant:freshV,setTo:it.setTo,
     locationId:it.locationId||null,expectedStock:it.expectedStock,reason,note,
     actor:ctx.user.email,refType:'bulk'});
    if(it.lowStockThreshold!==undefined){
     if(freshV)await tx.variant.update({where:{id:freshV.id},data:{lowStockThreshold:it.lowStockThreshold}});
     else await tx.product.update({where:{id:freshP.id},data:{lowStockThreshold:it.lowStockThreshold}});
    }
    results.push({productId:product.id,variantId:variant?.id||null,...r});
   }
   const webhookProducts:any[]=[];
   for(const pid of stockBefore.keys()){
    const fresh=await tx.product.findFirst({where:{id:pid,storeId:ctx.store.id}});
    if(fresh&&(fresh.stock!==stockBefore.get(fresh.id)||thresholdTouched.has(fresh.id)))
     webhookProducts.push(fresh);}
   return{results,webhookProducts};
  });
  if(out.conflicts)return NextResponse.json({error:'Stock changed while editing. Review and retry.',
   conflicts:out.conflicts},{status:409});
  await logActivity(ctx.user.email,'inventory.bulk',
   `${slug} rows=${out.results.length} reason=${reason}`,ctx.store.id);
  for(const r of out.results)if(r.stock>0)await notifyBackInStockSafe(r.productId);
  for(const p of out.webhookProducts||[])emitWebhook(ctx.store.id,'product.updated',productWebhookData(p)).catch(()=>{});
  return NextResponse.json({ok:true,updated:out.results.length,results:out.results});
 }catch(e:any){
  if(e instanceof InvError)return NextResponse.json({error:e.message},
   {status:e.code==='NOT_FOUND'?404:e.code==='CONFLICT'?409:e.code==='SUSPENDED'?403:400});
  return NextResponse.json({error:'Could not update stock.'},{status:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
