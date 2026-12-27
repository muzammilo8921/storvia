import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const db=prisma as any;
// GET ?variantId=&productId=&locationId=&reason=&limit=&offset= — stock history.
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);const where:any={storeId:ctx.store.id};
 for(const k of['variantId','productId','locationId','reason'] as const){
  const v=u.searchParams.get(k);if(v)where[k]=v.slice(0,100);}
 const limit=Math.min(200,Math.max(1,parseInt(u.searchParams.get('limit')||'50',10)||50));
 const offset=Math.min(100_000,Math.max(0,parseInt(u.searchParams.get('offset')||'0',10)||0)); // unbounded OFFSET = DB scan lever
 try{
  const[data,total]=await Promise.all([
   db.inventoryMovement.findMany({where,orderBy:{createdAt:'desc'},take:limit,skip:offset}),
   db.inventoryMovement.count({where})]);
  return NextResponse.json({data,total,limit,offset});
 }catch{return NextResponse.json({data:[],total:0,limit,offset});}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
