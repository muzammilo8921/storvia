import {prisma} from '@/lib/prisma';

/** Owner-managed subscription plans (Plan model). Store.plan stores Plan.name.
 * productLimit: 0 = unlimited. Names are slugs so store.plan stays stable. */
export const DEFAULT_PLANS=[
 {name:'free',price:0,productLimit:50,features:'1 store, 50 products, COD checkout, Basic theme'},
 {name:'growth',price:1499,productLimit:0,features:'Unlimited products, Discounts + gift cards, Newsletter campaigns, Staff accounts'},
 {name:'pro',price:3499,productLimit:0,features:'Everything in Growth, Advanced analytics, Priority support, Custom domain (live)'},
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
 return plans.length?plans:DEFAULT_PLANS.map((p,i)=>({id:`default-${i}`,active:true,...p}));
}
export async function getPlanForStore(store:{plan?:string|null}){
 await ensureDefaultPlans();
 return prisma.plan.findUnique({where:{name:store.plan||'free'}}).catch(()=>null);
}
/** True if the store may add another product under its plan (0 limit = unlimited). */
export async function withinProductLimit(store:{id:string;plan?:string|null}){
 const plan=await getPlanForStore(store);
 if(!plan||!plan.productLimit)return true;
 return (await prisma.product.count({where:{storeId:store.id}}))<plan.productLimit;
}
