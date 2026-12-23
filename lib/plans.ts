import {prisma} from '@/lib/prisma';

/** Paid plans only. Everything included on every plan; free 1 month, then
 *  paid (lib/plan-state.ts). Server prices: lib/billing.ts PLAN_PRICES.
 *  productLimit kept in DB for old rows, always 0 = unlimited, never gated. */
export const DEFAULT_PLANS=[
 {name:'growth',price:1499,productLimit:0,features:'Everything included. For growing stores.'},
 {name:'pro',price:3499,productLimit:0,features:'Everything included. More scale. Priority support.'},
];
export const normalizePlanName=(s:string)=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
export const planFeatures=(s:string)=>String(s||'').split(/[\n,]/).map(x=>x.trim()).filter(Boolean);

/** Seed defaults once, only when no plans exist (never overwrites owner edits). */
export async function ensureDefaultPlans(){
 try{
  if(await prisma.plan.count()===0)
   await prisma.plan.createMany({data:DEFAULT_PLANS});
 }catch{/* DB not migrated yet: callers fall back to DEFAULT_PLANS */}
}
export async function getActivePlans(){
 await ensureDefaultPlans();
 const plans=await prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}}).catch(()=>[] as any[]);
 const paid=plans.filter((p:any)=>Number(p.price)>0);
 return paid.length?paid:DEFAULT_PLANS.map((p,i)=>({id:`default-${i}`,active:true,...p}));
}
export async function getPlanForStore(store:{plan?:string|null}){
 await ensureDefaultPlans();
 if(!store.plan||store.plan==='free'||store.plan==='trial')return null;
 return prisma.plan.findUnique({where:{name:store.plan}}).catch(()=>null);
}
