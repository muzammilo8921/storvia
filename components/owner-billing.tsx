'use client';
import {useEffect,useRef,useState} from 'react';
import {formatMoney} from '@/lib/markets';
import {usePrompt} from './modal-drawer';
import {toast} from './toast';import {humanError,NETWORK_ERROR} from '@/lib/human-status';
/* Wrong-type fields crashed owner billing ERROR 500 (next44). */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
/* " VERIFIED " / " Stripe " printed raw and a Stripe payment read
   "Old manual payment — cannot verify here" with no Verify button
   (next49 probe) — trim/case-normalise like the invoice. */
const plain=(s:any)=>(txt(s).trim()||'—').replace(/_/g,' ').toLowerCase().replace(/^\w/,c=>c.toUpperCase());
const providerLabel=(s:any)=>txt(s).trim().toLowerCase()==='stripe'?'Card (Stripe)':plain(s);
/* formatMoney throws on a non-finite amount: one pending/invoice row
   with a missing amountMinor crashed the whole owner billing page.
   Show — for that row instead. */
/* currency:{} invented "Rs" here though seller list/invoice got
   the guard in next49/54 (next55 probe) — only a real code names
   money. Default PKR only when the field is absent. */
const fmt=(m:number,c:any='PKR')=>Number.isFinite(m)&&m>=0
 &&typeof c==='string'&&c.trim()?formatMoney(m,c.trim()):'—'; // currency-exponent aware, not /100
const statusLabel=(v:any)=>{const k=txt(v).trim().toLowerCase();
 return k==='verified'?'Paid':k==='refunded'?'Refunded'
 :k==='partially_refunded'?'Partially refunded':k==='pending'?'Confirming':plain(v)};
/* Bogus dates rendered "Invalid Date" in every table; two pending
   payments sent the same day (same store/plan/amount, no reference)
   had identical Verify/Reject labels — aria/prompt carry seconds. */
const day=(d:any)=>{if(d==null||d===''||d===0||typeof d==='object'||typeof d==='boolean')return 'date unknown';
 const x=new Date(d);return isNaN(x.getTime())||x.getUTCFullYear()<2000||x.getTime()>Date.now()+366*86400_000?'date unknown' /* 9999 dates as fact (next49) */
 :x.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});};
