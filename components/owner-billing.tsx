'use client';
import {useEffect,useRef,useState} from 'react';
import {timedFetch} from '@/lib/timed-fetch';
import {formatMoney} from '@/lib/markets';
import {isValidCurrency} from '@/lib/countries';
import {usePrompt} from './modal-drawer';
import {toast} from './toast';import {humanError} from '@/lib/human-status';
import {matchSearch} from '@/lib/text-fold';
/* Wrong-type fields crashed owner billing ERROR 500 (next44). */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
/* " VERIFIED " / " Stripe " printed raw and a Stripe payment read
   "Old manual payment — cannot verify here" with no Verify button
   (next49 probe) — trim/case-normalise like the invoice. */
const plain=(s:any)=>(txt(s).trim()||'—').replace(/_/g,' ').toLowerCase().replace(/^\w/,c=>c.toUpperCase());
/* Corrupt provider printed an invented method (next60, invoice
   twin) — known providers only, else unknown. */
const providerLabel=(s:any)=>({stripe:'Card (Stripe)',safepay:'Safepay',payfast:'PayFast',
 bank_transfer:'Bank transfer',manual:'Manual payment'} as Record<string,string>)
 [txt(s).trim().toLowerCase()]||'—';
/* formatMoney throws on a non-finite amount: one pending/invoice row
   with a missing amountMinor crashed the whole owner billing page.
   Show — for that row instead. */
/* currency:{} invented "Rs" here though seller list/invoice got
   the guard in next49/54 (next55 probe) — only a real code names
   money. Default PKR only when the field is absent. */
/* Currency "XX" read Paid beside "XX 1499.00"; a pending row with
   no currency invented "Rs 3,499" (next69 probe, seller twin). */
const fmt=(m:number,c:any)=>Number.isInteger(m)&&m>=0&&m<=1000000000
 &&typeof c==='string'&&isValidCurrency(c)?formatMoney(m,c.trim()):'—'; // >Rs 10,000,000 plan money is corrupt (next72, seller twin) // currency-exponent aware, not /100
/* Corrupt labels printed as fact (next65 probe): plan
   "Enterprise_gold_plan", status "Paid In Full Now", level
   "Super Live Forever", 200-char store/email/ref/invoice/source.
   Known values only; text capped like the seller list (next64). */
const cap=(v:any,n:number,fb='')=>txt(v,fb).trim().slice(0,n)||fb;
const planLabel=(v:any)=>{const k=txt(v).trim().toLowerCase();
 return k==='growth'?'Growth':k==='pro'?'Pro':'Plan';};
const statusLabel=(v:any,amountMinor?:number,refundedMinor?:number,currency?:string):string=>{const k=txt(v).trim().toLowerCase();
 if(currency!==undefined&&!isValidCurrency(typeof currency==='string'?currency:''))return 'Status unknown';
 /* "paid" + full refund read Paid (next66 probe, seller twin). */
 /* Negative refund / refund on Rs 0 read Paid beside
    "(refund unknown)" (next67 probe, seller twin). */
 if(refundedMinor!=null&&refundedMinor!==0
  &&(!Number.isFinite(refundedMinor)||(refundedMinor as number)<0
   ||!Number.isFinite(amountMinor)||(amountMinor as number)<=0))
  return 'Status unknown';
 /* Amount corrupt (negative/string/fractional) read Paid beside
    "—" (next68 probe, seller twin) — unknown money, unknown status. */
 if(amountMinor!=null&&(!Number.isInteger(amountMinor)||(amountMinor as number)<0
  ||(amountMinor as number)>1000000000))
  return 'Status unknown';
 /* Amount missing/Rs 0 read "Paid" beside "—" (next74 probe,
    seller twin) — unknown money, unknown status. */
 if(amountMinor==null||amountMinor===0)return 'Status unknown';
 if(refundedMinor!=null&&!Number.isInteger(refundedMinor))
  return 'Status unknown';
 /* Refund above the payment read "Refunded" beside
    "(refund unknown)" (next70 probe, seller twin). */
 if(Number.isFinite(amountMinor)&&Number.isFinite(refundedMinor)
  &&(amountMinor as number)>0&&(refundedMinor as number)>(amountMinor as number))
  return 'Status unknown';
 if(Number.isFinite(amountMinor)&&Number.isFinite(refundedMinor)
  &&(amountMinor as number)>0&&(refundedMinor as number)>0)
  return (refundedMinor as number)>=(amountMinor as number)?'Refunded'
   :(k==='paid'||k==='verified')?'Partially refunded':statusLabel(v);
 return k==='verified'||k==='paid'?'Paid':k==='refunded'?'Refunded'
 :k==='partially_refunded'?'Partially refunded'
 :k==='pending'||k==='confirming'?'Confirming'
 :['failed','cancelled','canceled','expired','disputed'].includes(k)
 ?k.replace(/^\w/,c=>c.toUpperCase()):'Status unknown';};
