'use client';
import {useEffect,useRef,useState} from 'react';
import {timedFetch} from '@/lib/timed-fetch';
import {useRouter} from 'next/navigation';
import {humanError} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
/* One lock for BOTH plan cards: each card had its own ref, so a
   same-tick Pay Growth + Pay Pro (or Cancel + Switch) sent two
   billing requests (next43 probe payReqs=2) — two checkouts. */
let billingActing=false;
/* Redirecting to hosted checkout released the lock in finally, so
   tapping Pay on the OTHER card during the redirect sent a second
   checkout (next47 probe: growth+pro POSTs). Hold the lock (and
   show busy on both cards) until the page actually leaves; a
   timeout frees it if navigation never happens. */
/* Busy key is "action:planId" ('' = idle): the OTHER card's button
   stayed enabled during a switch/cancel and tapping it did nothing
   at all — a dead tap with no word (next86 probe). Both cards now
   disable; only the acting card changes its label. */
let billingBusyKey='';
const billingBusyListeners=new Set<(k:string)=>void>();
const setBillingBusyAll=(k:string)=>{billingBusyKey=k;
 billingBusyListeners.forEach(f=>f(k));};
/* A confirmed switch flipped only the tapped card to "✓ Current
   plan": the old card kept "✓ Current plan" + Cancel until reload
   (next56 probe: BOTH cards Current). Share the confirmed plan so
   the old card drops Current/Cancel at once; router.refresh()
   then brings the server truth. */
/* Keyed by store slug: the bare plan leaked across stores in one
   SPA session — switching Alpha to Pro made Beta's Growth card read
   "Previous plan" with no Cancel, though Beta never switched
   (next85 probe). */
let billingSwitchedPlan='';
let billingSwitchedSlug='';
const billingSwitchListeners=new Set<(p:string)=>void>();
const setBillingSwitchedAll=(p:string,forSlug='')=>{billingSwitchedPlan=p;
 billingSwitchedSlug=p?forSlug:'';
 billingSwitchListeners.forEach(f=>f(p));};
