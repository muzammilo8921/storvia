import {NextResponse} from 'next/server';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next118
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
  return NextResponse.json({ok:true,data:data.map((m:any)=>({...m,actor:maskedActorIdentity(m.actor)})),total,limit,offset});
 // dec31-next130: a failed read must not read as "no stock movements"
 // (200 empty, total 0) — this is the audit trail a seller checks for
 // theft/loss. Honest 500, same as the locations sibling; ok:true
 // above is what the inventory client's call() requires (without it
 // even a successful history was rejected as unconfirmed).
 }catch(e:any){logEvent('error','inventory.history_list_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:'Could not load stock history.'},{status:500});}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
