import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {getUser,requireOwner,logActivity} from '@/lib/auth';
import {OWNER_EMAIL,assignPlanToStore,assignPlanToStores,listAssignablePlans} from '@/lib/plan-assign';

// Owner manual plan assign. POST {storeId|slug,plan,notify?} or {storeIds:[],plan}.
// GET returns assignable plans + every store with its current plan (for the panel UI).
async function owner(){
 const o=await requireOwner();if(o)return o;
 // Task rule: this email is always OWNER, even if OWNER_EMAIL env is unset.
 const u=await getUser();
 if(u&&u.email.toLowerCase()===OWNER_EMAIL){
  const updated=await prisma.user.update({where:{id:u.id},data:{role:'OWNER'}as any});
  await logActivity(u.email,'owner.promoted','owner email match (plan-assign)');
  return updated;
 }
 return null;
}
export async function GET(){
 if(!await owner())return NextResponse.json({error:'Owner only.'},{status:403});
 const[plans,stores]=await Promise.all([listAssignablePlans(),
  prisma.store.findMany({orderBy:{createdAt:'desc'},
   select:{id:true,name:true,slug:true,plan:true,status:true,owner:{select:{email:true}},_count:{select:{products:true,orders:true}}}}as any)]);
 return NextResponse.json({plans:plans.map(p=>({name:p.name,price:p.price,productLimit:p.productLimit,features:p.features})),
  stores:(stores as any[]).map(s=>({id:s.id,name:s.name,slug:s.slug,plan:s.plan||'free',status:s.status,
   ownerEmail:s.owner.email,products:s._count.products,orders:s._count.orders}))});
}
const S=z.object({plan:z.string().trim().min(1).max(60),
 storeId:z.string().max(100).optional().default(''),slug:z.string().max(120).optional().default(''),
 storeIds:z.array(z.string().max(100)).max(200).optional().default([]),
 notify:z.boolean().optional().default(true)});
export async function POST(req:Request){
 const o=await owner();
 if(!o)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));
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