export function BillingActions({slug:slugRaw,planId,priceLabel:priceLabelRaw,hosted:hostedRaw,current:currentRaw,subscribed:subscribedRaw,cancelled:cancelledPropRaw,pastDue:pastDueRaw,ended:endedRaw,pendingPlan:pendingPlanRaw}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean;current?:boolean;subscribed?:boolean;cancelled?:boolean;pastDue?:boolean;ended?:boolean;pendingPlan?:string}){
 /* String flags ("false") are truthy — only real booleans count
    (next45 billing probe). */
 const slug=typeof slugRaw==='string'?slugRaw.trim():'';
 const priceLabel=typeof priceLabelRaw==='string'?priceLabelRaw:'';
 const hosted=hostedRaw===true,current=currentRaw===true,subscribed=subscribedRaw===true;
 const cancelledProp=cancelledPropRaw===true,pastDue=pastDueRaw===true,ended=endedRaw===true;
 /* pendingPlan:"Growth" never matched planId, so Pay stayed offered
    under "do not pay again" — a second payment (next48 probe). */
 const pendingPlan=typeof pendingPlanRaw==='string'?pendingPlanRaw.trim().toLowerCase():undefined;
 const [msg,setMsg]=useState('');const [msgErr,setMsgErr]=useState(false);
 const [busyKey,setBusyKey]=useState(billingBusyKey);
 const busy=!!busyKey;const ownBusy=busyKey.endsWith(':'+planId);
 /* Errors announced as role=status (polite) could be missed after
    a failed payment tap; errors are alerts, success stays status. */
 const say=(t:string,err=false)=>{setMsg(t);setMsgErr(err);};
 /* Cancelled (ends at period end) was invisible on the card: it still
    showed "✓ Current plan" + "Cancel at period end", so a seller who
    already cancelled thought it never registered — and the only way
    back was Switch to the other plan. Local state flips on a
    cancel/keep done in this visit too, no reload needed. */
 const [cancelled,setCancelled]=useState(!!cancelledProp);
 /* Switching on the OTHER card removes this plan's cancellation
    server-side and router.refresh() brings cancelledProp=false —
    local state never followed, so this card kept reading
    "Cancelled — Live until period ends" with a Keep button for a
    cancellation that no longer existed. Follow the server prop. */
 useEffect(()=>{setCancelled(!!cancelledProp)},[cancelledProp]);
 /* Switch success used to leave this card offering Switch (and the old
    card offering Cancel) until a manual reload — a second tap was a
    second switch. Local pill now; router.refresh() fixes the other
    card + headline from the server. */
 const [switched,setSwitched]=useState(false);
 const [switchedAway,setSwitchedAway]=useState(false);
 useEffect(()=>{const f=(p:string)=>setSwitchedAway(!!p&&p!==planId
   &&billingSwitchedSlug===slug);
  billingSwitchListeners.add(f);f(billingSwitchedPlan);
  return()=>{billingSwitchListeners.delete(f)};},[planId,slug]);

 /* After router.refresh() this card IS current: the switched pill
    branch below took precedence forever, so Cancel at period end
    never came back until a manual reload. */
 useEffect(()=>{if(current){setSwitched(false);
  /* Refresh confirmed this card current: shared away-state on the
     other card has done its job (its own prop now says not current). */
  if(billingSwitchedPlan===planId&&billingSwitchedSlug===slug)
   setBillingSwitchedAll('');}},[current,planId,slug]);
 const router=useRouter();
 useEffect(()=>{const f=(k:string)=>setBusyKey(k);billingBusyListeners.add(f);
  f(billingBusyKey);return()=>{billingBusyListeners.delete(f)};},[]);
 /* busy is only set AFTER the confirm dialog, so a double-tap queued
    two dialogs and confirming both ran the action twice. */
 const acting={get current(){return billingActing},set current(v:boolean){billingActing=v}};
 /* Cancel/Switch/Keep unmount the tapped button (the status pill
    takes its place), so keyboard focus fell to <body>. Land on
    the pill that now states the result. */
 const statusRef=useRef<HTMLSpanElement>(null);
 /* A failed Cancel/Switch/Pay disabled the tapped button while busy,
    so keyboard focus fell to <body> and stayed there after the error
    (next42 probe). Land back on this card's button. */
 const msgRef=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(msgErr&&msg)setTimeout(()=>{
  msgRef.current?.parentElement?.querySelector<HTMLButtonElement>('button')?.focus();},60);},[msg,msgErr]);
 const focusStatusRef=useRef(false);
 useEffect(()=>{if(focusStatusRef.current){focusStatusRef.current=false;
  setTimeout(()=>statusRef.current?.focus(),60);}},[cancelled,switched]);
 const keep=current&&cancelled;
 const confirmDialog=useConfirm();
 async function act(action:'hosted'|'cancel'|'switch'){
  if(acting.current)return;acting.current=true;let redirecting=false;
  try{
  /* Glass dialog, not the browser's native confirm() popup (unbranded,
     no danger styling, cramped on phones) — same as Themes/owner. */
  if(action==='cancel'&&!await confirmDialog({title:'Cancel this plan?',
   description:'Your store stays Live until the paid period ends, then it pauses. Your data is kept.',
   confirmLabel:'Cancel at period end',cancelLabel:'Keep my plan',danger:true}))return;
  if(action==='switch'&&keep&&!await confirmDialog({title:`Keep ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}?`,
   description:'The cancellation is removed. Your plan continues and renews as normal; your store stays Live.',
   confirmLabel:'Keep my plan',cancelLabel:'Stay cancelled'}))return;
  if(action==='switch'&&!keep&&!await confirmDialog({title:`Switch to ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}?`,
   description:'Features stay identical — only the price changes. The difference is adjusted on your next invoice.'+(cancelled?' Switching also removes your cancellation.':''),
   confirmLabel:'Switch plan',cancelLabel:'Stay on my plan'}))return;
  /* Busy only after confirm: the button read "Cancelling…" behind
     the still-open dialog, before any choice (next102 probe). */
  setBillingBusyAll(action+':'+planId);
  say('');
  try{
   const r=await timedFetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,planId})});
   const d=await r.json().catch(()=>({}));
   /* 200 {ok:false} read as success: the card flipped to
      "Cancelled" though nothing was cancelled (next46 probe). */
   /* ok:"false" (string) passed ok!==false, and an echo naming the
      OLD plan (switch to Pro answered plan:"growth", or no plan at
      all) still flipped this card to "✓ Current plan" + "Now on
      Pro" (next56 probe). Only a real ok:true whose echoed plan is
      the plan just asked for may claim a switch/keep; anything else
      is unconfirmed — refresh for server truth, claim nothing. */
   const echoedPlan=typeof d?.plan==='string'?d.plan.trim().toLowerCase()
    :typeof d?.planId==='string'?d.planId.trim().toLowerCase():'';
   /* Switch echo plan right but cancelled:true still read "Now on
      Pro" though the plan ends at period end (next65 probe);
      a cancel echo naming the other plan likewise. */
   /* Switch echo plan right but pastDue/ended read "Now on Pro"
      though the payment had failed / period was over; cancel
      echo ended read "Live until period ends"; hosted echo
      naming the OTHER plan sent the seller to that plan's
      checkout to pay the wrong price (next67 probes). */
   /* Cancel echo pastDue read "Cancelled — Live until period
      ends" though payment had failed; hosted echo Pro priced
      as Growth (amountMinor 149900) navigated anyway (next68).
      Present-but-wrong state/amount = unconfirmed. */
   const wantMinor=planId==='growth'?149900:349900;
   /* Amount right but currency USD navigated to a $3,499 checkout;
      switch echo priced as Growth in USD read "Now on Pro"
      (next69 probes). Present-but-wrong money on any action is
      unconfirmed (the API returns no amount/currency today). */
   const wrongMoney=(d?.amountMinor!=null&&d.amountMinor!==wantMinor)
    ||(d?.currency!=null&&(typeof d.currency!=='string'
     ||d.currency.trim().toUpperCase()!=='PKR'))
    /* Alias money slipped past: switch echo amount:1499 +
       currencyCode:"USD" read "Now on Pro" at the Growth price
       in dollars (next79 probe). Present alias amount (major
       units) / currency code must match this plan in PKR. */
    ||(['amount','price','amountMajor'].some(k=>d?.[k]!=null
     &&d[k]!==wantMinor/100))
    ||(['currencyCode','currency_code'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'||d[k].trim().toUpperCase()!=='PKR')))
    /* amount_minor:149900 beside plan:"pro" read "Now on Pro"
       at the Growth price (next81 probe). */
    ||(d?.amount_minor!=null&&d.amount_minor!==wantMinor);
   /* State flags as strings ("true") slipped past the ===true
      checks: switch echo cancelled:"true"/pastDue:"true" read
      "Now on Pro" (next70 probe). Present-but-not-boolean state
      is unconfirmed, like wrong money. A provider naming
      anything but Stripe (hosted echo provider:"safepay")
      navigated to checkout though plan payment is Stripe-only. */
   /* Plan right but error:"Switch failed" + success:false +
      failed/deleted read "Now on Pro" (next84 probe). */
   const wrongState=!!(typeof d?.error==='string'&&d.error.trim())
    ||d?.success===false||d?.failed===true||d?.deleted===true
    ||['cancelled','pastDue','ended','subscribed']
     .some(k=>d?.[k]!=null&&typeof d[k]!=='boolean')
    /* Snake_case twins slipped past every check: switch echo
       cancel_at_period_end:true + past_due:true + planName
       "Growth" read "Now on Pro" though the plan was cancelling
       and unpaid (next78 probe). Present alias state must agree
       with the action, like the camelCase fields. */
    ||(d?.planName!=null&&(typeof d.planName!=='string'
     ||d.planName.trim().toLowerCase()!==(planId==='growth'?'growth':'pro')))
    /* plan_id:"growth" + subscriptionStatus:"past_due" beside
       plan:"pro" read "Now on Pro" (next79 probe) — present
       alias plan/subscription state must agree with the tap. */
    ||(['plan_id','planKey','plan_key'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'||d[k].trim().toLowerCase()!==planId)))
    /* plan_key:"growth" + store_id:other + providerId:"jazzcash"
       beside plan:"pro" read "Now on Pro" (next81 probe) — the
       snake_case/provider-id twins must agree too. */
    ||(['store_id','storeId'].some(k=>d?.[k]!=null))
    ||(['providerId','provider_id'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'||d[k].trim().toLowerCase()!=='stripe')))
    /* plan:"pro" but currentPlan:"growth" +
       paymentStatus:"failed" + billingStatus:"past_due" read
       "Now on Pro" (next83 probe) — present current-plan /
       payment-state aliases must agree with the tap. */
    ||(['currentPlan','current_plan','nextPlan','next_plan'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'
      ||(['growth','pro'].includes(d[k].trim().toLowerCase())
       &&d[k].trim().toLowerCase()!==planId))))
    ||(['paymentStatus','billingStatus','payment_status','billing_status'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'
      ||['past_due','pastdue','cancelled','canceled','trialing','trial',
       'pending','confirming','failed','expired','disputed','refunded']
       .includes(d[k].trim().toLowerCase()))))
    ||(['subscriptionStatus','planStatus'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'
      ||['past_due','pastdue','cancelled','canceled','trialing','trial',
       'pending','confirming','failed','expired','disputed','refunded']
       .includes(d[k].trim().toLowerCase()))))
    ||(['cancel_at_period_end','cancelAtPeriodEnd'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='boolean'||(action!=='cancel'&&d[k]===true))))
    ||(['past_due','isPastDue','paymentFailed'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='boolean'||d[k]===true)))
    ||(['period_ended','isEnded'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='boolean'||d[k]===true)))
    ||(d?.provider!=null&&(typeof d.provider!=='string'
     ||d.provider.trim().toLowerCase()!=='stripe'))
    /* Echo plan right but payment still confirming (pending:true /
       status:"confirming") read "Now on Pro" and hosted navigated
       to checkout though nothing was confirmed (next71 probe) —
       pending/confirming never claims. An echo naming another
       action or another store is not this tap's answer either.
       The API returns none of these fields today. */
    /* pending:"true" / status:"failed" slipped past the ===true
       checks: switch read "Now on Pro", hosted navigated to
       checkout on a cancelled payment (next72 probe). Present
       pending/confirming that is not exactly false, and any
       present bad/wrong-type status, is unconfirmed (the API
       returns none of these fields today). */
    ||(d?.pending!=null&&d.pending!==false)
    ||(d?.confirming!=null&&d.confirming!==false)
    ||(d?.status!=null&&(typeof d.status!=='string'
     ||['pending','confirming','failed','expired','disputed',
      'refunded','partially_refunded','trialing','trial'].includes(d.status.trim().toLowerCase())
     /* Cancel echo status:"active" read "Cancelled", switch
        status:"trialing" read "Now on Pro", hosted status:"paid"
        navigated to checkout for a second payment (next76
        probes) — present status must fit the action taken. */
     ||(action==='cancel'
      &&['active','verified','paid','subscribed'].includes(d.status.trim().toLowerCase()))
     ||(action==='hosted'
      &&['paid','verified','active','subscribed'].includes(d.status.trim().toLowerCase()))
     ||(action!=='cancel'
      &&['cancelled','canceled'].includes(d.status.trim().toLowerCase()))))
    ||(d?.action!=null&&(typeof d.action!=='string'
     ||d.action.trim().toLowerCase()!==action))
    ||(['slug','storeSlug'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'||d[k].trim()!==slug)))
    /* Echo plan right but trial:true / interval:"year" /
       period ending 1970 read "Now on Pro" though no paid
       monthly period stood behind it (next74 probe). Present
       trial/interval/period-end must match a paid monthly plan
       (the API returns none of these fields today). */
    ||(['trial','isTrial','trialing'].some(k=>d?.[k]!=null&&d[k]!==false))
    ||(['interval','billingInterval','billingCycle'].some(k=>d?.[k]!=null
     &&(typeof d[k]!=='string'||!['month','monthly'].includes(d[k].trim().toLowerCase()))))
    ||(['currentPeriodEnd','periodEndsAt','renewsAt'].some(k=>d?.[k]!=null
     &&!(typeof d[k]==='string'&&Number.isFinite(Date.parse(d[k]))
      &&Date.parse(d[k])>Date.now()-86400_000
      &&Date.parse(d[k])<=Date.now()+62*86400_000)));
   const unconfirmed=r.ok&&d?.ok===true&&(wrongMoney||wrongState
    ||(action==='switch'
     &&(echoedPlan!==planId||d?.cancelled===true
      ||d?.pastDue===true||d?.ended===true||d?.subscribed===false))
    ||(action==='cancel'&&((echoedPlan&&echoedPlan!==planId)
      ||d?.ended===true||d?.pastDue===true||d?.subscribed===false))
    ||(action==='hosted'&&((echoedPlan&&echoedPlan!==planId)
      ||d?.subscribed===true||d?.cancelled===true
      ||d?.pastDue===true||d?.ended===true)));
   const ok=r.ok&&d?.ok===true&&!unconfirmed
    &&(action!=='cancel'||d?.cancelled===true);
   /* Only a real payment URL may navigate: an object/javascript:
      url — or protocol-relative //evil, which the old / test let
      through to another site (next46 probe) — must not move
      the seller. */
   /* A url on a Cancel/Switch answer navigated away and the
      cancellation never showed (next48 probe) — only hosted
      checkout may redirect. */
   /* Any https url navigated: checkout.stripe.com.evil.example
      took the seller off-site to a lookalike payment page
      (next65 probe). Hosted checkout is Stripe's host or a
      same-origin path, nothing else. */
   const hostedUrl=typeof d.url==='string'?d.url:'';
   /* A same-origin path ("/owner-login") navigated the seller
      away from Billing believing payment had opened (next75
      probe) — the API only ever returns Stripe checkout. */
   const hostedOk=(()=>{try{const u=new URL(hostedUrl);
     /* Port/userinfo on Stripe's host (checkout.stripe.com:8443,
        user@checkout.stripe.com) is not Stripe checkout — the
        server adapter rejects both, the client did not. */
     return u.protocol==='https:'&&u.hostname==='checkout.stripe.com'
      &&!u.port&&!u.username&&!u.password;}catch{return false}})();
   if(ok&&action==='hosted'&&hostedOk){
    redirecting=true;
    setTimeout(()=>{billingActing=false;setBillingBusyAll('');},15000);
    window.location.href=d.url;return;}
   /* Hosted checkout answered ok with no payment URL: the seller
      read "Saved." and waited for a payment page that never came,
      believing they had paid. Say it did not open. */
   if(ok&&action==='hosted'){say('Payment page did not open — you have not paid. Try again, or ask support.',true);
    return;}
   if(ok&&(action==='cancel'||action==='switch'))focusStatusRef.current=true;
   if(ok&&action==='cancel')setCancelled(true);
   if(ok&&action==='switch'&&keep)setCancelled(false);
   if(ok&&action==='switch'&&!keep){setSwitched(true);setBillingSwitchedAll(planId,slug);}
   if(ok&&(action==='cancel'||action==='switch'))router.refresh();
   if(unconfirmed)router.refresh();
   /* Server says "Switched to growth. Proration…" for a keep — that
      reads as a plan change the seller never made. Say what happened. */
   say(unconfirmed?(action==='cancel'?'Cancel not confirmed — your plan above is unchanged. Reload to check before trying again.':action==='hosted'?'Payment page not confirmed — you have not paid. Reload and try again.':'Switch not confirmed — your plan above is unchanged. Reload to check before trying again.')
    :ok?(keep&&action==='switch'
    ?'Plan kept — cancellation removed. Your store stays Live.'
    :action==='switch'
    ?`Now on ${planId==='growth'?'Growth':'Pro'} — features identical, price updated.`
    /* Cancel printed the server message raw: corrupt "Rs 999,999
       refunded via JazzCash already" + 300 chars (next61 probe).
       Own words for cancel; nothing else reaches here. */
    :action==='cancel'?'Cancelled — your store stays Live until the paid period ends.'
    :'Saved.'):r.status===429?'Too many tries — your store and plan are unchanged. Wait a few minutes, then retry.'
    :r.status===403&&typeof d.error==='string'&&d.error.trim()==='Not allowed'
     ?'Session expired — your store and plan are unchanged. Sign in again, then retry.'
    :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Payment',dataSafe:'Your store and plan are unchanged.'}),!ok);
  }catch{/* Drop/timeout (next89): the payment change may have landed —
   "didn't go through" was a false claim. Confirm nothing. */
  say('Connection lost — that payment change could not be confirmed. Reload and check your plan before paying or switching again; do not pay twice.',true)}
  }finally{if(!redirecting){acting.current=false;setBillingBusyAll('');}}
 }
 /* This plan's payment is already confirming: its Pay/Switch button
    sat under "Do not pay again" — a second tap was a second payment.
    Neither card stays payable until it clears (next49). */
 /* No store slug: Pay/Cancel posted to /api/dashboard//billing
    and could only fail. Say so instead of offering dead buttons. */
 if(!slug)return <p role="alert" style={{margin:0,minHeight:48,display:'flex',alignItems:'center'}}>
  Billing could not load for this store — reload the page.</p>;
 if(switched)return <div>
  <span ref={statusRef} tabIndex={-1} role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#ecfccb',border:'1px solid #65a30d',color:'#3f6212',fontWeight:800}}>✓ Current plan</span>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 if(pendingPlan==='unknown')return <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>Reload to check your plan</span>;
 if(pendingPlan===planId)return <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>Payment confirming — do not pay again</span>;
 /* Pending Growth still offered Pay Pro under "do not pay again"
    (next49 probe payPro=1) — a second payment while the first is
    being checked. No Pay/Switch on either card until it clears. */
 if(pendingPlan)return <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>Wait for confirmation — do not pay again</span>;
 /* Paid period over (grace/paused) but planStatus still says
    cancelled/active: "Live until period ends" + Keep/Switch promised
    no-charge proration, yet the Stripe sub is gone and the tap lands
    in a fresh checkout. Say period ended; offer paying, honestly. */
 if(ended)return <div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
  {current&&<span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>{cancelled?'Cancelled — period ended':'Period ended'}</span>}
  {hosted?<button className="btn" disabled={busy} style={{minHeight:48}} aria-label={`Pay for ${planId==='growth'?'Growth':'Pro'} by card (Stripe) — ${priceLabel}`} onClick={()=>act('hosted')}>{ownBusy?'Opening secure payment…':`Pay by card (Stripe) — ${priceLabel}`}</button>
   /* Note once, on the current card only — both cards repeating it
      (plus the Pakistan card) was three warnings for one fact. */
   :current?<span role="status" style={{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap',minHeight:48}}>
     Card payment is off, so this plan cannot be paid here.
     <a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support about paying ›</a></span>:null}</div>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 /* Confirmed switch away from this card: never two Current plans,
    and no Cancel for a subscription that now sits on the other
    plan. Refresh replaces this with the server's own rendering. */
 if(switchedAway&&current)return <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#f1f5f9',border:'1px solid #94a3b8',color:'#334155',fontWeight:800}}>Previous plan</span>;
 if(current)return <div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
  {/* Status, not a dead button: a disabled "✓ Current plan" looked
      tappable and was a useless tab stop. */}
  {/* Past-due pill: "✓ Current plan" green hid the failed payment
      the banner above was warning about. */}
  <span ref={statusRef} tabIndex={-1} role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:(cancelled||pastDue)?'#fef3c7':'#ecfccb',border:`1px solid ${(cancelled||pastDue)?'#d97706':'#65a30d'}`,color:(cancelled||pastDue)?'#92400e':'#3f6212',fontWeight:800}}>{cancelled?'Cancelled — Live until period ends':pastDue?'Payment failed — Live until period ends':'✓ Current plan'}</span>
  {/* Keep = switch to the same plan server-side, which clears
      cancel-at-period-end. No Keep button when card payment is off:
      it could only fail. */}
  {cancelled
   ?(hosted?<button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>{ownBusy?'Keeping…':`Keep my plan — ${priceLabel}`}</button>
     /* Cancelled + card payment off: Keep silently vanished, so the
        seller had no way back and no reason given. Say so + support. */
     :<span role="status" style={{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap',minHeight:48}}>
       Card payment is off, so this plan cannot be kept here.
       <a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support to keep it ›</a></span>)
   :<button className="btn secondary" disabled={busy} style={{minHeight:48}} aria-label={`Cancel ${planId==='growth'?'Growth':'Pro'} at period end`} onClick={()=>act('cancel')}>{ownBusy?'Cancelling…':'Cancel at period end'}</button>}</div>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 /* Same as Keep above: with card payment off a Switch tap could only
    fail, yet it was still offered beside the "cannot be kept" note. */
 if(subscribed&&!hosted)return <p role="status" style={{margin:0,minHeight:48,display:'flex',alignItems:'center'}}>
  Card payment is off, so switching is unavailable here.</p>;
 if(subscribed)return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>{ownBusy?'Switching…':`Switch to ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}`}</button>
  {/* No explanation under the button: BillingView's line above the
      prices and the switch confirm both already say it. */}
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 /* No per-card "Card payment off" pill: BillingView already says it
    once above the prices (Pakistan card / muted line), so both plan
    cards repeating it was three warnings for one fact. Price stands
    alone until payment is switched on. */
 if(!hosted)return null;
 return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} aria-label={`Pay for ${planId==='growth'?'Growth':'Pro'} by card (Stripe) — ${priceLabel}`} onClick={()=>act('hosted')}>{ownBusy?'Opening secure payment…':`Pay by card (Stripe) — ${priceLabel}`}</button>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}
 </div>;
}
