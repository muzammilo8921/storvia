'use client';
import CustomSelect from './custom-select';
import {timedFetch} from '@/lib/timed-fetch';
import {humanError} from '@/lib/human-status';
import {PLAN_CATALOGUE,isPlanId} from '@/lib/plan-catalogue';
import {matchSearch} from '@/lib/text-fold';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';import {toast} from './toast';
const plain=(s:string)=>String(s||'').replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
/* Session/rate-limit (next96 probe): 403 expired-session read
   "needs the store owner/admin" to the owner, with a Try-again
   loop; 429 read "later ... in a moment". Name each. */
const assignErr=(status:number,server:any,action:string,dataSafe:string)=>
 status===403?`Session expired — ${dataSafe} Sign in again, then retry.`
 :status===429?`Too many tries — ${dataSafe} Wait a few minutes, then retry.`
 :humanError({status,server:typeof server==='string'?server:undefined,action,dataSafe});

// Drop-in replacement for components/owner PlanSelect (same props) with
// busy state, real error surfacing, confirmation and success feedback.
export function PlanAssignSelect({storeId,plan,plans,storeName}:{storeId:string;plan:string;plans:string[];storeName?:string}){
 const router=useRouter();const confirmDialog=useConfirm();
 const[busy,setBusy]=useState(false);const[done,setDone]=useState('');
 // True while the confirm dialog is open: the select must stay disabled then
 // too, or a second change queues a second dialog and confirming both would
 // assign twice (double email + activity log, last pick wins silently).
 const[confirming,setConfirming]=useState(false);
 // Local value so cancel/error visibly reverts: a select controlled only by the
 // server prop can keep showing the picked plan after a cancelled confirm.
 const curPlan=typeof plan==='string'&&plan.trim()?plan.trim().toLowerCase().slice(0,80):'trial';
 const storeLabel=typeof storeName==='string'&&storeName.trim()?storeName.trim().slice(0,80):''; /* 400-char store name filled the confirm/toast (next82) */
 const[value,setValue]=useState(curPlan);useEffect(()=>{setValue(curPlan)},[curPlan]);
 const actLock=useRef(false); // confirming/busy are state: same-tick double-change queued two assigns
 /* Corrupt plans (non-array/object entries) crashed the select or
    printed [object Object] options (next55 audit). Text only. */
 /* Non-catalogue plans ("enterprise", a 300-char name) were
    offered here though assign rejects them — the bulk panel got
    this filter in next61, this select did not (next78 probe).
    Only Growth/Pro/trial are assignable; the current plan stays
    visible even when legacy. */
 const cleanPlans:string[]=(Array.isArray(plans)?plans:[])
  .filter((p:any)=>typeof p==='string'&&p.trim()).map((p:string)=>p.trim().toLowerCase())
  .filter((p:string)=>isPlanId(p)||p==='trial');
 const options=[...new Set([...cleanPlans,curPlan])]; // keep current (maybe inactive) plan visible
 return <span className="row" style={{alignItems:'center',gap:6}}>
  <CustomSelect className="input" style={{width:150,maxWidth:'100%',minHeight:44,padding:'7px 10px'}} value={value} disabled={busy||confirming}
   aria-label={`Plan for ${storeLabel||'store'}`}
   onChange={async e=>{
    const next=e.target.value;if(actLock.current)return;actLock.current=true;
    try{
    setValue(next);if(next===curPlan)return;
    setDone('');setConfirming(true);
    // Glass confirm modal (ModalProvider in app/layout.tsx) instead of the
    // native dialog; cancel/Escape/backdrop all resolve false and revert.
    const ok=await confirmDialog({title:`Move ${storeLabel||'this store'} to the "${next}" plan?`,
     description:`Currently on "${curPlan}". No payment is taken — this adds 30 days free. The store owner will be emailed.`,
     confirmLabel:`Assign ${next}`});
    setConfirming(false);
    if(!ok){setValue(curPlan);return}
    setBusy(true);
    try{
     const r=await timedFetch('/api/owner/plan-assign',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({storeId,plan:next})});
     const d=await r.json().catch(()=>({}));
     /* 200 {ok:false} toasted moved-to-plan + assigned though
        nothing changed (next51 probe). */
     /* Echo naming a different plan still toasted the picked plan
        (next55 audit) — say unconfirmed, revert the select. */
     const echoed=typeof d?.plan==='string'?d.plan.trim().toLowerCase():'';
     /* ok:"false" (string) passed ok!==false and toasted moved
        (next61 probe shape) — only a real ok:true assigns. */
     if(!r.ok||d?.ok!==true){setValue(curPlan);toast.error(assignErr(r.status,d.error,'Plan change','No plan was changed.'));}
     // No echo naming the new plan is unconfirmed, not assigned (next61).
     /* Plan echo right but status:"pending" / another storeId /
        assigned:false still toasted "moved to the pro plan"
        (next78 probe) — present identity/state must agree. */
     else if(echoed!==next
      ||(d?.storeId!=null&&String(d.storeId)!==String(storeId))
      /* Alias echo plan_id:"growth" + store_id:other +
         Growth money in USD beside plan:"pro" toasted moved
         (next79 probe) — present aliases must agree. */
      ||(d?.plan_id!=null&&(typeof d.plan_id!=='string'
       ||d.plan_id.trim().toLowerCase()!==next))
      ||(d?.store_id!=null&&String(d.store_id)!==String(storeId))
      ||(d?.amountMinor!=null&&d.amountMinor!==(next==='growth'?149900:next==='pro'?349900:d.amountMinor))
      ||(d?.currency!=null&&(typeof d.currency!=='string'
       ||d.currency.trim().toUpperCase()!=='PKR'))
      /* Alias echo amount:1499 + currencyCode:"USD" +
         planName:"Growth" + subscriptionStatus:"past_due" +
         provider:"jazzcash" beside plan:"pro" toasted moved
         (next80 probe) — present aliases must agree; an
         owner assign takes no payment, so no wallet provider. */
      ||(['amount','price'].some(k=>d?.[k]!=null
       &&d[k]!==(next==='growth'?1499:next==='pro'?3499:d[k])))
      ||(['currencyCode','currency_code'].some(k=>d?.[k]!=null
       &&(typeof d[k]!=='string'||d[k].trim().toUpperCase()!=='PKR')))
      ||(['planName','plan_name'].some(k=>d?.[k]!=null
       &&(typeof d[k]!=='string'||d[k].trim().toLowerCase()!==next)))
      ||(['subscriptionStatus','planStatus'].some(k=>d?.[k]!=null
       &&(typeof d[k]!=='string'
        ||!['active','assigned','verified','paid'].includes(d[k].trim().toLowerCase()))))
      /* providerId:"jazzcash" + plan_key:"growth" +
         amount_minor:149900 + trial:true beside plan:"pro"
         toasted moved (next81 probe) — snake/provider-id
         twins must agree; an assign is not a trial. */
      ||(['provider','providerId','provider_id'].some(k=>d?.[k]!=null
       &&String(d[k]).trim()!==''))
      ||(d?.plan_key!=null&&(typeof d.plan_key!=='string'
       ||d.plan_key.trim().toLowerCase()!==next))
      ||(d?.amount_minor!=null
       &&d.amount_minor!==(next==='growth'?149900:next==='pro'?349900:d.amount_minor))
      ||(['trial','isTrial'].some(k=>d?.[k]!=null&&d[k]!==false))
      ||(d?.assigned!=null&&d.assigned!==true)
      ||(d?.status!=null&&(typeof d.status!=='string'
       ||!['active','assigned','verified','paid'].includes(d.status.trim().toLowerCase())))){
      setValue(curPlan);toast.error('Plan change could not be confirmed — reload to see the current plan.');}
     else{setDone('✓ assigned');toast.success(`${storeLabel||'Store'} moved to the ${next} plan.`);}
    }catch{setValue(curPlan);toast.error('Connection lost — that plan change could not be confirmed. Reload and check the store plan before changing it again.')}
    setBusy(false);router.refresh();
    }finally{actLock.current=false}
   }}>
   {options.map(p=><option key={p} value={p}>{plain(p)}{p===curPlan&&!cleanPlans.includes(p)&&p!=='trial'?' (inactive)':''}</option>)}
  </CustomSelect>
  <span className="muted" role="status" aria-live="polite">{busy?'saving…':done}</span>
 </span>;
}

