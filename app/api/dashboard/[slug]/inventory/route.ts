import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {inventoryRows,inventorySummary,parseAdjustment} from '@/lib/inventory';
import {adjustStock,listLocations,incomingMap,InvError} from '@/lib/inventory-service';
import {parseStoreSettings} from '@/lib/store-settings';
import {notifyBackInStockSafe} from '@/lib/back-in-stock';import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142
export const dynamic='force-dynamic';
const db=prisma as any;
// GET /api/dashboard/:slug/inventory?status=out|low|in&q=&threshold=
// Rows carry per-location levels + incoming; summary/threshold back-compat.
// POST {productId,variantId?,setTo|delta,locationId?,reason?,note?,expectedStock?,lowStockThreshold?}
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);
 const storeDefault=parseStoreSettings(ctx.store.settings).lowStockThreshold;
 const rawT=u.searchParams.get('threshold');
 const threshold=rawT===null||rawT===''?storeDefault:Math.min(100000,Math.max(0,parseInt(rawT,10)||0));
 const products=await prisma.product.findMany({where:{storeId:ctx.store.id},include:{variants:true},orderBy:{title:'asc'},take:5000});
 let locations:any[]=[];let levels:any[]=[];let incoming=new Map<string,number>();
 try{
  // GET never mutates: no ensureDefaultLocation/reconcile here (that let
  // plain staff and suspended stores write locations/levels/movements on
  // a read). Reconciliation happens on the gated POST adjust/bulk paths;
  // until then rows serve single-pool stock with whatever levels exist.
  locations=await listLocations(db,ctx.store.id);
  levels=await db.inventoryLevel.findMany({where:{storeId:ctx.store.id},take:20000});
  incoming=await incomingMap(db,ctx.store.id);
 }catch{/* pre-migration DB: single-pool rows still served */}
 const levelByVariant=new Map<string,any[]>();
 for(const l of levels){const arr=levelByVariant.get(l.variantId)||[];arr.push(l);levelByVariant.set(l.variantId,arr);}
 let rows=inventoryRows(products,threshold).map(r=>({...r,
  levels:(r.variantId?levelByVariant.get(r.variantId)||[]:[]).map((l:any)=>({locationId:l.locationId,
   available:l.available,unavailable:l.unavailable,incoming:incoming.get(r.variantId+':'+l.locationId)||0})),
  incoming:[...incoming.entries()].filter(([k])=>k.startsWith((r.variantId||'')+':'))
   .reduce((s,[,v])=>s+v,0)}));
 const status=u.searchParams.get('status'),q=(u.searchParams.get('q')||'').slice(0,100).toLowerCase(); // capped like every other search q
 const summary=inventorySummary(rows);
 if(status)rows=rows.filter(r=>r.status===status);
 if(q)rows=rows.filter(r=>(r.title+' '+(r.variantTitle||'')+' '+r.sku).toLowerCase().includes(q));
 return NextResponse.json({data:rows,summary,threshold,locations});
}
const Body=z.object({productId:z.string().min(1).max(100),variantId:z.string().max(100).optional().nullable(),
 locationId:z.string().max(100).optional().nullable(),reason:z.string().max(40).optional(),
 note:z.string().max(500).optional(),expectedStock:strictNumber(z.number().int().min(0).optional()),
 lowStockThreshold:strictNumber(z.number().int().min(0).max(100000).optional().nullable()),
 setTo:strictNumber(z.number().int().optional()),delta:strictNumber(z.number().int().optional())});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const raw=await readJsonCapped(req,1048576);
 const adj=parseAdjustment(raw);if(adj.error)return NextResponse.json({error:adj.error},{status:400});
 const p=Body.safeParse(raw);if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 try{
  const result=await db.$transaction(async(tx:any)=>{
   const product=await tx.product.findFirst({where:{id:p.data.productId,storeId:ctx.store.id},include:{variants:true}});
   if(!product)throw new InvError('NOT_FOUND','Product not found in this store.');
   const variant=p.data.variantId?product.variants.find((v:any)=>v.id===p.data.variantId)
    :(product.variants.length===1?product.variants[0]:null);
   if(p.data.variantId&&!variant)throw new InvError('NOT_FOUND','Variant not found in this store.');
   if(!variant&&product.variants.length>1)throw new InvError('NOT_FOUND','Choose a variant.');
   const r=await adjustStock(tx,{store:ctx.store,product,variant,...adj,
    locationId:p.data.locationId||null,reason:p.data.reason,note:p.data.note,
    expectedStock:p.data.expectedStock,actor:ctx.user.email,refType:'adjust'});
   if(p.data.lowStockThreshold!==undefined){
    if(variant)await tx.variant.update({where:{id:variant.id},data:{lowStockThreshold:p.data.lowStockThreshold}});
    else await tx.product.update({where:{id:product.id},data:{lowStockThreshold:p.data.lowStockThreshold}});
   }
   // next142: product.updated parity — fresh in-tx row (variant adjust
   // resyncs Product.stock total, r.stock is variant-level). Emit only
   // when the product total moved or its threshold was set: a no-op /
   // non-fulfilling-location adjust must not spam subscribers.
   const fresh=await tx.product.findFirst({where:{id:product.id,storeId:ctx.store.id}});
   return{productId:product.id,variantId:variant?.id||null,...r,
    webhookProduct:(fresh&&(fresh.stock!==product.stock||p.data.lowStockThreshold!==undefined))?fresh:null};
  });
  const{webhookProduct,...resultOut}=result;
  await logActivity(ctx.user.email,'inventory.adjust',
   `${slug} product=${result.productId} variant=${result.variantId||'-'} delta=${result.delta} stock=${result.stock} reason=${p.data.reason||'correction'}`,
   {storeId:ctx.store.id,resource:'products',resourceId:result.productId});
  if(result.stock>0)await notifyBackInStockSafe(result.productId);
  if(webhookProduct)emitWebhook(ctx.store.id,'product.updated',productWebhookData(webhookProduct)).catch(()=>{});
  return NextResponse.json({ok:true,...resultOut});
 }catch(e:any){
  if(e instanceof InvError)return NextResponse.json({error:e.message},
   {status:e.code==='NOT_FOUND'?404:e.code==='CONFLICT'?409:e.code==='SUSPENDED'?403:400});
  return NextResponse.json({error:'Could not adjust stock.'},{status:500});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
