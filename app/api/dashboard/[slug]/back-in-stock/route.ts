import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {listStockAlerts,notifyBackInStock} from '@/lib/back-in-stock';
export const dynamic='force-dynamic';
// GET  /api/dashboard/:slug/back-in-stock — all notify-me requests + counts.
// POST {productId} — manually email pending requesters (product must be in stock).
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 return NextResponse.json(await listStockAlerts(ctx.store.id));
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const p=z.object({productId:z.string().min(1).max(100)}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 const product=await prisma.product.findFirst({where:{id:p.data.productId,storeId:ctx.store.id},select:{id:true,stock:true}});
 if(!product)return NextResponse.json({error:'Product not found in this store.'},{status:404});
 if(product.stock<=0)return NextResponse.json({error:'Product is still out of stock.'},{status:409});
 const sent=await notifyBackInStock(product.id);
 return NextResponse.json({ok:true,sent});
}