const dayTime=(d:any)=>{if(d==null||d===''||d===0||typeof d==='object'||typeof d==='boolean')return 'date unknown';
 const x=new Date(d);return isNaN(x.getTime())||x.getUTCFullYear()<2000||x.getTime()>Date.now()+366*86400_000?'date unknown'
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
  /* Null entries inside a list crashed on p.id/i.id (next43). */
  /* 200 {ok:false} / a bare array defaulted every list to empty:
     "No plan payment is waiting" though the load had failed
     (next47 probe). A failed load must read as failed. */
  .then((j:any)=>{if(!j||typeof j!=='object'||Array.isArray(j)||j.ok===false
     ||!Array.isArray(j.pending)
     /* A list arriving wrong-type (invoices:{}) defaulted to empty:
        "None yet" though the load was corrupt (next48 probe). */
     ||['providers','trial','invoices','payments','audit'].some(k=>k in j&&!Array.isArray(j[k])))
     throw new Error('bad billing payload');
   /* Duplicate ids rendered duplicate rows acting on one payment. */
   const arr=(v:any)=>{const seen=new Set<string>();
    return Array.isArray(v)?v.filter((x:any)=>x&&typeof x==='object'
     &&((typeof x.id!=='string'&&typeof x.id!=='number')||!String(x.id)
      ||(!seen.has(String(x.id))&&!!seen.add(String(x.id))))):[];};
   /* Same invoice number under two ids rendered two INV-1 rows
      (next55 probe; seller list fixed next54) — first per number. */
   const seenNum=new Set<string>();
   const invoices=arr(j?.invoices).filter((i:any)=>{const n=txt(i.number).trim().toLowerCase();
    return !n||(!seenNum.has(n)&&!!seenNum.add(n));});
   /* Duplicate provider ids: arr() kept the first (not connected)
      Stripe row and dropped the connected one (next55 probe) —
      connected rows win the dedupe. */
   const isConn=(x:any)=>x?.connected===true||x?.connected===1
    ||(typeof x?.connected==='string'&&['true','1'].includes(x.connected.trim().toLowerCase()));
   const providers=arr(Array.isArray(j?.providers)
    ?[...j.providers].sort((a:any,b:any)=>Number(isConn(b))-Number(isConn(a))):j?.providers);
   setD({pending:arr(j?.pending),providers,trial:arr(j?.trial),
    invoices,payments:arr(j?.payments),audit:arr(j?.audit)});return true;})
  .catch(()=>{setLoadErr(true);return false;})};
 useEffect(()=>{load()},[]);
 async function act(body:any,key:string){
  setBusy(key);setMsg('');setMsgErr(false);
  try{const r=await fetch('/api/owner/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));
   /* 200 {ok:false} read "Saved." and reloaded as if verified
      (next46 probe, same shape as seller billing). */
   const ok=r.ok&&j?.ok!==false;
   const text=ok?(txt(j.message)||'Saved.'):humanError({status:r.status,server:txt(j.error)||undefined,action:'That change',dataSafe:'Nothing was changed.'});
   /* Error banner was role=status (polite) — a failed Verify/
      Reject could be missed; errors are alerts (billing-actions
      already fixed this way). */
   setMsg(text);setMsgErr(!ok);
   if(!ok)setTimeout(()=>pendingHeadRef.current?.focus(),80);
   /* Said once in the banner above the pending table (focus lands
      on its heading below) — a toast repeating it was two results. */
   if(ok){const reloaded=await load();
    if(!reloaded){setMsg(text+' The list could not refresh — it may be out of date. Reload before acting on a row again.');setMsgErr(true);}
    /* The verified/rejected row unmounts under focus: land on the
       Pending heading (with its new count), not <body>. */
    setTimeout(()=>pendingHeadRef.current?.focus(),80);}}
  catch{setMsg(NETWORK_ERROR('That change'));setMsgErr(true);
   setTimeout(()=>pendingHeadRef.current?.focus(),80);}
  setBusy('');
 }
 if(!d)return loadErr?<div className="error" role="alert">Billing could not load — nothing was changed. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={load}>Try again</button></div>:<p className="muted">Loading…</p>;
 return <div>
  {msg&&<p className="card" role={msgErr?'alert':'status'}>{msg}</p>}
  <h2 ref={pendingHeadRef} tabIndex={-1}>Pending plan payments ({d.pending.length})</h2>
  {d.pending.length===0?<p className="muted">No plan payment is waiting for checking. New ones appear here.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Store</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Since</th><th>Live while pending until</th><th></th></tr></thead>
   <tbody>{d.pending.map((p:any,pi:number)=><tr key={txt(p.id)||pi}>
    <td style={{overflowWrap:'anywhere'}}><b>{txt(p.store?.name,'Store')}</b><br/><span className="muted">{txt(p.store?.slug).trim()?`/s/${txt(p.store.slug).trim()} · `:''}{txt(p.store?.owner?.email)}</span></td>
    <td style={{textTransform:'capitalize'}}>{txt(p.planId).trim()||'Plan'}</td><td>{fmt(p.amountMinor,p.currency)}</td>
    <td style={{overflowWrap:'anywhere'}}>{txt(p.manualReference)||txt(p.providerRef)||'—'}</td><td>{day(p.createdAt)}</td>
    {/* paymentPendingSince:true became "8 Jan 1970 — passed"
        (next46 probe): only real date values count, like day(). */}
    <td>{(typeof p.store?.paymentPendingSince==='string'||(typeof p.store?.paymentPendingSince==='number'&&p.store.paymentPendingSince>0))&&!isNaN(new Date(p.store.paymentPendingSince).getTime())&&new Date(p.store.paymentPendingSince).getUTCFullYear()>=2000&&new Date(p.store.paymentPendingSince).getTime()<=Date.now()+366*86400_000?(()=>{const until=new Date(p.store.paymentPendingSince).getTime()+7*86400_000;
     /* A date already past read as if the store were still Live
        while pending — mark it passed. */
     return day(new Date(until).toISOString())+(until<Date.now()?' — passed':'');})():'—'}</td>
    <td style={{whiteSpace:'nowrap'}}>
     {/* Id-less/object-id row: Verify/Reject sent paymentId
         undefined/{...} after a password prompt (next47 probe). */}
     {!((typeof p.id==='string'||typeof p.id==='number')&&String(p.id))
      ?<span className="muted">Payment id missing — cannot act here</span>
      :<>{txt(p.provider).trim().toLowerCase()==='stripe'
      ?<button className="btn small" style={{minHeight:44}} disabled={!!busy} aria-label={`Verify ${txt(p.planId,'plan')} payment of ${fmt(p.amountMinor,p.currency)} from ${txt(p.store?.name)||'store'}, reference ${txt(p.manualReference)||txt(p.providerRef)||'none'}, sent ${dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('verify',`the ${txt(p.planId,'plan')} payment of ${fmt(p.amountMinor,p.currency)} from ${txt(p.store?.name)||'this store'} (reference ${txt(p.manualReference)||txt(p.providerRef)||'none'}, sent ${dayTime(p.createdAt)})`);if(password)act({action:'verify',paymentId:p.id,password},'verify-'+p.id)}}>{busy==='verify-'+p.id?'Verifying…':'Verify'}</button>
      :<span className="muted">Old manual payment — cannot verify here</span>}{' '}
     <button className="btn small secondary" style={{minHeight:44}} disabled={!!busy} aria-label={`Reject ${txt(p.planId,'plan')} payment of ${fmt(p.amountMinor,p.currency)} from ${txt(p.store?.name)||'store'}, reference ${txt(p.manualReference)||txt(p.providerRef)||'none'}, sent ${dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('reject',`the ${txt(p.planId,'plan')} payment of ${fmt(p.amountMinor,p.currency)} from ${txt(p.store?.name)||'this store'} (reference ${txt(p.manualReference)||txt(p.providerRef)||'none'}, sent ${dayTime(p.createdAt)})`);if(password)act({action:'reject',paymentId:p.id,password},'reject-'+p.id)}}>{busy==='reject-'+p.id?'Rejecting…':'Reject'}</button></>}
    </td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Stripe</h2>
  {(()=>{const isConn=(p:any)=>p?.connected===true||p?.connected===1||(typeof p?.connected==='string'&&['true','1'].includes(p.connected.trim().toLowerCase()));
   /* Duplicate Stripe rows: first (not connected) hid the connected
      second row and read "Not set" (next55 probe). */
   const stripeRows=(d.providers||[]).filter((p:any)=>txt(p.id).trim().toLowerCase()==='stripe');
   const s=stripeRows.find(isConn)||stripeRows[0]; /* " Stripe " missed: read Not set (next50) */
   const conn=isConn(s);return <div className="card" style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',width:'100%',boxSizing:'border-box'}}>
   {/* connected:"false" is truthy — read "Keys saved
       ([object Object])" though nothing was saved (next46). */}
   <span><b>Stripe</b> <span className="pill">{conn?`Keys saved · Not tested (${txt(s.source).trim()||'saved'}${txt(s.mode).trim().toLowerCase()==='test'?' · test':''})`:'Not set'}</span>
   <span className="muted" style={{display:'block',fontSize:13,marginTop:4}}>Plan payment is card (Stripe) only. No Pakistan bank or wallet method is connected for buying a plan. Sellers' own checkout methods live in their panel.</span></span>
   <a className="btn small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href="/owner/settings?tab=payments">{conn?'Stripe settings':'Add Stripe keys'}</a>
  </div>})()}
  <h2 style={{marginTop:28}}>Stores — trial &amp; plan</h2>
  <div className="card" style={{overflowX:'visible'}}><table className="table">
   <thead><tr><th>Store</th><th>Plan</th><th>Status</th><th>Days left</th></tr></thead>
   <tbody>{d.trial.length===0&&<tr><td colSpan={4} className="muted">No stores yet.</td></tr>}{d.trial.map((s:any,si:number)=><tr key={txt(s.id)||si}><td style={{overflowWrap:'anywhere'}}><b>{txt(s.name,'Store')}</b>{txt(s.slug).trim()&&<span className="muted"> /s/{txt(s.slug).trim()}</span>}</td>
    <td style={{textTransform:'capitalize'}}>{txt(s.plan).trim()||'Plan'}</td>
    <td><span className="pill">{(()=>{const lv=txt(s.level).trim().toLowerCase();return lv==='full'?'Live':lv==='grace'?'Grace':lv==='paused'?'Paused':plain(s.level)})()}</span></td>
    {/* Negative days ("-2 grace") read as a bug, not a state. */}
    {/* Fractional daysLeft printed "2.7" (next46 probe). */}
    {/* daysLeft:true printed "1" (Number(true)) — booleans are not counts. */}
    <td>{(()=>{const num=(v:any)=>typeof v==='boolean'||v==null||v===''||typeof v==='object'?NaN:Number(v);
     return txt(s.level).trim().toLowerCase()==='grace'? /* " Grace " showed trial days, not grace days (next50) */(Number.isFinite(num(s.graceDaysLeft))?`${Math.max(Math.round(num(s.graceDaysLeft)),0)} grace`:'—'):!Number.isFinite(num(s.daysLeft))?'—':Math.max(Math.round(num(s.daysLeft)),0);})()}</td></tr>)}</tbody></table></div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {d.invoices.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Number</th><th>Store</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
   <tbody>{d.invoices.map((i:any,ix:number)=><tr key={txt(i.id)||ix}><td>{/* Object id linked to invoice/[object Object]. */}
    {(typeof i.id==='string'||typeof i.id==='number')&&String(i.id)
     ?<a style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44}} aria-label={`View invoice ${txt(i.number,'invoice')}, ${txt(i.store?.name)||'store'}, ${txt(i.planId)} plan, ${fmt(i.amountMinor,i.currency)}, ${day(i.periodStartsAt)} to ${day(i.periodEndsAt)}`} href={`/owner/billing/invoice/${encodeURIComponent(i.id)}`}>{txt(i.number,'Invoice')}</a>
     :txt(i.number,'Invoice')}</td><td style={{overflowWrap:'anywhere'}}>{txt(i.store?.name,'Store')}</td>
    <td style={{textTransform:'capitalize'}}>{txt(i.planId).trim()||'Plan'}</td><td>{fmt(i.amountMinor,i.currency)}</td>
    <td>{day(i.periodStartsAt)} – {day(i.periodEndsAt)}</td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Payments</h2>
  {!d.payments?.length?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Store</th><th>Plan</th><th>Amount</th><th>Provider</th><th>Status</th></tr></thead>
   <tbody>{d.payments.map((p:any,pi2:number)=><tr key={txt(p.id)||pi2}><td>{day(p.createdAt)}</td><td style={{overflowWrap:'anywhere'}}>{txt(p.store?.name,'Store')}</td>
    <td style={{textTransform:'capitalize'}}>{txt(p.planId).trim()||'Plan'}</td>
    {/* Refund above the payment printed "(−Rs 2,000)" on a
        Rs 1,499 payment (next46 probe) — unknown, not money. */}
    {/* Negative/non-numeric refund was silently dropped, so the
        payment read as fully kept (next55 probe). Unknown = said. */}
    <td>{fmt(p.amountMinor,p.currency)}{p.refundedMinor!=null&&p.refundedMinor!==0
      ?(Number.isFinite(p.refundedMinor)&&p.refundedMinor>0
        &&!(Number.isFinite(p.amountMinor)&&p.refundedMinor>p.amountMinor)
        ?` (−${fmt(p.refundedMinor,p.currency)})`:' (refund unknown)'):''}</td>
    <td>{providerLabel(p.provider)}</td>
    <td><span className="pill">{statusLabel(p.status)}</span></td></tr>)}</tbody></table></div>}
  <h2 style={{marginTop:28}}>Audit</h2>
  {d.audit.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
   <tbody>{d.audit.map((a:any,ai:number)=><tr key={txt(a.id)||ai}><td>{day(a.createdAt)}</td><td>{plain(a.action)}</td><td>{plain(a.actorType)}</td></tr>)}</tbody></table></div>}
 </div>;
}
