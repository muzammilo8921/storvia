import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireOwner} from '@/lib/auth';
import {assignPlanToStore,assignPlanToStores,listAssignablePlans} from '@/lib/plan-assign';
import {jsonRoute} from '@/lib/api-error';

// Owner manual plan assign. POST {storeId|slug,plan,notify?} or {storeIds:[],plan}.
// GET returns assignable plans + every store with its current plan (for the panel UI).
async function owner(){return requireOwner()}
async function GETHandler(){
 if(!await owner())return NextResponse.json({error:'Owner only.'},{status:403});
 const[plans,stores]=await Promise.all([listAssignablePlans(),
  prisma.store.findMany({orderBy:{createdAt:'desc'},
   select:{id:true,name:true,slug:true,plan:true,status:true,owner:{select:{email:true}},_count:{select:{products:true,orders:true}}}}as any)]);
 return NextResponse.json({plans:plans.map(p=>({name:p.name,price:p.price,productLimit:0,features:p.features})),
  stores:(stores as any[]).map(s=>({id:s.id,name:s.name,slug:s.slug,plan:s.plan||'trial',status:s.status,
   ownerEmail:s.owner.email,products:s._count.products,orders:s._count.orders}))});
}
const S=z.object({plan:z.string().trim().min(1).max(60),
 storeId:z.string().max(100).optional().default(''),slug:z.string().max(120).optional().default(''),
 storeIds:z.array(z.string().max(100)).max(200).optional().default([]),
 notify:z.boolean().optional().default(true)});
async function POSTHandler(req:Request){
 const o=await owner();
 if(!o)return NextResponse.json({error:'Owner only.'},{status:403});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(o);
 if(stale&&!stale.ok)return NextResponse.json({error:stale.error},{status:stale.status});
 const p=S.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid input: a plan and a store are required.'},{status:400});
 const d=p.data;
 try{
  if(d.storeIds.length){
   const r=await assignPlanToStores(d.storeIds,d.plan,o.email,d.notify);
   return NextResponse.json({ok:r.failed===0,...r},{status:r.failed&&!r.assigned&&!r.unchanged?400:200});
  }
  if(!d.storeId&&!d.slug)return NextResponse.json({error:'Pick a store first.'},{status:400});
  const r=await assignPlanToStore({storeId:d.storeId||undefined,slug:d.slug||undefined,plan:d.plan,actor:o.email,notify:d.notify});
  if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
  return NextResponse.json(r);
 }catch{return NextResponse.json({error:'Could not assign plan.'},{status:500})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
