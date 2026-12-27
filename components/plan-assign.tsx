'use client';
import CustomSelect from './custom-select';
import {humanError} from '@/lib/human-status';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';import {toast} from './toast';
const plain=(s:string)=>String(s||'').replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());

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
 const[value,setValue]=useState(plan);useEffect(()=>{setValue(plan)},[plan]);
 const options=[...new Set([...plans,plan])]; // keep current (maybe inactive) plan visible
 return <span className="row" style={{alignItems:'center',gap:6}}>
  <CustomSelect className="input" style={{width:150,maxWidth:'100%',minHeight:44,padding:'7px 10px'}} value={value} disabled={busy||confirming}
   aria-label={`Plan for ${storeName||'store'}`}
   onChange={async e=>{
    const next=e.target.value;setValue(next);if(next===plan)return;
    setDone('');setConfirming(true);
    // Glass confirm modal (ModalProvider in app/layout.tsx) instead of the
    // native dialog; cancel/Escape/backdrop all resolve false and revert.
    const ok=await confirmDialog({title:`Move ${storeName||'this store'} to the "${next}" plan?`,
     description:`Currently on "${plan}". The store owner will be emailed about the change.`,
     confirmLabel:`Assign ${next}`});
    setConfirming(false);
    if(!ok){setValue(plan);return}
    setBusy(true);
    try{
     const r=await fetch('/api/owner/plan-assign',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({storeId,plan:next})});
     const d=await r.json().catch(()=>({}));
     if(!r.ok){setValue(plan);toast.error(humanError({status:r.status,server:d.error,action:'Plan change',dataSafe:'No plan was changed.'}));}
     else{setDone('✓ assigned');toast.success(`${storeName||'Store'} moved to the ${next} plan.`);}
    }catch{setValue(plan);toast.error('Network error — plan not changed.')}
    setBusy(false);router.refresh();
   }}>
   {options.map(p=><option key={p} value={p}>{plain(p)}{p===plan&&!plans.includes(p)&&p!=='trial'?' (inactive)':''}</option>)}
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
 const load=async()=>{setLoading(true);
  try{const r=await fetch('/api/owner/plan-assign');const d=await r.json().catch(()=>({}));
  // Keep the owner's picked plan across reloads (e.g. after a bulk assign);
  // only default to the first plan on the initial load / if the pick vanished.
  if(r.ok){setLoadFailed(false);setErr('');setStores(d.stores||[]);setPlans(d.plans||[]);
   if(d.plans?.length)setPlan(prev=>loaded.current&&d.plans.some((p:PlanRow)=>p.name===prev)?prev:d.plans[0].name);
   loaded.current=true}
  else{setLoadFailed(true);setErr(humanError({status:r.status,server:d.error,action:'Loading stores',dataSafe:'Nothing was changed.'}))}}
  catch{setLoadFailed(true);setErr('Connection problem — stores could not load. Nothing was changed.')}
  finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const shown=stores.filter(s=>!q||`${s.name} ${s.slug} ${s.ownerEmail} ${s.plan}`.toLowerCase().includes(q.toLowerCase()));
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
   description:`${movers.length} will move to "${plan}"${already?`, ${already} already on it (unchanged)`:''}`
    +'. '
    +'Saved to the database immediately. Each changed store owner will be emailed.',
   confirmLabel:`Assign ${plan}`});
  setConfirming(false);
  if(!ok){assigning.current=false;return}
  setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch('/api/owner/plan-assign',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({storeIds:picked,plan})});
   const d=await r.json().catch(()=>({}));
   if(r.ok||d.results){
    const why=[...new Set((d.results||[]).filter((x:any)=>!x.ok).map((x:any)=>x.error).filter(Boolean))].join(' ');
    const summary=`Assigned: ${d.assigned} changed, ${d.unchanged} already on ${plan}, ${d.failed} failed.`
     +(why?` ${why}`:'');
    setMsg(summary);
    // Toast mirrors the inline summary (which stays for reference); partial
    // failures / over-limit stores warn instead of claiming clean success.
    if(d.failed)toast.warning(summary);else toast.success(summary);
    setPicked([]);await load();router.refresh()}
   else{setErr(humanError({status:r.status,server:d.error,action:'Plan change',dataSafe:'No plan was changed.'}));toast.error(humanError({status:r.status,server:d.error,action:'Plan change',dataSafe:'No plan was changed.'}));}
  }catch{setErr('Network error — nothing changed.');toast.error('Network error — nothing changed.')}
  setBusy(false);assigning.current=false;
 };
 return <div className="card" style={{marginTop:18}}>
  <h2 style={{marginTop:0}}>Manually assign a plan</h2>
  <p className="muted">Pick a plan, tick the store(s), assign. Saved to the database immediately and emailed to the store owner.</p>
  {msg&&<div className="success" role="status" aria-live="polite">{msg}</div>}{err&&<div className="error" role="alert">{err}</div>}
  <div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'end'}}>
   <div><label htmlFor="plan-assign-plan">Plan</label><CustomSelect id="plan-assign-plan" className="input" style={{minHeight:48}} value={plan} onChange={e=>{setPlan(e.target.value);setMsg('');setErr('');}}>
    {plans.map(p=><option key={p.name} value={p.name}>{plain(p.name)} — Rs {Number(p.price||0).toLocaleString()}/month · everything included</option>)}</CustomSelect></div>
   <div style={{flex:1,minWidth:200}}><label htmlFor="plan-assign-search">Search stores</label>
    <input id="plan-assign-search" className="input" type="search" style={{minHeight:48}} placeholder="Store name, link, owner email or plan" value={q} onChange={e=>{setQ(e.target.value);setMsg('');setErr('');}}/></div>
   <button className="btn" style={{minHeight:48}} disabled={busy||confirming||!movers.length} onClick={assign}>
    {busy?'Assigning…':confirming?'Waiting for confirmation…':picked.length?`Assign "${plain(plan)}" to ${picked.length} store${picked.length===1?'':'s'}`:'Tick a store first'}</button>
  </div>
  {picked.length>0&&<div className="row" role="status" aria-live="polite" style={{gap:6,flexWrap:'wrap',alignItems:'center',marginTop:10}}>
   <span className="pill">{movers.length} will move to {plain(plan)}</span>
   {already>0&&<span className="pill">{already} already on {plain(plan)}</span>}
   {!movers.length&&<span className="muted" style={{fontSize:13}}>Nothing to change — pick a different plan or other stores.</span>}
   <button type="button" className="muted" disabled={busy||confirming} onClick={()=>setPicked([])}
    style={{background:'none',border:0,cursor:'pointer',fontSize:13,textDecoration:'underline',minHeight:44,padding:'0 6px'}}>Clear selection</button>
  </div>}
  <p className="muted" role="status" style={{fontSize:13,margin:'12px 0 0'}}>
   {loading?'Loading stores…':loadFailed?'Stores did not load — this is not an empty list.':`Showing ${shown.length} of ${stores.length} stores`}
   {!loading&&!loadFailed&&picked.some(id=>!shown.some(s=>s.id===id))?' · some ticked stores are hidden by search — they still count above':''}
   {loadFailed&&<> <button type="button" className="btn secondary" style={{minHeight:44,marginLeft:8}} onClick={()=>load()}>Try again</button></>}
  </p>
  <div style={{overflowX:'visible',marginTop:8}}><table style={{tableLayout:'fixed',width:'100%'}}>
   <thead><tr><th style={{width:52}}><label style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" aria-label="Select all shown stores" style={{width:20,height:20}}
     checked={shown.length>0&&shown.every(s=>picked.includes(s.id))}
     ref={el=>{if(el)el.indeterminate=shown.some(s=>picked.includes(s.id))&&!shown.every(s=>picked.includes(s.id))}}
     onChange={e=>setPicked(p=>e.target.checked?[...new Set([...p,...shown.map(s=>s.id)])]:p.filter(id=>!shown.some(s=>s.id===id)))}/></label></th>
    <th>Store</th><th>Owner</th><th>Current plan</th><th>Products / Orders</th><th>Status</th></tr></thead>
   <tbody>{shown.map(s=><tr key={s.id}>
    <td><label style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} checked={picked.includes(s.id)} onChange={()=>{toggle(s.id);setMsg('');setErr('');}} aria-label={`Select ${s.name}`}/></label></td>
    <td style={{overflowWrap:'anywhere'}}><b>{s.name}</b><div className="muted">/s/{s.slug}</div></td>
    <td style={{overflowWrap:'anywhere'}}>{s.ownerEmail}</td>
    <td><span className="pill">{plain(s.plan)}</span></td><td>{s.products} / {s.orders}</td>
    <td>{s.status==='active'?'Store open':s.status==='suspended'?'Suspended':plain(s.status)}</td></tr>)}
   {shown.length===0&&<tr><td colSpan={6} className="muted">{loading?'Loading stores…':loadFailed?'Could not load — use Try again above.':stores.length===0?'No stores yet.':'No stores match that search.'}</td></tr>}</tbody></table></div>
 </div>;
}
