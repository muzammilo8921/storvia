import {NextResponse} from 'next/server';import {z} from 'zod';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const db=prisma as any;
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const status=new URL(req.url).searchParams.get('status');
 try{
  const data=await db.transfer.findMany({where:{storeId:ctx.store.id,...(status?{status}:{})},
   include:{items:true},orderBy:{createdAt:'desc'},take:200});
  return NextResponse.json({ok:true,data});
 // dec31-next130: a failed read must not read as "no transfers" (200
 // empty) — an in-transit transfer could be recreated and stock moved
 // twice. Honest 500, same as the locations sibling; ok:true above is
 // what the inventory client's call() requires to accept a success.
 }catch(e:any){logEvent('error','inventory.transfers_list_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:'Could not load transfers.'},{status:500});}
}
const Body=z.object({originLocationId:z.string().min(1).max(100),
 destinationLocationId:z.string().min(1).max(100),note:z.string().max(1000).optional(),
 expectedAt:z.string().max(40).optional().nullable(),
 items:z.array(z.object({variantId:z.string().min(1).max(100),
  qty:strictNumber(z.number().int().min(1).max(1_000_000))})).min(1).max(100)});
// POST creates a draft transfer (stock moves on ship, see transfers/[id]).
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Choose origin, destination and at least one item.'},{status:400});
 if(p.data.originLocationId===p.data.destinationLocationId)
  return NextResponse.json({error:'Origin and destination must differ.'},{status:400});
 try{
  const transfer=await db.$transaction(async(tx:any)=>{
   for(const id of[p.data.originLocationId,p.data.destinationLocationId]){
    const loc=await tx.location.findFirst({where:{id,storeId:ctx.store.id,active:true}});
    if(!loc)throw Object.assign(new Error('Location not found in this store.'),{status:404});}
   const merged=new Map<string,number>();
   for(const it of p.data.items)merged.set(it.variantId,(merged.get(it.variantId)||0)+it.qty);
   const items:any[]=[];
   for(const[variantId,qty]of merged){
    const v=await tx.variant.findFirst({where:{id:variantId,product:{storeId:ctx.store.id}},
     include:{product:{select:{id:true,title:true}}}});
    if(!v)throw Object.assign(new Error('Variant not found in this store.'),{status:404});
    items.push({variantId,productId:v.product.id,qty,
     title:v.product.title+(v.title&&v.title!=='Default'?` — ${v.title}`:'')});
   }
   const expectedAt=p.data.expectedAt?new Date(p.data.expectedAt):null;
   return tx.transfer.create({data:{storeId:ctx.store.id,
    number:'TR-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase(),
    originLocationId:p.data.originLocationId,destinationLocationId:p.data.destinationLocationId,
    note:p.data.note||'',expectedAt:expectedAt&&!isNaN(expectedAt.getTime())?expectedAt:null,
    items:{create:items}},include:{items:true}});
  });
  return NextResponse.json({ok:true,data:transfer});
 }catch(e:any){logEvent('error','inventory.transfer_create_failed',{message:e instanceof Error?e.message:String(e)});return NextResponse.json({error:'Could not create transfer.'},{status:500});}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
