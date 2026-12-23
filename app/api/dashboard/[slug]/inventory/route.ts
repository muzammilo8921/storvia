import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {inventoryRows,inventorySummary,parseAdjustment,LOW_STOCK_THRESHOLD} from '@/lib/inventory';
import {notifyBackInStockSafe} from '@/lib/back-in-stock';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/inventory?status=out|low|in&q=&threshold=
// POST {productId, variantId?, setTo} | {productId, variantId?, delta}  (restock / correction)
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);
 const threshold=Math.min(1000,Math.max(0,parseInt(u.searchParams.get('threshold')||'',10)||LOW_STOCK_THRESHOLD));
 const products=await prisma.product.findMany({where:{storeId:ctx.store.id},include:{variants:true},orderBy:{title:'asc'}});
 let rows=inventoryRows(products,threshold);
 const status=u.searchParams.get('status'),q=(u.searchParams.get('q')||'').toLowerCase();
 const summary=inventorySummary(rows);
 if(status)rows=rows.filter(r=>r.status===status);
 if(q)rows=rows.filter(r=>(r.title+' '+(r.variantTitle||'')+' '+r.sku).toLowerCase().includes(q));
 return NextResponse.json({data:rows,summary,threshold});
}
const Body=z.object({productId:z.string().min(1).max(100),variantId:z.string().max(100).optional().nullable(),
 setTo:z.coerce.number().int().optional(),delta:z.coerce.number().int().optional()});
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403}); // stock edits are owner/admin; staff read only
 const raw=await req.json().catch(()=>null);
 const adj=parseAdjustment(raw);if(adj.error)return NextResponse.json({error:adj.error},{status:400});
 const p=Body.safeParse(raw);if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 const {productId,variantId}=p.data;
 try{
  const result=await prisma.$transaction(async(tx:any)=>{
   const product=await tx.product.findFirst({where:{id:productId,storeId:ctx.store.id},include:{variants:true}});
   if(!product)throw new Error('NOT_FOUND');
   const variant=variantId?product.variants.find((v:any)=>v.id===variantId):null;
   if(variantId&&!variant)throw new Error('NOT_FOUND');
   // Atomic conditional update: a negative delta can never drive stock below 0,
   // even against a concurrent checkout decrement.
   const apply=async(model:any,id:string,current:number)=>{
     if(adj.setTo!==undefined){await model.update({where:{id},data:{stock:adj.setTo}});return adj.setTo;}
     const r=await model.updateMany({where:{id,stock:{gte:Math.max(0,-(adj.delta as number))}},
       data:{stock:{increment:adj.delta}}});
     if(r.count===0)throw new Error('NEGATIVE');
     return current+(adj.delta as number);
   };
   let newStock:number;
   if(variant){
     newStock=await apply(tx.variant,variant.id,variant.stock);
     // Re-sync denormalised Product.stock = sum of variant stocks.
     const vars=await tx.variant.findMany({where:{productId:product.id},select:{stock:true}});
     await tx.product.update({where:{id:product.id},
       data:{stock:vars.reduce((s:number,v:any)=>s+Math.max(0,v.stock),0)}});
   }else{
     newStock=await apply(tx.product,product.id,product.stock);
     // Keep a lone Default variant in step so checkout-by-variant agrees.
     if(product.variants.length===1)
       await tx.variant.update({where:{id:product.variants[0].id},data:{stock:newStock}});
   }
   return {productId,variantId:variantId||null,stock:newStock};
  });
  if(result.stock>0)await notifyBackInStockSafe(result.productId); // Back in Stock app
  return NextResponse.json({ok:true,...result});
 }catch(e:any){
  if(e.message==='NOT_FOUND')return NextResponse.json({error:'Product/variant not found in this store.'},{status:404});
  if(e.message==='NEGATIVE')return NextResponse.json({error:'Adjustment would make stock negative.'},{status:400});
  return NextResponse.json({error:'Could not adjust stock.'},{status:500});
 }
}
