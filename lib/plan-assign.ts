import {prisma} from './prisma';
import {logActivity} from './auth';
import {sendMail} from './mailer';
import {escapeHtml,money} from './utils';
import {ensureDefaultPlans,normalizePlanName} from './plans';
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
 await ensureDefaultPlans();
 const plans=await prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}});
 return plans.filter(p=>p.price>0);
}

async function resolvePlan(name:string){
 await ensureDefaultPlans();
 const planName=normalizePlanName(name);
 if(!planName)return{error:'Choose a plan.'}as const;
 const row=await prisma.plan.findUnique({where:{name:planName}});
 if(!row)return{error:`Plan "${planName}" does not exist. Create it on Owner → Plans first.`}as const;
 if(!row.active)return{error:`Plan "${planName}" is inactive. Activate it on Owner → Plans first.`}as const;
 return{plan:row}as const;
}

export async function assignPlanToStore(opts:{
 storeId?:string;slug?:string;plan:string;actor:string;notify?:boolean;
}):Promise<AssignResult|AssignError>{
 const store=opts.storeId
  ?await prisma.store.findUnique({where:{id:opts.storeId},include:{owner:{select:{email:true,name:true}},_count:{select:{products:true}}}})
  :opts.slug
   ?await prisma.store.findUnique({where:{slug:opts.slug.trim().toLowerCase()},include:{owner:{select:{email:true,name:true}},_count:{select:{products:true}}}})
   :null;
 if(!store)return{ok:false,status:404,error:'Store not found.'};
 const r=await resolvePlan(opts.plan);
 if('error'in r&&r.error)return{ok:false,status:400,error:r.error};
 const plan=r.plan;
 const previousPlan=(store as any).plan||'trial';
 const changed=true; // assigning always extends 30 days, even same plan
 if(changed){
  const rec=planRecordFromStore(store as any);
  const {periodEndsAt}=nextPeriod(rec,30);
  try{await prisma.store.update({where:{id:store.id},data:{plan:plan.name,planId:plan.name,planStatus:'active',currentPeriodEndsAt:periodEndsAt,paymentPending:false,paymentPendingSince:null,pausedAt:null}as any});}
  catch{await prisma.store.update({where:{id:store.id},data:{plan:plan.name}as any});} // pre-migration DB
  await auditBilling('owner',null,store.id,'plan.assigned',{plan:plan.name,previousPlan,periodEndsAt:periodEndsAt.toISOString()});
  await logActivity(opts.actor,'store.plan.assign',
   `${store.slug} (${store.owner.email}): ${previousPlan} -> ${plan.name} (${money(plan.price)}/mo, owner override)`);
 }
 let notified=false;
 if(changed&&opts.notify!==false){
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

