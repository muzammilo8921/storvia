'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
export function BillingActions({slug,planId,priceLabel,hosted,current,subscribed,cancelled:cancelledProp,pastDue,ended,pendingPlan}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean;current?:boolean;subscribed?:boolean;cancelled?:boolean;pastDue?:boolean;ended?:boolean;pendingPlan?:string}){
 const [msg,setMsg]=useState('');const [msgErr,setMsgErr]=useState(false);const [busy,setBusy]=useState(false);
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
 /* After router.refresh() this card IS current: the switched pill
    branch below took precedence forever, so Cancel at period end
    never came back until a manual reload. */
 useEffect(()=>{if(current)setSwitched(false)},[current]);
 const router=useRouter();
 /* busy is only set AFTER the confirm dialog, so a double-tap queued
    two dialogs and confirming both ran the action twice. */
 const acting=useRef(false);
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
  if(acting.current)return;acting.current=true;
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
  setBusy(true);say('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,planId})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.url){window.location.href=d.url;return;}
   /* Hosted checkout answered ok with no payment URL: the seller
      read "Saved." and waited for a payment page that never came,
      believing they had paid. Say it did not open. */
   if(r.ok&&action==='hosted'){say('Payment page did not open — you have not paid. Try again, or ask support.',true);
    setBusy(false);return;}
   if(r.ok&&(action==='cancel'||action==='switch'))focusStatusRef.current=true;
   if(r.ok&&action==='cancel')setCancelled(true);
   if(r.ok&&action==='switch'&&keep)setCancelled(false);
   if(r.ok&&action==='switch'&&!keep)setSwitched(true);
   if(r.ok&&(action==='cancel'||action==='switch'))router.refresh();
   /* Server says "Switched to growth. Proration…" for a keep — that
      reads as a plan change the seller never made. Say what happened. */
   say(r.ok?(keep&&action==='switch'
    ?'Plan kept — cancellation removed. Your store stays Live.'
    :action==='switch'
    ?`Now on ${planId==='growth'?'Growth':'Pro'} — features identical, price updated.`
    :(d.message||'Saved.')):humanError({status:r.status,server:d.error,action:'Payment',dataSafe:'Your store and plan are unchanged.'}),!r.ok);
  }catch{say(NETWORK_ERROR('Payment'),true)}
  setBusy(false);
  }finally{acting.current=false;}
 }
 /* This plan's payment is already confirming: its Pay/Switch button
    sat under "Do not pay again" — a second tap was a second payment.
    The other plan stays payable (changing your mind is fine). */
 if(switched)return <div>
  <span ref={statusRef} tabIndex={-1} role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#ecfccb',border:'1px solid #65a30d',color:'#3f6212',fontWeight:800}}>✓ Current plan</span>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 if(pendingPlan===planId)return <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>Payment confirming — do not pay again</span>;
 /* Paid period over (grace/paused) but planStatus still says
    cancelled/active: "Live until period ends" + Keep/Switch promised
    no-charge proration, yet the Stripe sub is gone and the tap lands
    in a fresh checkout. Say period ended; offer paying, honestly. */
 if(ended)return <div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
  {current&&<span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#fef3c7',border:'1px solid #d97706',color:'#92400e',fontWeight:800}}>{cancelled?'Cancelled — period ended':'Period ended'}</span>}
  {hosted?<button className="btn" disabled={busy} style={{minHeight:48}} aria-label={`Pay for ${planId==='growth'?'Growth':'Pro'} by card (Stripe) — ${priceLabel}`} onClick={()=>act('hosted')}>{busy?'Opening secure payment…':`Pay by card (Stripe) — ${priceLabel}`}</button>
   /* Note once, on the current card only — both cards repeating it
      (plus the Pakistan card) was three warnings for one fact. */
   :current?<span role="status" style={{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap',minHeight:48}}>
     Card payment is off, so this plan cannot be paid here.
     <a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support about paying ›</a></span>:null}</div>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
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
   ?(hosted?<button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>{busy?'Keeping…':`Keep my plan — ${priceLabel}`}</button>
     /* Cancelled + card payment off: Keep silently vanished, so the
        seller had no way back and no reason given. Say so + support. */
     :<span role="status" style={{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap',minHeight:48}}>
       Card payment is off, so this plan cannot be kept here.
       <a href="/support" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Ask support to keep it ›</a></span>)
   :<button className="btn secondary" disabled={busy} style={{minHeight:48}} aria-label={`Cancel ${planId==='growth'?'Growth':'Pro'} at period end`} onClick={()=>act('cancel')}>{busy?'Cancelling…':'Cancel at period end'}</button>}</div>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 /* Same as Keep above: with card payment off a Switch tap could only
    fail, yet it was still offered beside the "cannot be kept" note. */
 if(subscribed&&!hosted)return <p role="status" style={{margin:0,minHeight:48,display:'flex',alignItems:'center'}}>
  Card payment is off, so switching is unavailable here.</p>;
 if(subscribed)return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>{busy?'Switching…':`Switch to ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}`}</button>
  {/* No explanation under the button: BillingView's line above the
      prices and the switch confirm both already say it. */}
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}</div>;
 /* No per-card "Card payment off" pill: BillingView already says it
    once above the prices (Pakistan card / muted line), so both plan
    cards repeating it was three warnings for one fact. Price stands
    alone until payment is switched on. */
 if(!hosted)return null;
 return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} aria-label={`Pay for ${planId==='growth'?'Growth':'Pro'} by card (Stripe) — ${priceLabel}`} onClick={()=>act('hosted')}>{busy?'Opening secure payment…':`Pay by card (Stripe) — ${priceLabel}`}</button>
  {msg&&<p ref={msgRef} role={msgErr?'alert':'status'}>{msg}</p>}
 </div>;
}
