import {OwnerAction,OwnerForm} from '@/components/owner';
import {money} from '@/lib/utils';
import {planFeatures} from '@/lib/plans';
import {isPlanId} from '@/lib/plan-catalogue';
import {PlanAssignPanel} from '@/components/plan-assign';
import {OwnerPlanMix} from '@/components/owner-plan-mix';

/** Owner Plans page body — presentational only. The server page loads
 *  plan rows + store counts and passes them in, so this exact UI can
 *  be rendered (and screenshot-verified) with sample data.
 *  Catalogue plans (Growth/Pro) get no edit/delete/deactivate/create
 *  doors: price/features are fixed in lib/plan-catalogue.ts, DB rows
 *  are reconciled back to it, and a non-catalogue plan cannot be sold
 *  or assigned — those forms only looked like they worked. Legacy
 *  non-catalogue rows keep their doors so they can be cleaned up. */
export type OwnerPlanRow={id:string;name:string;price:number;features:string;active:boolean;stores:number};
const FIELDS=[
 {name:'name',label:'Plan name',placeholder:'growth'},
 {name:'price',label:'Price / month (Rs)',type:'number'},
 {name:'features',label:'One line',placeholder:'Everything included. For growing stores.'},
];

export function OwnerPlansView({plans:plansRaw,orphans:orphansRaw}:{plans:OwnerPlanRow[];
 orphans:{plan:string;stores:number}[]}){
 /* A null plan row crashed Plans ERROR 500; price Infinity made
    MRR Infinity, active "false" read Legacy-active, stores -2/1.6
    printed raw, a duplicate id rendered two Growth cards, and
    " Growth " missed the catalogue (next50 probe). Normalise:
    text ids/names, first per id+name, finite price, whole stores. */
 const txt=(v:any,fb='')=>typeof v==='string'?v
  :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
 const count=(v:any)=>typeof v!=='boolean'&&v!=null&&v!==''&&Number.isFinite(Number(v))
  ?Math.max(0,Math.round(Number(v))):0;
 const seenId=new Set<string>();const seenName=new Set<string>();
 const plans=(Array.isArray(plansRaw)?plansRaw:[])
  .filter((p:any)=>p&&typeof p==='object'&&txt(p.name).trim()
   &&!seenName.has(txt(p.name).trim().toLowerCase())
   &&!!seenName.add(txt(p.name).trim().toLowerCase()))
  .map((p:any)=>{let id=txt(p.id).trim()||txt(p.name).trim().toLowerCase();
   if(seenId.has(id))id=id+'-'+seenId.size;seenId.add(id);
   return{id,name:txt(p.name).trim().toLowerCase(),
    price:typeof p.price!=='boolean'&&p.price!=null&&p.price!==''&&Number.isFinite(Number(p.price))&&Number(p.price)>=0?Number(p.price):null, /* Infinity read Free if clamped to 0 */
    features:txt(p.features),
    /* Catalogue plan with active:"false" read "On sale" on its card
       but "inactive — still billed" in Plan mix (next55 probe). */
    active:isPlanId(txt(p.name).trim().toLowerCase())||p.active===true||p.active===1||(typeof p.active==='string'&&['true','1'].includes(p.active.trim().toLowerCase())),
    stores:count(p.stores)};});
 /* Duplicate orphan rows double-counted unmatched stores, and a
    "Growth" orphan double-counted stores already in the Growth
    card (next55 probe) — first per plan name, catalogue/known
    plan names are not orphans. */
 const seenOrphan=new Set<string>();
 const orphans=(Array.isArray(orphansRaw)?orphansRaw:[])
  .filter((c:any)=>c&&typeof c==='object')
  .map((c:any)=>({plan:txt(c.plan).trim(),stores:count(c.stores)}))
  .filter(c=>c.stores>0&&!isPlanId(c.plan.toLowerCase())
   &&!plans.some(p=>p.name===c.plan.toLowerCase())
   &&!seenOrphan.has(c.plan.toLowerCase())
   &&!!seenOrphan.add(c.plan.toLowerCase()));
 const orphanStores=orphans.reduce((s,c)=>s+c.stores,0);
 const mrr=plans.reduce((sum,p)=>sum+(p.price??0)*p.stores,0);
 return <div><h1>Plans &amp; pricing</h1>
 <p className="muted">Growth Rs 1,499 and Pro Rs 3,499 have identical features today — only the price differs. Free 1 month, then paid.
 Plan payment is card (Stripe) only; no Pakistan bank or wallet method is connected for buying a plan yet.</p>
 {orphanStores>0&&<div className="error" role="alert">{orphanStores} store{orphanStores===1?' is':'s are'} on plan name{orphans.length===1?'':'s'} with no matching plan ({orphans.map(c=>`${c.plan||'(blank)'} × ${c.stores}`).join(', ')}) — not counted in MRR below. Reassign {orphanStores===1?'it':'them'} in “Manually assign a plan” below.</div>}
 <div className="grid grid3" style={{marginTop:18}}>
  <div className="card"><p className="muted">Plans on sale</p><div className="price">{plans.filter(p=>isPlanId(p.name)).length}</div></div>
  <div className="card"><p className="muted">Stores on paid plans</p><div className="price">{plans.filter(p=>(p.price??0)>0).reduce((s,p)=>s+p.stores,0)}</div></div>
  <div className="card"><p className="muted">Expected MRR if all renew</p><div className="price">{money(mrr)}<span className="muted" style={{fontSize:15}}>/mo</span></div></div>
 </div>
 <OwnerPlanMix plans={plans.map(p=>({name:p.name,price:p.price,stores:p.stores,active:p.active}))} formatMoney={money} orphanStores={orphanStores}/>
 <div className="grid grid3" style={{marginTop:18}}>
  {plans.map(p=><div className="card" key={p.id}>
   <span className="pill">{isPlanId(p.name)?'On sale':p.active?'Legacy — active':'Legacy — inactive'}</span>
   <h2 style={{margin:'10px 0 2px',textTransform:'capitalize'}}>{p.name}</h2>
   <div className="price">{p.price==null?'—':p.price===0?'Free':money(p.price)}<span className="muted" style={{fontSize:15}}>{!p.price?'':'/mo'}</span></div>
   <p className="muted">Everything included · {p.stores} store{p.stores===1?'':'s'} · {p.price==null?'—':money(p.price*p.stores)+'/mo'}{!isPlanId(p.name)&&!p.active&&p.stores>0&&(p.price??0)>0?' (inactive — still billed)':''}</p>
   {isPlanId(p.name)
    ?<p className="muted">Price and features are fixed in the plan catalogue — editing them here would not change what sellers see or pay, so there is no edit form.</p>
    :<>
     {planFeatures(p.features).length
      ?<ul style={{lineHeight:1.9,paddingLeft:18}}>{planFeatures(p.features).map((f,i)=><li key={`${i}-${f}`}>{f}</li>)}</ul>
      :<p className="muted">Everything included.</p>}
     <div className="row">
      <OwnerAction action="plan.toggle" id={p.id} label={`${p.active?'Deactivate':'Activate'} ${p.name}`}/>
      <OwnerAction action="plan.delete" id={p.id} label={`Delete ${p.name}`} danger needsPassword confirmText={`Delete plan ${p.name}? Its ${p.stores} store(s) move to trial.`}/>
     </div>
     <OwnerForm needsPassword action="plan.update" button={`Save ${p.name} changes`} extra={{id:p.id}}
       initial={{name:p.name,price:p.price==null?'':String(p.price),features:p.features}} fields={FIELDS}/>
    </>}
  </div>)}
 </div>
 <PlanAssignPanel/>
 <p className="muted" style={{marginTop:28}}>No “new plan” form: a plan created here could not be sold or assigned — only Growth and Pro are on sale today.</p>
 </div>;
}