type StoreRow={id:string;name:string;slug:string;plan:string;status:string;ownerEmail:string;products:number;orders:number};
type PlanRow={name:string;price:number;productLimit:number;features:string};

// Full manual-assign panel for Owner → Plans: search any store, pick a plan, assign
// (single or tick several for bulk). Self-contained: loads its own data from the API.
export function PlanAssignPanel(){
 const router=useRouter();const confirmDialog=useConfirm();
 const[stores,setStores]=useState<StoreRow[]>([]);const[plans,setPlans]=useState<PlanRow[]>([]);
 const[q,setQ]=useState('');const[plan,setPlan]=useState('growth');const[picked,setPicked]=useState<string[]>([]);
 const[busy,setBusy]=useState(false);const[msg,setMsg]=useState('');const[err,setErr]=useState('');
 // Confirm-phase guard (see PlanAssignSelect): without it a double-click on
 // Assign queues two confirm dialogs and confirming both POSTs the bulk
 // assign twice. The ref also covers clicks before the state re-renders.
 const[confirming,setConfirming]=useState(false);const assigning=useRef(false);
 const[loading,setLoading]=useState(true);const[loadFailed,setLoadFailed]=useState(false);
 const loaded=useRef(false);
 /* Out-of-order loads: a slow first Try-again (stale stores) landed
    after a fast second one and overwrote it — the owner then ticked
    a store list that was no longer current (next85 probe:
    OldStore replaced NewStore). Only the latest load may land. */
 const loadSeq=useRef(0);
 const load=async()=>{const seq=++loadSeq.current;setLoading(true);
  try{const r=await timedFetch('/api/owner/plan-assign');const d=await r.json().catch(()=>({}));
  // Keep the owner's picked plan across reloads (e.g. after a bulk assign);
  // only default to the first plan on the initial load / if the pick vanished.
  /* 200 {ok:false,stores:{...},plans:"bad"} crashed Plans on
     stores.filter (next50 probe): a failed/wrong-type load must
     read as failed, and only renderable rows reach the table. */
  const txt=(v:any,fb='')=>typeof v==='string'?v
   :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
  /* Duplicate store ids: ticking Alpha ticked its copy too and the
     preview counted one store as mover AND already-on-plan;
     products:"Infinity" printed Infinity, orders:true printed 1
     (next55 probe). First per id, whole finite counts only. */
  const seenStore=new Set<string>();
  /* 1e21 products printed in full and broke the table row
     (next61 probe) — cap like Plan mix (10,000,000). */
  const whole=(v:any)=>typeof v!=='boolean'&&v!=null&&v!==''&&typeof v!=='object'
   &&Number.isFinite(Number(v))?Math.min(10000000,Math.max(0,Math.round(Number(v)))):0;
  const cleanStores=Array.isArray(d.stores)?d.stores
   .filter((x:any)=>x&&typeof x==='object'&&txt(x.id).trim()
    &&!seenStore.has(txt(x.id).trim())&&!!seenStore.add(txt(x.id).trim()))
   /* 400-char name/email/slug printed whole, one row filling the
      phone screen (next82 probe) — cap like owner billing rows. */
   .map((x:any)=>({id:txt(x.id).trim(),name:txt(x.name).trim().slice(0,80)||'Store',slug:txt(x.slug).trim().slice(0,60),
    plan:txt(x.plan).trim().toLowerCase().slice(0,40)||'trial',status:txt(x.status).trim().toLowerCase().slice(0,40),
    ownerEmail:txt(x.ownerEmail).trim().slice(0,80),products:whole(x.products),
    orders:whole(x.orders)})):[];
  const seenPlan=new Set<string>();
  const cleanPlans=Array.isArray(d.plans)?d.plans
   .filter((x:any)=>x&&typeof x==='object'&&txt(x.name).trim()
    &&!seenPlan.has(txt(x.name).trim().toLowerCase())
    &&!!seenPlan.add(txt(x.name).trim().toLowerCase()))
   /* Catalogue wins (next61 probe): DB price 1 / 999,999,999
      printed "Growth Rs 1/month · Pro Rs 999,999,999/month" in
      this dropdown (owner Plans fixed next60, this twin was not),
      and a non-catalogue "enterprise Rs 5" was offered though
      assign rejects it. Only Growth/Pro, at catalogue price. */
   .filter((x:any)=>isPlanId(txt(x.name).trim().toLowerCase()))
   .map((x:any)=>{const id=txt(x.name).trim().toLowerCase() as 'growth'|'pro';
    return{name:id,price:PLAN_CATALOGUE[id].amountMinor/100,
    productLimit:0,features:PLAN_CATALOGUE[id].features}}):[];
  if(!cleanPlans.length)cleanPlans.push(
   {name:'growth',price:PLAN_CATALOGUE.growth.amountMinor/100,productLimit:0,features:PLAN_CATALOGUE.growth.features},
   {name:'pro',price:PLAN_CATALOGUE.pro.amountMinor/100,productLimit:0,features:PLAN_CATALOGUE.pro.features});
  if(seq!==loadSeq.current)return;
  if(r.ok&&(d.ok===undefined||d.ok===true)&&Array.isArray(d.stores)&&Array.isArray(d.plans)){
   setLoadFailed(false);setErr('');setStores(cleanStores);setPlans(cleanPlans);
   /* A ticked store deleted since the last load stayed in the
      count/button/confirm as a ghost store (next86 probe shape). */
   setPicked(prev=>prev.filter(id=>cleanStores.some((x:any)=>x.id===id)));
   if(cleanPlans.length)setPlan(prev=>loaded.current&&cleanPlans.some((p:any)=>p.name===prev)?prev:cleanPlans[0].name);
   loaded.current=true}
  else{setLoadFailed(true);setErr(assignErr(r.status,d.error,'Loading stores','Nothing was changed.'))}}
  catch{if(seq===loadSeq.current){setLoadFailed(true);setErr('Connection problem — stores could not load. Nothing was changed.')}}
  finally{if(seq===loadSeq.current)setLoading(false)}};
 useEffect(()=>{load()},[]);
 /* Stale tab (next95 probe): owner returns hours later to a store
    list from before — renamed/deleted/re-planned stores still
    tickable, assign acting on stale rows. Reload on return after
    a minute away (or bfcache restore), never mid-confirm/assign;
    load() prunes ticks for stores that no longer exist. */
 const hiddenAtRef=useRef(0);
 useEffect(()=>{const onVis=()=>{if(document.hidden){hiddenAtRef.current=Date.now();return;}
   const away=hiddenAtRef.current&&Date.now()-hiddenAtRef.current>60000;
   hiddenAtRef.current=0;
   if(away&&!busy&&!confirming)load();};
  const onShow=(e:PageTransitionEvent)=>{if(e.persisted&&!busy&&!confirming)load();};
  document.addEventListener('visibilitychange',onVis);
  window.addEventListener('pageshow',onShow);
  return()=>{document.removeEventListener('visibilitychange',onVis);
   window.removeEventListener('pageshow',onShow);};},[busy,confirming]);
 /* Whole-phrase search: "store 1 growth" and "suspended" matched
    nothing though the rows exist — every word must match somewhere
    (name/slug/email/plan/status), like Features search (next86). */
 /* "cafe 12" missed Café Store 12 and Urdu digits ۱۲ matched
    nothing (next90 probe) — fold accents/digits/hyphens both sides. */
 const shown=stores.filter(s=>matchSearch(`${s.name} ${s.slug} ${s.ownerEmail} ${s.plan} ${s.status}`,q));
 /* 300 stores rendered 300 rows (28k px page) — first 50 + Show
    all, like owner billing (next86 probe). Select-all still ticks
    every match, not just the rendered rows. */
 const [showAllStores,setShowAllStores]=useState(false);
 const rendered=showAllStores?shown:shown.slice(0,50);
 const toggle=(id:string)=>setPicked(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);
 // Pre-assign preview from data already loaded: how many picked stores will
 // actually move, how many are already on the plan, and how many movers would
 // shown before the owner confirms.
 const pickedStores=stores.filter(s=>picked.includes(s.id));
 const movers=pickedStores.filter(s=>s.plan!==plan);
 const already=pickedStores.length-movers.length;
 const assign=async()=>{
  if(assigning.current)return;
  if(!picked.length){setErr('Tick at least one store.');return}
  assigning.current=true;setConfirming(true);
  const ok=await confirmDialog({title:`Assign the "${plan}" plan to ${picked.length} store${picked.length===1?'':'s'}?`,
   description:`${movers.length} will move to "${plan}"${already?`; ${already} already on it get 30 more days`:''}. No payment is taken. Each owner will be emailed.`,
   confirmLabel:`Assign ${plan}`});
  setConfirming(false);
  if(!ok){assigning.current=false;return}
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await timedFetch('/api/owner/plan-assign',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({storeIds:picked,plan})});
   const d=await r.json().catch(()=>({}));
   /* 200 {ok:false,results:[...]} read as a completed bulk assign. */
   /* Bulk ok is a real boolean (false = some failed, summary
      still shows); ok:"false" string read as completed (next61). */
   if(r.ok&&typeof d?.ok==='boolean'&&(Array.isArray(d.results)||d.assigned!=null)){
    /* results:[null,{error:{...}}] crashed into "Network error —
       nothing changed" though the assign had gone through, and
       assigned:99 for 1 ticked store printed as fact (next55).
       Only text reasons; counts cannot exceed stores sent. */
    const why=[...new Set((Array.isArray(d.results)?d.results:[])
     .filter((x:any)=>x&&typeof x==='object'&&!x.ok)
     .map((x:any)=>typeof x.error==='string'?x.error.trim().slice(0,120):'').filter(Boolean))].join(' ').slice(0,240);
    const n=(v:any)=>Number.isFinite(Number(v))&&typeof v!=='boolean'
     ?Math.min(picked.length,Math.max(0,Math.round(Number(v)))):0;
    const failedRows=(Array.isArray(d.results)?d.results:[])
     .filter((x:any)=>x&&typeof x==='object'&&x.ok===false).length;
    /* Each count capped alone still summed past the ticked
       stores ("1 changed, 1 already, 1 failed" for 1 store,
       next61) — clamp in sequence to what was sent. */
    const nChanged=n(d.assigned),nAlready=Math.min(picked.length-nChanged,n(d.unchanged));
    const nFailed=Math.min(picked.length-nChanged-nAlready,
     Math.max(n(d.failed),Math.min(picked.length,failedRows)));
    /* Ok echoing another plan, or 0/0/0 for ticked stores, read
       "Assigned: 0 changed…" and cleared the picks though nothing
       was assigned (next77 probe) — unconfirmed, picks stay. */
    const echoedPlan=typeof d.plan==='string'?d.plan.trim().toLowerCase():'';
    /* Counts right but the only result row named another store
       on Growth read "Assigned: 1 changed" for Alpha→Pro
       (next79 probe) — result rows must be the ticked stores,
       on the picked plan, and counts must match the rows. */
    const rows=Array.isArray(d.results)?d.results.filter((x:any)=>x&&typeof x==='object'):[];
    const rowsBad=rows.length>0&&(rows.some((x:any)=>
      (x.storeId!=null&&!picked.includes(String(x.storeId)))
      /* Row naming the store only as store_id (another store)
         counted as the ticked store (next80 probe shape). */
      ||(x.store_id!=null&&!picked.includes(String(x.store_id)))
      ||(['planName','plan_name'].some(k=>x[k]!=null
       &&(typeof x[k]!=='string'||x[k].trim().toLowerCase()!==plan)))
      ||(x.plan!=null&&(typeof x.plan!=='string'
       ||x.plan.trim().toLowerCase()!==plan))
      ||(x.plan_id!=null&&(typeof x.plan_id!=='string'
       ||x.plan_id.trim().toLowerCase()!==plan))
      /* Row ok/changed but status:"pending" + amount:1 in USD
         via JazzCash read "Assigned: 1 changed" (next81 probe)
         — a changed row is confirmed, at the plan price in
         PKR, with no payment provider (assign takes none). */
      ||(x.ok===true&&x.status!=null&&(typeof x.status!=='string'
       ||!['active','assigned','verified','paid'].includes(x.status.trim().toLowerCase())))
      ||(['amount','price'].some(k=>x[k]!=null
       &&x[k]!==(plan==='growth'?1499:3499)))
      ||(['amountMinor','amount_minor'].some(k=>x[k]!=null
       &&x[k]!==(plan==='growth'?149900:349900)))
      ||(['currency','currencyCode','currency_code'].some(k=>x[k]!=null
       &&(typeof x[k]!=='string'||x[k].trim().toUpperCase()!=='PKR')))
      ||(['provider','providerId','provider_id'].some(k=>x[k]!=null
       &&String(x[k]).trim()!=='')))
     ||rows.filter((x:any)=>x.ok===true&&x.changed===true).length!==nChanged
     ||rows.filter((x:any)=>x.ok===true&&x.changed!==true).length!==nAlready
     ||rows.filter((x:any)=>x.ok===false).length!==nFailed);
    if((echoedPlan&&echoedPlan!==plan)||rowsBad
     ||nChanged+nAlready+nFailed===0){
     setErr('Plan change could not be confirmed — reload and check the stores below before assigning again. Your selection is kept.');
     setBusy(false);assigning.current=false;return;}
    const summary=`Assigned: ${nChanged} changed, ${nAlready} already on ${plan}, ${nFailed} failed.`
     +(why?` ${why}`:'');
    // Said once: the inline summary above the controls stays for
    // reference — a toast repeating it word for word was two results.
    setMsg(summary);
    setPicked([]);await load();router.refresh()}
   else setErr(assignErr(r.status,d.error,'Plan change','No plan was changed.'));
  }catch{setErr('Connection lost — that assign could not be confirmed. Reload and check the store plans before assigning again.')}
  setBusy(false);assigning.current=false;
 };
 return <div className="card" style={{marginTop:18}}>
  <h2 style={{marginTop:0}}>Manually assign a plan</h2>
  <p className="muted">Owner override: no payment is taken. Assigning adds 30 days free — even to a store already on that plan. Each owner is emailed.</p>
  {msg&&<div className="success" role="status" aria-live="polite">{msg}</div>}{err&&<div className="error" role="alert">{err}{err.startsWith('Session expired')&&<> <a href="/owner-login" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Sign in again</a></>}</div>}
  {/* Plan/search/ticks stayed live during the confirm dialog and
      the assign itself: ticking Beta while the dialog said "1 store"
      posted only Alpha, then setPicked([]) wiped the Beta tick with
      no word (next85 probe). Freeze the inputs the confirm named. */}
  <div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'end'}}>
   <div><label htmlFor="plan-assign-plan">Plan</label><CustomSelect id="plan-assign-plan" className="input" style={{minHeight:48}} value={plan} disabled={busy||confirming} onChange={e=>{setPlan(e.target.value);setMsg('');setErr('');}}>
    {plans.map(p=><option key={p.name} value={p.name}>{plain(p.name)} — Rs {Number(p.price||0).toLocaleString()}/month · everything included</option>)}</CustomSelect></div>
   <div style={{flex:1,minWidth:200}}><label htmlFor="plan-assign-search">Search stores</label>
    <input id="plan-assign-search" className="input" type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" style={{minHeight:48}} placeholder="Store name, link, owner email or plan" value={q} disabled={busy||confirming} onChange={e=>{setQ(e.target.value);setMsg('');setErr('');}}/></div>
   <button className="btn" style={{minHeight:48}} disabled={busy||confirming||!picked.length} onClick={assign}>
    {busy?'Assigning…':confirming?'Waiting for confirmation…':picked.length?`Assign "${plain(plan)}" to ${picked.length} store${picked.length===1?'':'s'}`:'Tick a store first'}</button>
  </div>
  {picked.length>0&&<div className="row" role="status" aria-live="polite" style={{gap:6,flexWrap:'wrap',alignItems:'center',marginTop:10}}>
   <span className="pill">{movers.length} will move to {plain(plan)}</span>
   {already>0&&<span className="pill">{already} already on {plain(plan)} — gets 30 more days</span>}
   <button type="button" className="muted" disabled={busy||confirming} onClick={()=>setPicked([])}
    style={{background:'none',border:0,cursor:'pointer',fontSize:13,textDecoration:'underline',minHeight:44,padding:'0 6px'}}>Clear selection</button>
  </div>}
  <p className="muted" role="status" style={{fontSize:13,margin:'12px 0 0'}}>
   {loading?'Loading stores…':loadFailed?'Stores did not load — this is not an empty list.':`Showing ${shown.length} of ${stores.length} stores`}
   {!loading&&!loadFailed&&picked.some(id=>!shown.some(s=>s.id===id))?' · some ticked stores are hidden by search — they still count above':''}
   {loadFailed&&<> <button type="button" className="btn secondary" style={{minHeight:44,marginLeft:8}} onClick={()=>load()}>Try again</button></>}
  </p>
  <div style={{overflowX:'visible',marginTop:8}}><table style={{tableLayout:'fixed',width:'100%'}}>
   <thead><tr><th style={{width:52}}><label style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" aria-label="Select all shown stores" disabled={busy||confirming} style={{width:20,height:20}}
     checked={shown.length>0&&shown.every(s=>picked.includes(s.id))}
     ref={el=>{if(el)el.indeterminate=shown.some(s=>picked.includes(s.id))&&!shown.every(s=>picked.includes(s.id))}}
     onChange={e=>setPicked(p=>e.target.checked?[...new Set([...p,...shown.map(s=>s.id)])]:p.filter(id=>!shown.some(s=>s.id===id)))}/></label></th>
    <th>Store</th><th>Owner</th><th>Current plan</th><th>Products / Orders</th><th>Status</th></tr></thead>
   <tbody>{rendered.map(s=><tr key={s.id}>
    <td><label style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} disabled={busy||confirming} checked={picked.includes(s.id)} onChange={()=>{toggle(s.id);setMsg('');setErr('');}} aria-label={`Select ${s.name}`}/></label></td>
    <td style={{overflowWrap:'anywhere'}}><b>{s.name}</b>{s.slug&&<div className="muted">/s/{s.slug}</div>}</td>
    <td data-label="Owner" style={{overflowWrap:'anywhere'}}>{s.ownerEmail||'—'}</td>
    <td><span className="pill">{plain(s.plan)}</span></td><td data-label="Products / Orders">{s.products} / {s.orders}</td>
    <td data-label="Status">{s.status==='active'?'Store open':s.status==='suspended'?'Suspended':s.status?plain(s.status):'—'}</td></tr>)}
   {shown.length===0&&<tr><td colSpan={6} className="muted">{loading?'Loading stores…':loadFailed?'Could not load — use Try again above.':stores.length===0?'No stores yet.':'No stores match that search.'}</td></tr>}</tbody></table></div>
  {shown.length>50&&<button type="button" className="btn secondary" style={{minHeight:44,marginTop:8}}
   aria-expanded={showAllStores} onClick={()=>setShowAllStores(v=>!v)}>
   {showAllStores?`Show fewer (${shown.length} total)`:`Show all ${shown.length} stores`}</button>}
 </div>;
}
