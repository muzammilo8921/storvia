import {prisma} from './prisma';
import {logActivity} from './auth';
import {sendMail} from './mailer';
import {escapeHtml,money} from './utils';
import {ensureDefaultPlans,normalizePlanName,getActivePlans} from './plans';
import {PLAN_CATALOGUE,isPlanId} from './plan-catalogue';
import {planRecordFromStore} from './plan-state';
import {nextPeriod,auditBilling} from './billing-server';

// Owner manual plan assignment = owner override only (comp / extend).
// Normal path is seller billing. Everything included on every plan;
// no product cap. Assigning a paid plan also stamps plan state (+30 days).

export type AssignResult={
 ok:true;storeId:string;storeName:string;slug:string;ownerEmail:string;
 previousPlan:string;plan:string;price:number;productLimit:number;
 productCount:number;overLimit:boolean;changed:boolean;notified:boolean;
};
export type AssignError={ok:false;status:number;error:string};

export async function listAssignablePlans(){
 // Single source: only catalogue plans can be assigned, at catalogue price.
 return getActivePlans();
}

async function resolvePlan(name:string){
 const planName=normalizePlanName(name);
 if(!planName)return{error:'Choose a plan.'}as const;
 if(!isPlanId(planName))
  return{error:`Plan "${planName}" is not in the plan catalogue and cannot be assigned.`}as const;
 const c=PLAN_CATALOGUE[planName];
 return{plan:{name:c.id,price:c.amountMinor/100,productLimit:0,features:c.features,periodDays:c.periodDays}}as const;
}

export async function assignPlanToStore(opts:{
 storeId?:string;slug?:string;plan:string;actor:string;notify?:boolean;
}):Promise<AssignResult|AssignError>{
 const store=opts.storeId
  ?await prisma.store.findUnique({where:{id:opts.storeId},include:{owner:{select:{email:true,name:true,emailVerifiedAt:true}},_count:{select:{products:true}}}})
  :opts.slug
   ?await prisma.store.findUnique({where:{slug:opts.slug.trim().toLowerCase()},include:{owner:{select:{email:true,name:true,emailVerifiedAt:true}},_count:{select:{products:true}}}})
   :null;
 if(!store)return{ok:false,status:404,error:'Store not found.'};
 const r=await resolvePlan(opts.plan);
 if('error'in r&&r.error)return{ok:false,status:400,error:r.error};
 const plan=r.plan;
 let previousPlan=(store as any).plan||'trial';
 const changed=true; // assigning always extends 30 days, even same plan
 if(changed){
  // CAS on the exact plan state the period was computed from, with
  // recompute on a pin miss: a seller payment (or a second assign)
  // landing between read and write used to be overwritten by the
  // stale period end — the paying seller silently lost paid days.
  let periodEndsAt:Date|null=null;
  for(let attempt=0;attempt<3&&!periodEndsAt;attempt++){
   const fresh:any=attempt===0?store
    :await prisma.store.findUnique({where:{id:store.id}});
   if(!fresh)return{ok:false,status:404,error:'Store not found.'};
   previousPlan=fresh.plan||'trial';
   const rec=planRecordFromStore(fresh);
   const next=nextPeriod(rec,plan.periodDays);
   try{
    const w=await (prisma.store as any).updateMany({
     where:{id:store.id,plan:fresh.plan,planStatus:fresh.planStatus,
      currentPeriodEndsAt:fresh.currentPeriodEndsAt??null},
     data:{plan:plan.name,planId:plan.name,planStatus:'active',currentPeriodEndsAt:next.periodEndsAt,paymentPending:false,paymentPendingSince:null,pausedAt:null}});
    if(w.count)periodEndsAt=next.periodEndsAt;
   }catch{
    // Pre-migration DB (plan columns absent): legacy plan-only write.
    await prisma.store.update({where:{id:store.id},data:{plan:plan.name}as any});
    periodEndsAt=next.periodEndsAt;
   }
  }
  if(!periodEndsAt)
   return{ok:false,status:409,error:'Store plan changed just now. Try assigning again.'};
  await auditBilling('owner',null,store.id,'plan.assigned',{plan:plan.name,previousPlan,periodEndsAt:periodEndsAt.toISOString()});
  await logActivity(opts.actor,'store.plan.assign',
   `${store.slug} (${store.owner.email}): ${previousPlan} -> ${plan.name} (${money(plan.price)}/mo, owner override)`);
 }
 let notified=false;
 if(changed&&opts.notify!==false&&(store.owner as any).emailVerifiedAt){ // next116 verified inbox only
  try{
   const mail=await sendMail(store.owner.email,`Your Storvia store "${store.name}" is now on the ${plan.name} plan`,
    `<div style="font-family:sans-serif"><h2>Plan updated</h2><p>Hi ${escapeHtml(store.owner.name||'')},</p>`+
    `<p>Your store <b>${escapeHtml(store.name)}</b> (/s/${escapeHtml(store.slug)}) was moved from the `+
    `<b>${escapeHtml(previousPlan)}</b> plan to the <b>${escapeHtml(plan.name)}</b> plan `+
    `(${money(plan.price)}/month, everything included) by the Storvia team.</p></div>`,
    `Your store ${store.name} (/s/${store.slug}) was moved from ${previousPlan} to the ${plan.name} plan (${money(plan.price)}/month, everything included).`);
   notified=!!(mail as any)?.sent;
  }catch{/* mail is best-effort; assignment already saved */}
 }
 const productCount=store._count.products;
 return{ok:true,storeId:store.id,storeName:store.name,slug:store.slug,ownerEmail:store.owner.email,
  previousPlan,plan:plan.name,price:plan.price,productLimit:0,
  productCount,overLimit:false,changed,notified};
}

// Assign one plan to many stores; per-store results, one failure never blocks the rest.
export async function assignPlanToStores(storeIds:string[],plan:string,actor:string,notify=true){
 const results:(AssignResult|AssignError&{storeId:string})[]=[];
 for(const storeId of[...new Set(storeIds)].slice(0,200)){
  const r=await assignPlanToStore({storeId,plan,actor,notify});
  results.push(r.ok?r:{...r,storeId});
 }
 return{results,assigned:results.filter(r=>r.ok&&r.changed).length,
  unchanged:results.filter(r=>r.ok&&!r.changed).length,failed:results.filter(r=>!r.ok).length};
}

