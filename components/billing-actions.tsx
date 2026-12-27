'use client';
import {useState} from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
export function BillingActions({slug,planId,priceLabel,hosted,current,subscribed}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean;current?:boolean;subscribed?:boolean}){
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const confirmDialog=useConfirm();
 async function act(action:'hosted'|'cancel'|'switch'){
  /* Glass dialog, not the browser's native confirm() popup (unbranded,
     no danger styling, cramped on phones) — same as Themes/owner. */
  if(action==='cancel'&&!await confirmDialog({title:'Cancel this plan?',
   description:'Your store stays Live until the paid period ends, then it pauses. Your data is kept.',
   confirmLabel:'Cancel at period end',cancelLabel:'Keep my plan',danger:true}))return;
  if(action==='switch'&&!await confirmDialog({title:`Switch to ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}?`,
   description:'Features stay identical — only the price changes. The difference is adjusted on your next invoice.',
   confirmLabel:'Switch plan',cancelLabel:'Stay on my plan'}))return;
  setBusy(true);setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,planId})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.url){window.location.href=d.url;return;}
   setMsg(r.ok?(d.message||'Saved.'):humanError({status:r.status,server:d.error,action:'Payment',dataSafe:'Your store and plan are unchanged.'}));
  }catch{setMsg(NETWORK_ERROR('Payment'))}
  setBusy(false);
 }
 if(current)return <div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
  {/* Status, not a dead button: a disabled "✓ Current plan" looked
      tappable and was a useless tab stop. */}
  <span role="status" style={{minHeight:48,display:'inline-flex',alignItems:'center',padding:'0 16px',borderRadius:999,background:'#ecfccb',border:'1px solid #65a30d',color:'#3f6212',fontWeight:800}}>✓ Current plan</span>
  <button className="btn secondary" disabled={busy} style={{minHeight:48}} onClick={()=>act('cancel')}>{busy?'Cancelling…':'Cancel at period end'}</button></div>
  {msg&&<p role="status">{msg}</p>}</div>;
 if(subscribed)return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>{busy?'Switching…':`Switch to ${planId==='growth'?'Growth':'Pro'} — ${priceLabel}`}</button>
  <p className="muted" style={{margin:'8px 0 0',fontSize:13.5}}>Same features as your current plan — only the price changes.</p>
  {msg&&<p role="status">{msg}</p>}</div>;
 /* No per-card "Card payment off" pill: BillingView already says it
    once above the prices (Pakistan card / muted line), so both plan
    cards repeating it was three warnings for one fact. Price stands
    alone until payment is switched on. */
 if(!hosted)return null;
 return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('hosted')}>{busy?'Opening secure payment…':`Pay by card (Stripe) — ${priceLabel}`}</button>
  {msg&&<p role="status">{msg}</p>}
 </div>;
}
