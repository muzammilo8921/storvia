import {prisma} from '@/lib/prisma';import {OwnerAction,OwnerForm} from '@/components/owner';import {money} from '@/lib/utils';import {ensureDefaultPlans,planFeatures} from '@/lib/plans';import {PlanAssignPanel} from '@/components/plan-assign';import {OwnerPlanMix} from '@/components/owner-plan-mix';
export const dynamic='force-dynamic';
const FIELDS=[
 {name:'name',label:'Plan name (slug)',placeholder:'growth'},
 {name:'price',label:'Price / month (Rs)',type:'number'},
 {name:'features',label:'One line',placeholder:'Everything included. For growing stores.'},
];
export default async function Page(){
 await ensureDefaultPlans();
 const [plans,counts]=await Promise.all([prisma.plan.findMany({orderBy:{price:'asc'}}),
  prisma.store.groupBy({by:['plan'] as any,_count:true} as any).catch(()=>[] as any[])]);
 const countFor=(name:string)=>(counts as any[]).find(c=>c.plan===name)?._count||0;
 // Deactivating a plan only hides it from the homepage; stores already on it
 // still pay, so MRR counts every plan (matching "Stores on paid plans" below).
 const mrr=plans.reduce((sum,p)=>sum+p.price*countFor(p.name),0);
 // Stores whose plan name matches no Plan row are invisible in the cards/MRR.
 const orphans=(counts as any[]).filter(c=>!plans.some(p=>p.name===c.plan));
 const orphanStores=orphans.reduce((s,c)=>s+(c._count||0),0);
 return <div><h1>Plans &amp; pricing</h1>
 <p className="muted">Everything included on every plan. Free 1 month, then paid. Homepage shows Growth Rs 1,499 / Pro Rs 3,499.
 Deleting a plan moves its stores to <b>trial</b>; renaming a plan updates its stores.</p>
 {orphanStores>0&&<div className="error" role="alert">{orphanStores} store{orphanStores===1?' is':'s are'} on plan name{orphans.length===1?'':'s'} with no matching plan ({orphans.map(c=>`${c.plan||'(blank)'} × ${c._count}`).join(', ')}) — not counted in MRR below. Reassign {orphanStores===1?'it':'them'} in “Manually assign a plan”, or recreate the plan.</div>}
 <div className="grid grid3" style={{marginTop:18}}>
  <div className="card"><p className="muted">Active plans</p><div className="price">{plans.filter(p=>p.active).length}</div></div>
  <div className="card"><p className="muted">Stores on paid plans</p><div className="price">{plans.filter(p=>p.price>0).reduce((s,p)=>s+countFor(p.name),0)}</div></div>
  <div className="card"><p className="muted">Expected MRR (manual billing)</p><div className="price">{money(mrr)}<span className="muted" style={{fontSize:15}}>/mo</span></div></div>
 </div>
 <OwnerPlanMix plans={plans.map(p=>({name:p.name,price:p.price,stores:countFor(p.name),active:p.active}))} formatMoney={money} orphanStores={orphanStores}/>
 <div className="grid grid3" style={{marginTop:18}}>
  {plans.map(p=><div className="card" key={p.id}>
   <span className="pill">{p.active?'active':'inactive'}</span>
   <h2 style={{margin:'10px 0 2px',textTransform:'capitalize'}}>{p.name}</h2>
   <div className="price">{p.price===0?'Free':money(p.price)}<span className="muted" style={{fontSize:15}}>{p.price===0?'':'/mo'}</span></div>
   <p className="muted">Everything included · {countFor(p.name)} store{countFor(p.name)===1?'':'s'} · {money(p.price*countFor(p.name))}/mo{!p.active&&countFor(p.name)>0?' (inactive — still billed)':''}</p>
   {planFeatures(p.features).length
    ?<ul style={{lineHeight:1.9,paddingLeft:18}}>{planFeatures(p.features).map((f,i)=><li key={`${i}-${f}`}>{f}</li>)}</ul>
    :<p className="muted">Everything included.</p>}
   <div className="row">
    {<OwnerAction action="plan.toggle" id={p.id} label={p.active?'Deactivate':'Activate'}/>}
    {<OwnerAction action="plan.delete" id={p.id} label="Delete" danger confirmText={`Delete plan ${p.name}? Its ${countFor(p.name)} store(s) move to trial.`}/>}
   </div>
   <OwnerForm action="plan.update" button="Save changes" extra={{id:p.id}}
     initial={{name:p.name,price:String(p.price),features:p.features}} fields={FIELDS}/>
  </div>)}
 </div>
 <PlanAssignPanel/>
 <h2 style={{marginTop:28}}>New plan</h2>
 <OwnerForm action="plan.create" button="Create plan" fields={FIELDS}/>
 </div>
}
