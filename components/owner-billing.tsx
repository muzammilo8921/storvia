'use client';
import {useEffect,useState} from 'react';
import {formatMoney} from '@/lib/markets';
import {usePrompt} from './modal-drawer';
import {toast} from './toast';import {humanError,NETWORK_ERROR} from '@/lib/human-status';
const plain=(s:any)=>String(s||'—').replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
const providerLabel=(s:any)=>s==='stripe'?'Card (Stripe)':plain(s);
const fmt=(m:number,c='PKR')=>formatMoney(m,c); // currency-exponent aware, not /100
const day=(d:string)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
export function OwnerBilling(){
 const promptDialog=usePrompt();
 const askPw=async(verb:string)=>{const pw=await promptDialog({title:`Enter your owner password to ${verb} this payment`,placeholder:'Owner password',inputType:'password',confirmLabel:verb==='verify'?'Verify':'Reject',cancelLabel:'Keep as is',danger:verb!=='verify'});if(!pw)toast.warning('Nothing changed — password not entered.');return pw||''};
 const [d,setD]=useState<any>(null);const [msg,setMsg]=useState('');const [busy,setBusy]=useState('');
 const [loadErr,setLoadErr]=useState(false);const load=()=>{setLoadErr(false);fetch('/api/owner/billing').then(r=>r.ok?r.json():Promise.reject()).then(setD).catch(()=>setLoadErr(true))};
 useEffect(()=>{load()},[]);
 async function act(body:any,key:string){
  setBusy(key);setMsg('');
  try{const r=await fetch('/api/owner/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));setMsg(r.ok?(j.message||'Saved.'):humanError({status:r.status,server:j.error,action:'That change',dataSafe:'Nothing was changed.'}));
   if(r.ok){await load();}}
  catch{setMsg(NETWORK_ERROR('That change'))}
  setBusy('');
 }
 if(!d)return loadErr?<div className="error" role="alert">Billing could not load — nothing was changed. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={load}>Try again</button></div>:<p className="muted">Loading…</p>;
 return <div>
  {msg&&<p className="card" role="status">{msg}</p>}
  <h2>Pending plan payments ({d.pending.length})</h2>
  {d.pending.length===0?<p className="muted">No plan payment is waiting for checking. New ones appear here.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Store</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Since</th><th>Live while pending until</th><th></th></tr></thead>
   <tbody>{d.pending.map((p:any)=><tr key={p.id}>
    <td><b>{p.store?.name}</b><br/><span className="muted">/s/{p.store?.slug} · {p.store?.owner?.email}</span></td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td><td>{fmt(p.amountMinor,p.currency)}</td>
    <td>{p.manualReference||p.providerRef||'—'}</td><td>{day(p.createdAt)}</td>
    <td>{p.store?.paymentPendingSince?day(new Date(new Date(p.store.paymentPendingSince).getTime()+7*86400_000).toISOString()):'—'}</td>
    <td style={{whiteSpace:'nowrap'}}>
     {p.provider==='stripe'
      ?<button className="btn small" style={{minHeight:44}} disabled={!!busy} onClick={async()=>{const password=await askPw('verify');if(password)act({action:'verify',paymentId:p.id,password},p.id)}}>Verify</button>
      :<span className="muted">Old manual payment — cannot verify here</span>}{' '}
     <button className="btn small secondary" style={{minHeight:44}} disabled={!!busy} onClick={async()=>{const password=await askPw('reject');if(password)act({action:'reject',paymentId:p.id,password},p.id)}}>Reject</button>
    </td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Stripe</h2>
  {(()=>{const s=(d.providers||[]).find((p:any)=>p.id==='stripe');return <div className="card" style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',width:'100%',boxSizing:'border-box'}}>
   <span><b>Stripe</b> <span className="pill">{s?.connected?`Keys saved · Not tested (${s.source}${s.mode==='test'?' · test':''})`:'Not set'}</span>
   <span className="muted" style={{display:'block',fontSize:13,marginTop:4}}>Plan payment is card (Stripe) only. No Pakistan bank or wallet method is connected for buying a plan. Sellers' own checkout methods live in their panel.</span></span>
   <a className="btn small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href="/owner/settings?tab=payments">{s?.connected?'Stripe settings':'Add Stripe keys'}</a>
  </div>})()}
  <h2 style={{marginTop:28}}>Stores — trial &amp; plan</h2>
  <div className="card" style={{overflowX:'visible'}}><table className="table">
   <thead><tr><th>Store</th><th>Plan</th><th>Status</th><th>Days left</th></tr></thead>
   <tbody>{d.trial.map((s:any)=><tr key={s.id}><td><b>{s.name}</b> <span className="muted">/s/{s.slug}</span></td>
    <td style={{textTransform:'capitalize'}}>{s.plan}</td>
    <td><span className="pill">{s.level==='full'?'Live':s.level==='grace'?'Grace':'Paused'}</span></td>
    <td>{s.level==='grace'?`${s.graceDaysLeft} grace`:s.daysLeft??'—'}</td></tr>)}</tbody></table></div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {d.invoices.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Number</th><th>Store</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
   <tbody>{d.invoices.map((i:any)=><tr key={i.id}><td><a style={{display:'inline-flex',alignItems:'center',minHeight:44}} href={`/owner/billing/invoice/${i.id}`}>{i.number}</a></td><td>{i.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{i.planId}</td><td>{fmt(i.amountMinor,i.currency)}</td>
    <td>{day(i.periodStartsAt)} – {day(i.periodEndsAt)}</td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Payments</h2>
  {!d.payments?.length?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Store</th><th>Plan</th><th>Amount</th><th>Provider</th><th>Status</th></tr></thead>
   <tbody>{d.payments.map((p:any)=><tr key={p.id}><td>{day(p.createdAt)}</td><td>{p.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td>
    <td>{fmt(p.amountMinor,p.currency)}{p.refundedMinor?` (−${fmt(p.refundedMinor,p.currency)})`:''}</td>
    <td>{providerLabel(p.provider)}</td>
    <td><span className="pill">{plain(p.status)}</span></td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Audit</h2>
  {d.audit.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
   <tbody>{d.audit.map((a:any)=><tr key={a.id}><td>{day(a.createdAt)}</td><td>{a.action}</td><td>{a.actorType}</td></tr>)}</tbody></table></div>}
 </div>;
}
