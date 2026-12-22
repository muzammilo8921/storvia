import {prisma} from './prisma';
import {logActivity} from './auth';
import {sendMail} from './mailer';
import {escapeHtml,money} from './utils';
import {ensureDefaultPlans,normalizePlanName} from './plans';

// Owner manual plan assignment (complete100 #009).
// Store.plan stores the plan NAME (schema: Store.plan String @default("free"),
// Plan.name @unique). 'free' is always assignable even before a Plan row exists.

export const OWNER_EMAIL='muzammilhussain7143@gmail.com';
export const FREE_PLAN={name:'free',price:0,productLimit:50,features:'Starter store',active:true};

export type AssignResult={
 ok:true;storeId:string;storeName:string;slug:string;ownerEmail:string;
 previousPlan:string;plan:string;price:number;productLimit:number;
 productCount:number;overLimit:boolean;changed:boolean;notified:boolean;
};
export type AssignError={ok:false;status:number;error:string};

export async function listAssignablePlans(){
 await ensureDefaultPlans();
 const plans=await prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}});
 return plans.some(p=>p.name==='free')?plans:[{id:'free',...FREE_PLAN,createdAt:new Date()},...plans];
}

async function resolvePlan(name:string){
 await ensureDefaultPlans();
 const planName=normalizePlanName(name);
 if(!planName)return{error:'Choose a plan.'}as const;
 if(planName==='free'){
  const row=await prisma.plan.findUnique({where:{name:'free'}});
  return{plan:row&&row.active?row:{...FREE_PLAN}}as const;
 }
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
 const previousPlan=(store as any).plan||'free';
 const changed=previousPlan!==plan.name;
 if(changed){
  await prisma.store.update({where:{id:store.id},data:{plan:plan.name}as any});
  await logActivity(opts.actor,'store.plan.assign',
   `${store.slug} (${store.owner.email}): ${previousPlan} -> ${plan.name} (${money(plan.price)}/mo, limit ${plan.productLimit})`);
 }
 let notified=false;
 if(changed&&opts.notify!==false){
  try{
   await sendMail(store.owner.email,`Your Storvia store "${store.name}" is now on the ${plan.name} plan`,
    `<div style="font-family:sans-serif"><h2>Plan updated</h2><p>Hi ${escapeHtml(store.owner.name||'')},</p>`+
    `<p>Your store <b>${escapeHtml(store.name)}</b> (/s/${escapeHtml(store.slug)}) was moved from the `+
    `<b>${escapeHtml(previousPlan)}</b> plan to the <b>${escapeHtml(plan.name)}</b> plan `+
    `(${money(plan.price)}/month, ${plan.productLimit?`up to ${plan.productLimit} products`:'unlimited products'}) by the Storvia team.</p></div>`,
    `Your store ${store.name} (/s/${store.slug}) was moved from ${previousPlan} to the ${plan.name} plan (${money(plan.price)}/month, ${plan.productLimit?`up to ${plan.productLimit} products`:'unlimited products'}).`);
   notified=true;
  }catch{/* mail is best-effort; assignment already saved */}
 }
 const productCount=store._count.products;
 return{ok:true,storeId:store.id,storeName:store.name,slug:store.slug,ownerEmail:store.owner.email,
  previousPlan,plan:plan.name,price:plan.price,productLimit:plan.productLimit,
  productCount,overLimit:plan.productLimit>0&&productCount>plan.productLimit,changed,notified};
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

// Enforcement hook for product creation (plan limits were previously never checked).
export async function getStorePlanLimits(storeId:string){
 const store=await prisma.store.findUnique({where:{id:storeId},select:{plan:true,_count:{select:{products:true}}}}as any);
 if(!store)return null;
 const name=((store as any).plan||'free')as string;
 const row=name==='free'?null:await prisma.plan.findUnique({where:{name}});
 const productLimit=row?row.productLimit:FREE_PLAN.productLimit;
 const productCount=(store as any)._count.products as number;
 return{plan:name,productLimit,productCount,canAddProduct:productLimit===0||productCount<productLimit};
}
export async function assertCanAddProduct(storeId:string){
 const l=await getStorePlanLimits(storeId);
 if(!l)return{ok:false as const,error:'Store not found.'};
 if(!l.canAddProduct)return{ok:false as const,
  error:`Product limit reached (${l.productCount}/${l.productLimit} on the ${l.plan} plan). Ask the platform owner to upgrade your plan.`};
 return{ok:true as const,...l};
}
