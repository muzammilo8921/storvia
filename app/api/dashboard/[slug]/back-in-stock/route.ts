import {NextResponse} from 'next/server';import {z} from 'zod';
import {assertStoreWritable} from '@/lib/tenant';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {listStockAlerts,notifyBackInStock} from '@/lib/back-in-stock';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// GET  /api/dashboard/:slug/back-in-stock — all notify-me requests + counts.
// POST {productId} — manually email pending requesters (product must be in stock).
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug); // requester emails: owner/admin only
 if(!ctx||!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 return NextResponse.json(await listStockAlerts(ctx.store.id));
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx||!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=z.object({productId:z.string().min(1).max(100)}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 const product=await prisma.product.findFirst({where:{id:p.data.productId,storeId:ctx.store.id},
  select:{id:true,stock:true,variants:{select:{stock:true,trackStock:true,backorder:true,active:true}}}});
 if(!product)return NextResponse.json({error:'Product not found in this store.'},{status:404});
 const buyable=product.variants.length?product.variants.some((v:any)=>v.active!==false&&(v.trackStock===false||v.stock>0||String(v.backorder||'').startsWith('allow'))):product.stock>0;
 if(!buyable)return NextResponse.json({error:'Product is still out of stock.'},{status:409});
 const sent=await notifyBackInStock(product.id);
 await logActivity(ctx.user.email,'back-in-stock.send',`${slug} product=${product.id} sent=${sent}`,ctx.store.id);
 return NextResponse.json({ok:true,sent});
}

async function DELETEHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx||!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=z.object({id:z.string().min(1).max(100)}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 const r=await (prisma as any).stockAlert.deleteMany({where:{id:p.data.id,storeId:ctx.store.id}});
 await logActivity(ctx.user.email,'back-in-stock.delete',`${slug} id=${p.data.id}`,ctx.store.id);
 return NextResponse.json({ok:true,removed:r.count});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
