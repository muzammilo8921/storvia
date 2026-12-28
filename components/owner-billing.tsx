'use client';
import {useEffect,useRef,useState} from 'react';
import {formatMoney} from '@/lib/markets';
import {usePrompt} from './modal-drawer';
import {toast} from './toast';import {humanError,NETWORK_ERROR} from '@/lib/human-status';
const plain=(s:any)=>String(s||'—').replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
const providerLabel=(s:any)=>s==='stripe'?'Card (Stripe)':plain(s);
/* formatMoney throws on a non-finite amount: one pending/invoice row
   with a missing amountMinor crashed the whole owner billing page.
   Show — for that row instead. */
const fmt=(m:number,c='PKR')=>Number.isFinite(m)?formatMoney(m,c):'—'; // currency-exponent aware, not /100
/* Bogus dates rendered "Invalid Date" in every table; two pending
   payments sent the same day (same store/plan/amount, no reference)
   had identical Verify/Reject labels — aria/prompt carry seconds. */
const day=(d:string)=>{const x=new Date(d);return isNaN(x.getTime())?'date unknown'
 :x.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});};
const dayTime=(d:string)=>{const x=new Date(d);return isNaN(x.getTime())?'date unknown'
 :x.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});};
export function OwnerBilling(){
 const promptDialog=usePrompt();
 /* Double-tap Verify/Reject queued two password prompts (busy is
    set only after the prompt); confirming both acted twice. */
 const askingRef=useRef(false);
 const pendingHeadRef=useRef<HTMLHeadingElement>(null);
 const askPw=async(verb:string,what:string)=>{if(askingRef.current)return '';
  askingRef.current=true;
  try{const pw=await promptDialog({title:`Enter your owner password to ${verb} ${what}`,placeholder:'Owner password',inputType:'password',confirmLabel:verb==='verify'?'Verify':'Reject',cancelLabel:'Keep as is',danger:verb!=='verify'});if(!pw)toast.warning('Nothing changed — password not entered.');return pw||''}
  finally{askingRef.current=false}};
 const [d,setD]=useState<any>(null);const [msg,setMsg]=useState('');const [msgErr,setMsgErr]=useState(false);const [busy,setBusy]=useState('');
 const [loadErr,setLoadErr]=useState(false);
 /* A partial payload (one list missing) crashed the whole page on
    d.pending.length — default every list instead. */
 /* Return the promise + report success: act() awaited load() but
    load returned undefined, so focus moved before the reload, and
    a failed reload after a Verify left the stale row tappable
    (loadErr only renders when nothing loaded yet) — a second tap
    could Verify the same payment again. */
 const load=():Promise<boolean>=>{setLoadErr(false);return fetch('/api/owner/billing').then(r=>r.ok?r.json():Promise.reject())
  /* Missing lists defaulted, but a list arriving as a non-array
     (object/string) still crashed the page on .length/.map. */
  .then((j:any)=>{const arr=(v:any)=>Array.isArray(v)?v:[];
   setD({pending:arr(j?.pending),providers:arr(j?.providers),trial:arr(j?.trial),
    invoices:arr(j?.invoices),payments:arr(j?.payments),audit:arr(j?.audit)});return true;})
  .catch(()=>{setLoadErr(true);return false;})};
 useEffect(()=>{load()},[]);
 async function act(body:any,key:string){
  setBusy(key);setMsg('');setMsgErr(false);
  try{const r=await fetch('/api/owner/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));const text=r.ok?(j.message||'Saved.'):humanError({status:r.status,server:j.error,action:'That change',dataSafe:'Nothing was changed.'});
   /* Error banner was role=status (polite) — a failed Verify/
      Reject could be missed; errors are alerts (billing-actions
      already fixed this way). */
   setMsg(text);setMsgErr(!r.ok);
   /* The banner sits at the top; Verify/Reject are tapped in a
      table far below it, so a failure read as nothing happening. */
   if(r.ok)toast.success(text);else toast.error(text);
   if(r.ok){const reloaded=await load();
    if(!reloaded){setMsg(text+' The list could not refresh — it may be out of date. Reload before acting on a row again.');setMsgErr(true);}
    /* The verified/rejected row unmounts under focus: land on the
       Pending heading (with its new count), not <body>. */
    setTimeout(()=>pendingHeadRef.current?.focus(),80);}}
  catch{setMsg(NETWORK_ERROR('That change'));setMsgErr(true);toast.error(NETWORK_ERROR('That change'))}
  setBusy('');
 }
 if(!d)return loadErr?<div className="error" role="alert">Billing could not load — nothing was changed. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={load}>Try again</button></div>:<p className="muted">Loading…</p>;
 return <div>
  {msg&&<p className="card" role={msgErr?'alert':'status'}>{msg}</p>}
  <h2 ref={pendingHeadRef} tabIndex={-1}>Pending plan payments ({d.pending.length})</h2>
  {d.pending.length===0?<p className="muted">No plan payment is waiting for checking. New ones appear here.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Store</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Since</th><th>Live while pending until</th><th></th></tr></thead>
   <tbody>{d.pending.map((p:any)=><tr key={p.id}>
    <td style={{overflowWrap:'anywhere'}}><b>{p.store?.name}</b><br/><span className="muted">/s/{p.store?.slug} · {p.store?.owner?.email}</span></td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td><td>{fmt(p.amountMinor,p.currency)}</td>
    <td style={{overflowWrap:'anywhere'}}>{p.manualReference||p.providerRef||'—'}</td><td>{day(p.createdAt)}</td>
    <td>{p.store?.paymentPendingSince?(()=>{const until=new Date(p.store.paymentPendingSince).getTime()+7*86400_000;
     /* A date already past read as if the store were still Live
        while pending — mark it passed. */
     return day(new Date(until).toISOString())+(until<Date.now()?' — passed':'');})():'—'}</td>
    <td style={{whiteSpace:'nowrap'}}>
     {p.provider==='stripe'
      ?<button className="btn small" style={{minHeight:44}} disabled={!!busy} aria-label={`Verify ${p.planId} payment of ${fmt(p.amountMinor,p.currency)} from ${p.store?.name||'store'}, reference ${p.manualReference||p.providerRef||'none'}, sent ${dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('verify',`the ${p.planId} payment of ${fmt(p.amountMinor,p.currency)} from ${p.store?.name||'this store'} (reference ${p.manualReference||p.providerRef||'none'}, sent ${dayTime(p.createdAt)})`);if(password)act({action:'verify',paymentId:p.id,password},'verify-'+p.id)}}>{busy==='verify-'+p.id?'Verifying…':'Verify'}</button>
      :<span className="muted">Old manual payment — cannot verify here</span>}{' '}
     <button className="btn small secondary" style={{minHeight:44}} disabled={!!busy} aria-label={`Reject ${p.planId} payment of ${fmt(p.amountMinor,p.currency)} from ${p.store?.name||'store'}, reference ${p.manualReference||p.providerRef||'none'}, sent ${dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('reject',`the ${p.planId} payment of ${fmt(p.amountMinor,p.currency)} from ${p.store?.name||'this store'} (reference ${p.manualReference||p.providerRef||'none'}, sent ${dayTime(p.createdAt)})`);if(password)act({action:'reject',paymentId:p.id,password},'reject-'+p.id)}}>{busy==='reject-'+p.id?'Rejecting…':'Reject'}</button>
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
   <tbody>{d.trial.length===0&&<tr><td colSpan={4} className="muted">No stores yet.</td></tr>}{d.trial.map((s:any)=><tr key={s.id}><td style={{overflowWrap:'anywhere'}}><b>{s.name}</b> <span className="muted">/s/{s.slug}</span></td>
    <td style={{textTransform:'capitalize'}}>{s.plan}</td>
    <td><span className="pill">{s.level==='full'?'Live':s.level==='grace'?'Grace':s.level==='paused'?'Paused':plain(s.level)}</span></td>
    {/* Negative days ("-2 grace") read as a bug, not a state. */}
    <td>{s.level==='grace'?`${Math.max(Number(s.graceDaysLeft)||0,0)} grace`:s.daysLeft==null?'—':Math.max(Number(s.daysLeft)||0,0)}</td></tr>)}</tbody></table></div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {d.invoices.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Number</th><th>Store</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
   <tbody>{d.invoices.map((i:any)=><tr key={i.id}><td><a style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44}} aria-label={`View invoice ${i.number}, ${i.store?.name||'store'}, ${i.planId} plan, ${fmt(i.amountMinor,i.currency)}, ${day(i.periodStartsAt)} to ${day(i.periodEndsAt)}`} href={`/owner/billing/invoice/${encodeURIComponent(i.id)}`}>{i.number}</a></td><td style={{overflowWrap:'anywhere'}}>{i.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{i.planId}</td><td>{fmt(i.amountMinor,i.currency)}</td>
    <td>{day(i.periodStartsAt)} – {day(i.periodEndsAt)}</td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Payments</h2>
  {!d.payments?.length?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Store</th><th>Plan</th><th>Amount</th><th>Provider</th><th>Status</th></tr></thead>
   <tbody>{d.payments.map((p:any)=><tr key={p.id}><td>{day(p.createdAt)}</td><td style={{overflowWrap:'anywhere'}}>{p.store?.name}</td>
    <td style={{textTransform:'capitalize'}}>{p.planId}</td>
    <td>{fmt(p.amountMinor,p.currency)}{p.refundedMinor?` (−${fmt(p.refundedMinor,p.currency)})`:''}</td>
    <td>{providerLabel(p.provider)}</td>
    <td><span className="pill">{plain(p.status)}</span></td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Audit</h2>
  {d.audit.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
   <tbody>{d.audit.map((a:any)=><tr key={a.id}><td>{day(a.createdAt)}</td><td>{plain(a.action)}</td><td>{plain(a.actorType)}</td></tr>)}</tbody></table></div>}
 </div>;
}