const periodLabel=(a:any,b:any)=>{const x=new Date(a),y=new Date(b);
 /* Period starting next year printed as fact (next71 probe,
    seller twin): a period that has not started is unknown. */
 return day(a)==='date unknown'||day(b)==='date unknown'||y<x
  ||x.getTime()>Date.now()+86400_000
  /* ~360-day period printed as fact (next72 probe, seller twin):
     a monthly plan period cannot run a year. */
  ||y.getTime()-x.getTime()>62*86400_000
  ?'—':`${day(a)} – ${day(b)}`;};
/* Events that already happened (pending since, payment, audit)
   dated next year printed as fact (next71 probe): day() allows
   +366d for period ends / pending-until, not for the past. */
const dayPast=(d:any)=>{const x=new Date(d);
 return day(d)==='date unknown'||x.getTime()>Date.now()+86400_000
  ?'date unknown':day(d);};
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
 /* Server sends up to 100 pending + 200 trial + 50 invoices/
    payments/audit: all rendered as one 450-row wall (next82
    probe). First 20 per list, Show all per list. */
 const [showAll,setShowAll]=useState<Record<string,boolean>>({});
 const [pendingQ,setPendingQ]=useState('');
 const capList=(key:string,list:any[])=>showAll[key]?list:list.slice(0,20);
 const moreBtn=(key:string,list:any[])=>list.length>20&&<button type="button" className="btn small secondary" style={{minHeight:44,marginTop:8}} aria-expanded={!!showAll[key]} aria-label={`${showAll[key]?'Show fewer':'Show all'} ${list.length} ${key}`} onClick={()=>setShowAll(v=>({...v,[key]:!v[key]}))}>{showAll[key]?`Show fewer (${list.length} total)`:`Show all ${list.length}`}</button>;
 const [loadErr,setLoadErr]=useState(0); /* HTTP status, 0=none */
 /* A partial payload (one list missing) crashed the whole page on
    d.pending.length — default every list instead. */
 /* Return the promise + report success: act() awaited load() but
    load returned undefined, so focus moved before the reload, and
    a failed reload after a Verify left the stale row tappable
    (loadErr only renders when nothing loaded yet) — a second tap
    could Verify the same payment again. */
 /* Out-of-order loads: a slow earlier list landing after a newer
    one resurrects a verified/rejected payment as a tappable row
    (next85 stale-load class). Only the latest load may land; a
    superseded load reports null so callers warn, never claim. */
 const loadSeqRef=useRef(0);
 const load=():Promise<string[]|null>=>{const seq=++loadSeqRef.current;
  setLoadErr(0);return timedFetch('/api/owner/billing').then(r=>r.ok?r.json():Promise.reject(Object.assign(new Error('load'),{status:r.status})))
  /* Missing lists defaulted, but a list arriving as a non-array
     (object/string) still crashed the page on .length/.map. */
  /* Null entries inside a list crashed on p.id/i.id (next43). */
  /* 200 {ok:false} / a bare array defaulted every list to empty:
     "No plan payment is waiting" though the load had failed
     (next47 probe). A failed load must read as failed. */
  /* GET has no ok field; a present ok:"false" still loaded empty
     lists as fact — "No plan payment is waiting" (next62 probe). */
  .then((j:any)=>{if(!j||typeof j!=='object'||Array.isArray(j)||('ok' in j&&j.ok!==true)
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
   const pendingRows=arr(j?.pending);
   if(seq!==loadSeqRef.current)return null;
   setD({pending:pendingRows,providers,trial:arr(j?.trial),
    invoices,payments:arr(j?.payments),audit:arr(j?.audit)});
   return pendingRows.map((p:any)=>String(p.id));})
  .catch((e:any)=>{if(seq===loadSeqRef.current)setLoadErr(Number(e?.status)||-1);return null;})};
 useEffect(()=>{load()},[]);
 const actingRef=useRef(false);
 /* Stale tab (next95 probe): owner leaves Pending open, returns
    hours later — already-verified payments still sat tappable
    (Verify again / Reject a paid plan); nothing refetched. On
    return after a minute away (or bfcache restore) reload,
    unless a Verify/Reject/password prompt is in flight. */
 const hiddenAtRef=useRef(0);
 useEffect(()=>{const onVis=()=>{if(document.hidden){hiddenAtRef.current=Date.now();return;}
   const away=hiddenAtRef.current&&Date.now()-hiddenAtRef.current>60000;
   hiddenAtRef.current=0;
   if(away&&!actingRef.current&&!askingRef.current)load();};
  const onShow=(e:PageTransitionEvent)=>{if(e.persisted
   &&!actingRef.current&&!askingRef.current)load();};
  document.addEventListener('visibilitychange',onVis);
  window.addEventListener('pageshow',onShow);
  return()=>{document.removeEventListener('visibilitychange',onVis);
   window.removeEventListener('pageshow',onShow);};},[]);
 async function act(body:any,key:string){
  /* busy is state: a same-tick double act (Verify + Reject sweep)
     ran twice before buttons disabled (next85 double-tap class). */
  if(actingRef.current)return;actingRef.current=true;
  try{await actInner(body,key);}finally{actingRef.current=false;}
 }
 async function actInner(body:any,key:string){
  setBusy(key);setMsg('');setMsgErr(false);
  try{const r=await timedFetch('/api/owner/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));
   /* 200 {ok:false} read "Saved." and reloaded as if verified
      (next46 probe, same shape as seller billing). */
   /* ok:"false" read as Verified under an invented 300-char
      message (next62 probe). Real boolean ok; own words per
      action (disconnect neutral — server env may stay connected,
      the Stripe row below shows the current state). */
   /* Echo naming another action/payment or still pending read
      "Verified. Plan active." once the row left the list
      (next72 probe) — present-but-mismatched identity/status
      is unconfirmed, like seller billing (next71). The API
      returns none of these fields today. */
   /* Echo identity/status right but plan/amount/currency/provider
      naming Pro Rs 1 in USD via JazzCash read "Verified. Plan
      active." for a Growth Stripe payment (next74 probe) —
      present money fields must match the pending row. */
   const pendRow=(d?.pending||[]).find((p:any)=>String(p.id)===String(body?.paymentId??''));
   const echoMoneyBad=!!pendRow&&(
    (j?.planId!=null&&txt(j.planId).trim().toLowerCase()!==txt(pendRow.planId).trim().toLowerCase())
    ||(j?.amountMinor!=null&&j.amountMinor!==pendRow.amountMinor)
    ||(j?.currency!=null&&txt(j.currency).trim().toUpperCase()!==txt(pendRow.currency).trim().toUpperCase())
    ||(j?.provider!=null&&txt(j.provider).trim().toLowerCase()!==txt(pendRow.provider).trim().toLowerCase())
    /* Alias money slipped past: reject echo plan_id:"pro" +
       amount:1 + currencyCode:"USD" + providerId:"jazzcash"
       read "Rejected." for a Growth Stripe payment (next79
       probe) — present aliases must match the pending row. */
    ||(j?.plan_id!=null&&txt(j.plan_id).trim().toLowerCase()!==txt(pendRow.planId).trim().toLowerCase())
    ||(['amount','price'].some(k=>j?.[k]!=null
     &&j[k]!==pendRow.amountMinor/100))
    ||(['currencyCode','currency_code'].some(k=>j?.[k]!=null
     &&txt(j[k]).trim().toUpperCase()!==txt(pendRow.currency).trim().toUpperCase()))
    ||(j?.providerId!=null&&txt(j.providerId).trim().toLowerCase()!==txt(pendRow.provider).trim().toLowerCase())
    /* provider_id:"jazzcash" + plan_key:"pro" +
       amount_minor:100 + trial:true read "Verified. Plan
       active." for a Growth Stripe payment (next81 probe). */
    ||(j?.provider_id!=null&&txt(j.provider_id).trim().toLowerCase()!==txt(pendRow.provider).trim().toLowerCase())
    ||(j?.plan_key!=null&&txt(j.plan_key).trim().toLowerCase()!==txt(pendRow.planId).trim().toLowerCase())
    ||(j?.amount_minor!=null&&j.amount_minor!==pendRow.amountMinor)
    ||(['trial','isTrial'].some(k=>j?.[k]!=null&&j[k]!==false)));
   const echoBad=echoMoneyBad||(j?.action!=null&&(typeof j.action!=='string'
     ||j.action.trim().toLowerCase()!==String(body?.action||'').toLowerCase()))
    ||(j?.paymentId!=null&&String(j.paymentId)!==String(body?.paymentId??''))
    ||(j?.pending!=null&&j.pending!==false)
    ||(j?.status!=null&&(typeof j.status!=='string'
     ||['pending','confirming','failed','expired','disputed'].includes(j.status.trim().toLowerCase())
     /* Reject echo status "verified" read "Rejected." (next73
        probe) — present status must match the action taken. */
     ||(body?.action==='verify'&&!['verified','paid','active'].includes(j.status.trim().toLowerCase()))
     ||(body?.action==='reject'&&!['rejected','cancelled','canceled'].includes(j.status.trim().toLowerCase())))
    /* Status verified but planStatus:"trialing" / planActive:false
       / another storeId read "Verified. Plan active." though no
       paid plan stood behind it (next78 probe). */
    ||(j?.planStatus!=null&&(typeof j.planStatus!=='string'
     ||(body?.action==='verify'&&j.planStatus.trim().toLowerCase()!=='active')
     /* Reject echo planStatus:"active" + planActive:true read
        "Rejected." though the plan stood active (next79). */
     ||(body?.action==='reject'&&j.planStatus.trim().toLowerCase()==='active')))
    ||(j?.planActive!=null&&(body?.action==='reject'
     ?j.planActive!==false:j.planActive!==true))
    ||(j?.storeId!=null&&!!pendRow?.store?.id
     &&String(j.storeId)!==String(pendRow.store.id))
    /* Alias echo payment_id/store_id naming others +
       subscriptionStatus:"trialing" + planName:"Pro" read
       "Verified. Plan active." for a Growth payment (next80
       probe) — present aliases must match this row/action. */
    ||(j?.payment_id!=null&&String(j.payment_id)!==String(body?.paymentId??''))
    ||(j?.store_id!=null&&!!pendRow?.store?.id
     &&String(j.store_id)!==String(pendRow.store.id))
    ||(['planName','plan_name'].some(k=>j?.[k]!=null&&!!pendRow
     &&txt(j[k]).trim().toLowerCase()!==txt(pendRow.planId).trim().toLowerCase()))
    ||(j?.subscriptionStatus!=null&&(typeof j.subscriptionStatus!=='string'
     ||(body?.action==='verify'&&j.subscriptionStatus.trim().toLowerCase()!=='active')
     ||(body?.action==='reject'&&j.subscriptionStatus.trim().toLowerCase()==='active'))));
   const ok=r.ok&&j?.ok===true&&!echoBad;
   const ownMsg=({verify:'Verified. Plan active.',reject:'Rejected.',connect:'Connected.',
    test:'Stripe test passed.',disconnect:'Saved — check the Stripe row below for its current state.'} as Record<string,string>)[body?.action]||'Saved.';
   /* Session/password/rate-limit (next96 probe): humanError read
      401 wrong-password and 403 expired-session both as "needs
      the store owner/admin" (the owner IS the owner), and 429 as
      "Try again later. ... Try again in a moment." Name each. */
   const text=ok?ownMsg:echoBad&&r.ok&&j?.ok===true
    ?'That change could not be confirmed — reload and check before acting on it again.'
    :r.status===401?'Password was not accepted — nothing was changed. Try again and re-enter your owner password.'
    :r.status===403?'Session expired — nothing was changed. Sign in again, then retry.'
    :r.status===429?'Too many tries — nothing was changed. Wait a few minutes, then retry.'
    :humanError({status:r.status,server:txt(j?.error).trim().slice(0,200)||undefined,action:'That change',dataSafe:'Nothing was changed.'});
   /* Error banner was role=status (polite) — a failed Verify/
      Reject could be missed; errors are alerts (billing-actions
      already fixed this way). */
   setMsg(text);setMsgErr(!ok);
   if(!ok)setTimeout(()=>pendingHeadRef.current?.focus(),80);
   /* Said once in the banner above the pending table (focus lands
      on its heading below) — a toast repeating it was two results. */
   if(ok){const pendingIds=await load();
    if(!pendingIds){setMsg(text+' The list could not refresh — it may be out of date. Reload before acting on a row again.');setMsgErr(true);}
    /* Verify ok + reload still listing the same payment read
       "Verified. Plan active." over a tappable Verify row —
       a second tap verifies twice (next63 probe). */
    else if((body?.action==='verify'||body?.action==='reject')
     &&pendingIds.includes(String(body.paymentId))){
     setMsg('That change could not be confirmed — the payment is still waiting below. Reload and check before acting on it again.');
     setMsgErr(true);}
    /* The verified/rejected row unmounts under focus: land on the
       Pending heading (with its new count), not <body>. */
    setTimeout(()=>pendingHeadRef.current?.focus(),80);}}
  catch{setMsg('Connection lost — that change could not be confirmed. Reload and check before acting on it again.');setMsgErr(true);
   setTimeout(()=>pendingHeadRef.current?.focus(),80);}
  setBusy('');
 }
 /* 403 on load = session gone (next96 probe): "Try again" looped
    forever with no way back in. Offer sign-in instead. */
 if(!d)return loadErr?<div className="error" role="alert">{loadErr===403
   ?<>Session expired — billing could not load and nothing was changed. <a className="btn small secondary" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href="/owner-login">Sign in again</a></>
   :<>Billing could not load — nothing was changed. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={load}>Try again</button></>}</div>:<p className="muted">Loading…</p>;
 return <div dir="ltr">
  {msg&&<p className="card" role={msgErr?'alert':'status'}>{msg}</p>}
  <h2 ref={pendingHeadRef} tabIndex={-1}>Pending plan payments ({d.pending.length})</h2>
  {/* 25+ pending rows, first 20 shown, no way to find one by
      reference/store but Show-all + eyeballing (next90 probe). */}
  {d.pending.length>0&&<div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'center',margin:'0 0 10px'}}>
   <input className="input" type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search"
    style={{maxWidth:'min(340px,100%)',flex:'1 1 220px',minWidth:0,minHeight:48}}
    aria-label="Search pending payments" placeholder="Reference, store, email or plan"
    value={pendingQ} onChange={e=>setPendingQ(e.target.value)}/>
   {pendingQ.trim()&&<span className="muted" role="status">Showing {d.pending.filter((p:any)=>matchSearch(`${txt(p.store?.name)} ${txt(p.store?.slug)} ${txt(p.store?.owner?.email)} ${txt(p.manualReference)} ${txt(p.providerRef)} ${txt(p.planId)}`,pendingQ)).length} of {d.pending.length}</span>}
  </div>}
  {d.pending.length===0?<p className="muted">No plan payment is waiting for checking. New ones appear here.</p>
  :d.pending.filter((p:any)=>matchSearch(`${txt(p.store?.name)} ${txt(p.store?.slug)} ${txt(p.store?.owner?.email)} ${txt(p.manualReference)} ${txt(p.providerRef)} ${txt(p.planId)}`,pendingQ)).length===0
  ?<p className="muted" role="status">No pending payments match that search.</p>
  :<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Store</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Since</th><th>Live while pending until</th><th></th></tr></thead>
   <tbody>{capList('pending',d.pending.filter((p:any)=>matchSearch(`${txt(p.store?.name)} ${txt(p.store?.slug)} ${txt(p.store?.owner?.email)} ${txt(p.manualReference)} ${txt(p.providerRef)} ${txt(p.planId)}`,pendingQ))).map((p:any,pi:number)=><tr key={txt(p.id)||pi}>
    <td style={{overflowWrap:'anywhere'}}><b>{cap(p.store?.name,80,'Store')}</b><br/><span className="muted">{cap(p.store?.slug,60)?`/s/${cap(p.store.slug,60)} · `:''}{cap(p.store?.owner?.email,80)}</span></td>
    <td>{planLabel(p.planId)}</td><td>{fmt(p.amountMinor,p.currency)}{(()=>{const want=txt(p.planId).trim().toLowerCase()==='growth'?149900:txt(p.planId).trim().toLowerCase()==='pro'?349900:null;return !want?<span className="muted" style={{display:'block',fontSize:12.5}}>Plan unknown — cannot verify here. Reject it or check the payment record first.</span>:(txt(p.currency).trim().toUpperCase()!=='PKR'||!Number.isFinite(p.amountMinor)||p.amountMinor!==want)?<span className="muted" style={{display:'block',fontSize:12.5}}>Amount does not match the {planLabel(p.planId)} price — check before verifying.</span>:null;})()}</td>
    <td style={{overflowWrap:'anywhere'}}>{cap(p.manualReference,64)||cap(p.providerRef,64)||'—'}
     {(cap(p.manualReference,64)||cap(p.providerRef,64))&&<>{' '}<button type="button" className="btn small secondary" style={{minHeight:44}}
      aria-label={`Copy reference ${cap(p.manualReference,64)||cap(p.providerRef,64)}`}
      onClick={async()=>{const ref=cap(p.manualReference,64)||cap(p.providerRef,64);
       try{await navigator.clipboard.writeText(ref);toast.success('Reference copied.')}
       catch{const ta=document.createElement('textarea');ta.value=ref;document.body.appendChild(ta);ta.select();
        try{if(!document.execCommand('copy'))throw new Error('blocked');toast.success('Reference copied.')} /* false = blocked, not success (next99) */
        catch{toast.error('Copy failed — the reference is shown in the row.')}ta.remove();}}}>Copy</button></>}</td><td>{dayPast(p.createdAt)}</td>
    {/* paymentPendingSince:true became "8 Jan 1970 — passed"
        (next46 probe): only real date values count, like day(). */}
    <td>{(typeof p.store?.paymentPendingSince==='string'||(typeof p.store?.paymentPendingSince==='number'&&p.store.paymentPendingSince>0))&&!isNaN(new Date(p.store.paymentPendingSince).getTime())&&new Date(p.store.paymentPendingSince).getUTCFullYear()>=2000&&new Date(p.store.paymentPendingSince).getTime()<=Date.now()+86400_000?(()=>{const until=new Date(p.store.paymentPendingSince).getTime()+7*86400_000;
     /* A date already past read as if the store were still Live
        while pending — mark it passed. */
     return day(new Date(until).toISOString())+(until<Date.now()?' — passed':'');})():'—'}</td>
    <td style={{whiteSpace:'nowrap'}}>
     {/* Id-less/object-id row: Verify/Reject sent paymentId
         undefined/{...} after a password prompt (next47 probe). */}
     {!((typeof p.id==='string'||typeof p.id==='number')&&String(p.id))
      ?<span className="muted">Payment id missing — cannot act here</span>
      :<>{txt(p.provider).trim().toLowerCase()==='stripe'&&['growth','pro'].includes(txt(p.planId).trim().toLowerCase())
       /* Amount/currency mismatch still offered Verify beside the
          warning — one tap activated the plan for Rs 1 (next77
          probe). Mismatched money cannot verify here; Reject stays. */
       &&p.amountMinor===(txt(p.planId).trim().toLowerCase()==='growth'?149900:349900)
       &&txt(p.currency).trim().toUpperCase()==='PKR'
      ?<button className="btn small" style={{minHeight:44}} disabled={!!busy} aria-label={`Verify ${planLabel(p.planId).toLowerCase()} payment of ${fmt(p.amountMinor,p.currency)} from ${cap(p.store?.name,80)||'store'}, reference ${cap(p.manualReference,64)||cap(p.providerRef,64)||'none'}, sent ${dayPast(p.createdAt)==='date unknown'?'date unknown':dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('verify',`the ${planLabel(p.planId).toLowerCase()} payment of ${fmt(p.amountMinor,p.currency)} from ${cap(p.store?.name,80)||'this store'} (reference ${cap(p.manualReference,64)||cap(p.providerRef,64)||'none'}, sent ${dayPast(p.createdAt)==='date unknown'?'date unknown':dayTime(p.createdAt)})`);if(password)act({action:'verify',paymentId:p.id,password},'verify-'+p.id)}}>{busy==='verify-'+p.id?'Verifying…':'Verify'}</button>
      :<span className="muted">{txt(p.provider).trim().toLowerCase()==='stripe'
        ?(['growth','pro'].includes(txt(p.planId).trim().toLowerCase())
          ?'Amount mismatch — cannot verify here':'Plan unknown — cannot verify here')
        :'Old manual payment — cannot verify here'}</span>}{' '}
     <button className="btn small secondary" style={{minHeight:44}} disabled={!!busy} aria-label={`Reject ${planLabel(p.planId).toLowerCase()} payment of ${fmt(p.amountMinor,p.currency)} from ${cap(p.store?.name,80)||'store'}, reference ${cap(p.manualReference,64)||cap(p.providerRef,64)||'none'}, sent ${dayPast(p.createdAt)==='date unknown'?'date unknown':dayTime(p.createdAt)}`} onClick={async()=>{const password=await askPw('reject',`the ${planLabel(p.planId).toLowerCase()} payment of ${fmt(p.amountMinor,p.currency)} from ${cap(p.store?.name,80)||'this store'} (reference ${cap(p.manualReference,64)||cap(p.providerRef,64)||'none'}, sent ${dayPast(p.createdAt)==='date unknown'?'date unknown':dayTime(p.createdAt)})`);if(password)act({action:'reject',paymentId:p.id,password},'reject-'+p.id)}}>{busy==='reject-'+p.id?'Rejecting…':'Reject'}</button></>}
    </td></tr>)}</tbody></table>{moreBtn('pending',d.pending.filter((p:any)=>matchSearch(`${txt(p.store?.name)} ${txt(p.store?.slug)} ${txt(p.store?.owner?.email)} ${txt(p.manualReference)} ${txt(p.providerRef)} ${txt(p.planId)}`,pendingQ)))}</div>}
  <h2 style={{marginTop:28}}>Stripe</h2>
  {(()=>{const isConn=(p:any)=>p?.connected===true||p?.connected===1||(typeof p?.connected==='string'&&['true','1'].includes(p.connected.trim().toLowerCase()));
   /* Duplicate Stripe rows: first (not connected) hid the connected
      second row and read "Not set" (next55 probe). */
   const stripeRows=(d.providers||[]).filter((p:any)=>txt(p.id).trim().toLowerCase()==='stripe');
   const s=stripeRows.find(isConn)||stripeRows[0]; /* " Stripe " missed: read Not set (next50) */
   const conn=isConn(s);return <div className="card" style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',width:'100%',boxSizing:'border-box'}}>
   {/* connected:"false" is truthy — read "Keys saved
       ([object Object])" though nothing was saved (next46). */}
   <span><b>Stripe</b> <span className="pill">{conn?`Keys saved · Not tested (${['env','saved'].includes(txt(s.source).trim().toLowerCase())?txt(s.source).trim().toLowerCase():'saved'}${txt(s.mode).trim().toLowerCase()==='test'?' · test':''})`:'Not set'}</span>
   <span className="muted" style={{display:'block',fontSize:13,marginTop:4}}>Plan payment is card (Stripe) only. No Pakistan bank or wallet method is connected for buying a plan. Sellers' own checkout methods live in their panel.</span></span>
   <a className="btn small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href="/owner/settings?tab=payments">{conn?'Stripe settings':'Add Stripe keys'}</a>
  </div>})()}
  <h2 style={{marginTop:28}}>Stores — trial &amp; plan</h2>
  <div className="card" style={{overflowX:'visible'}}><table className="table">
   <thead><tr><th>Store</th><th>Plan</th><th>Status</th><th>Days left</th></tr></thead>
   <tbody>{d.trial.length===0&&<tr><td colSpan={4} className="muted">No stores yet.</td></tr>}{capList('trial',d.trial).map((s:any,si:number)=><tr key={txt(s.id)||si}><td style={{overflowWrap:'anywhere'}}><b>{cap(s.name,80,'Store')}</b>{cap(s.slug,60)&&<span className="muted"> /s/{cap(s.slug,60)}</span>}</td>
    <td>{planLabel(s.plan)}</td>
    <td><span className="pill">{(()=>{const lv=txt(s.level).trim().toLowerCase();return lv==='full'?'Live':lv==='grace'?'Grace':lv==='paused'?'Paused':'Status unknown'})()}</span></td>
    {/* Negative days ("-2 grace") read as a bug, not a state. */}
    {/* Fractional daysLeft printed "2.7" (next46 probe). */}
    {/* daysLeft:true printed "1" (Number(true)) — booleans are not counts. */}
    <td>{(()=>{const num=(v:any)=>typeof v==='boolean'||v==null||v===''||typeof v==='object'?NaN:Number(v);
     /* 999999 days left printed as fact (next71 probe): a free
        month/grace cannot run years — unknown, not invented. */
     /* daysLeft:"30" (string) printed 30 as fact (next72 probe):
        only a real number is a count. */
     const days=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v<=366?Math.max(Math.round(v),0):null;
     return txt(s.level).trim().toLowerCase()==='grace'?(days(s.graceDaysLeft)!=null?`${days(s.graceDaysLeft)} grace`:'—'):days(s.daysLeft)??'—';})()}</td></tr>)}</tbody></table>{moreBtn('trial',d.trial)}</div>
  <h2 style={{marginTop:28}}>Invoices</h2>
  {d.invoices.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>Number</th><th>Store</th><th>Plan</th><th>Amount</th><th>Period</th></tr></thead>
   <tbody>{capList('invoices',d.invoices).map((i:any,ix:number)=><tr key={txt(i.id)||ix}><td>{/* Object id linked to invoice/[object Object]. */}
    {(typeof i.id==='string'||typeof i.id==='number')&&String(i.id)
     ?<a style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:44,minHeight:44}} aria-label={`View invoice ${cap(i.number,40,'invoice')}, ${cap(i.store?.name,80)||'store'}, ${planLabel(i.planId)} plan, ${fmt(i.amountMinor,i.currency)}, ${day(i.periodStartsAt)} to ${day(i.periodEndsAt)}`} href={`/owner/billing/invoice/${encodeURIComponent(i.id)}`} >{cap(i.number,40,'Invoice')}</a>
     :cap(i.number,40,'Invoice')}</td><td style={{overflowWrap:'anywhere'}}>{cap(i.store?.name,80,'Store')}</td>
    <td>{planLabel(i.planId)}</td><td>{fmt(i.amountMinor,i.currency)}</td>
    <td>{periodLabel(i.periodStartsAt,i.periodEndsAt)}</td></tr>)}</tbody></table>{moreBtn('invoices',d.invoices)}</div>}
  <h2 style={{marginTop:28}}>Payments</h2>
  {!d.payments?.length?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Store</th><th>Plan</th><th>Amount</th><th>Provider</th><th>Status</th></tr></thead>
   <tbody>{capList('payments',d.payments).map((p:any,pi2:number)=><tr key={txt(p.id)||pi2}><td>{dayPast(p.createdAt)}</td><td style={{overflowWrap:'anywhere'}}>{cap(p.store?.name,80,'Store')}</td>
    <td>{planLabel(p.planId)}</td>
    {/* Refund above the payment printed "(−Rs 2,000)" on a
        Rs 1,499 payment (next46 probe) — unknown, not money. */}
    {/* Negative/non-numeric refund was silently dropped, so the
        payment read as fully kept (next55 probe). Unknown = said. */}
    <td>{fmt(p.amountMinor,p.currency)}{p.refundedMinor!=null&&p.refundedMinor!==0
      ?(Number.isInteger(p.refundedMinor)&&p.refundedMinor>0
        &&!(Number.isFinite(p.amountMinor)&&p.refundedMinor>p.amountMinor)
        ?` (−${fmt(p.refundedMinor,p.currency)})`:' (refund unknown)'):''}</td>
    <td>{providerLabel(p.provider)}</td>
    <td><span className="pill">{statusLabel(p.status,p.amountMinor,p.refundedMinor,p.currency)}</span></td></tr>)}</tbody></table>{moreBtn('payments',d.payments)}</div>}
  <h2 style={{marginTop:28}}>Audit</h2>
  {d.audit.length===0?<p className="muted">None yet.</p>:<div className="card" style={{overflowX:'visible'}}>
   <table className="table"><thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
   {/* Invented audit action/actor printed as fact (next72 probe)
      — known billing actions/actors only. */}
  <tbody>{capList('audit',d.audit).map((a:any,ai:number)=><tr key={txt(a.id)||ai}><td>{dayPast(a.createdAt)}</td><td>{({payment_verified:'Payment verified',payment_verified_manual:'Payment verified',payment_rejected:'Payment rejected',billing_provider_connected:'Stripe connected',billing_provider_disconnected:'Stripe disconnected',billing_provider_tested:'Stripe tested',verify:'Verified',reject:'Rejected'} as Record<string,string>)[txt(a.action).trim().toLowerCase().replace(/\./g,'_')]||'—'}</td><td>{['owner','system'].includes(txt(a.actorType).trim().toLowerCase())?plain(cap(a.actorType,30)):'—'}</td></tr>)}</tbody></table>{moreBtn('audit',d.audit)}</div>}
 </div>;
}
