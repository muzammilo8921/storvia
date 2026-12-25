'use client';
import {useState} from 'react';
export function BillingActions({slug,planId,priceLabel,hosted}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean}){
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 async function act(action:'hosted'|'cancel'|'switch'){
  if(action==='cancel'&&!confirm('Cancel subscription at period end?'))return;
  setBusy(true);setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,planId})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.url){window.location.href=d.url;return;}
   setMsg(r.ok?(d.message||'Saved.'):(d.error||'Could not save.'));
  }catch{setMsg('Network error. Try again.')}
  setBusy(false);
 }
 if(!hosted)return <p className="muted" style={{fontSize:13}}>Card payment isn&apos;t connected yet, so plans can&apos;t be bought right now.</p>;
 return <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
  <button className="btn" disabled={busy} onClick={()=>act('hosted')}>Pay by card (Stripe) — {priceLabel}</button>
  <button className="btn secondary" disabled={busy} onClick={()=>act('switch')}>Switch to this plan</button>
  <button className="btn secondary" disabled={busy} onClick={()=>act('cancel')}>Cancel subscription</button>
  {msg&&<p role="status" style={{width:'100%'}}>{msg}</p>}
 </div>;
}
