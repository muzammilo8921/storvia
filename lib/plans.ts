import {prisma} from '@/lib/prisma';
import {PLAN_CATALOGUE,PLAN_IDS,cataloguePlanRows,isPlanId} from './plan-catalogue';

/** Paid plans only. Everything included on every plan; free 1 month, then
 *  paid (lib/plan-state.ts). Prices/names come ONLY from
 *  lib/plan-catalogue.ts — DB Plan rows are a mirror for ids/display and
 *  can never override the catalogue price or add a sellable plan. */
export const DEFAULT_PLANS=cataloguePlanRows();
export const normalizePlanName=(s:string)=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
export const planFeatures=(s:string)=>String(s||'').split(/[\n,]/).map(x=>x.trim()).filter(Boolean);

/** Seed the catalogue mirror rows once; reconcile price/features of the
 *  catalogue rows so a stale or hand-edited DB row cannot drift from the
 *  price that billing actually charges. */
export async function ensureDefaultPlans(){
 try{
  for(const row of DEFAULT_PLANS){
   const existing=await prisma.plan.findUnique({where:{name:row.name}}).catch(()=>null);
   if(!existing)await prisma.plan.create({data:row}).catch(()=>{});
   else if(existing.price!==row.price||existing.features!==row.features||existing.productLimit!==0)
    await prisma.plan.update({where:{name:row.name},
     data:{price:row.price,features:row.features,productLimit:0}}).catch(()=>{});
  }
 }catch{/* DB not migrated yet: callers fall back to the catalogue */}
}
/** Sellable plans = the catalogue, in catalogue order. DB rows only supply
 *  the row id; non-catalogue DB plans are never offered for sale. */
export async function getActivePlans(){
 await ensureDefaultPlans();
 const rows=await prisma.plan.findMany({where:{name:{in:PLAN_IDS as unknown as string[]}}}).catch(()=>[] as any[]);
 const byName=new Map(rows.map((r:any)=>[r.name,r]));
 return PLAN_IDS.map(id=>{
  const p=PLAN_CATALOGUE[id];const row=byName.get(id);
  return{id:row?.id||`default-${id}`,name:id,price:p.amountMinor/100,
   amountMinor:p.amountMinor,currency:p.currency,periodDays:p.periodDays,
   productLimit:0,features:p.features,active:true};
 });
}
export async function getPlanForStore(store:{plan?:string|null}){
 if(!store.plan||!isPlanId(store.plan))return null;
 const plans=await getActivePlans();
 return plans.find(p=>p.name===store.plan)||null;
}
