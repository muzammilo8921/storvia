'use client';
import {useState} from 'react';
export function BillingActions({slug,planId,priceLabel,hosted,current,subscribed}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean;current?:boolean;subscribed?:boolean}){
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 async function act(action:'hosted'|'cancel'|'switch'){
  if(action==='cancel'&&!confirm('Cancel subscription at period end? Your store stays live until then.'))return;
  if(action==='switch'&&!confirm(`Switch to the ${planId==='growth'?'Growth':'Pro'} plan? The price difference applies on your next invoice.`))return;
  setBusy(true);setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,planId})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.url){window.location.href=d.url;return;}
   setMsg(r.ok?(d.message||'Saved.'):(d.error||'Could not save.'));
  }catch{setMsg('Network error. Try again.')}
  setBusy(false);
 }
 if(current)return <div>
  <button className="btn secondary" disabled style={{minHeight:48}}>Current plan</button>
  <button className="btn secondary" disabled={busy} style={{minHeight:48,marginLeft:8}} onClick={()=>act('cancel')}>Cancel subscription</button>
  {msg&&<p role="status">{msg}</p>}</div>;
 if(subscribed)return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('switch')}>Switch to this plan — {priceLabel}</button>
  {msg&&<p role="status">{msg}</p>}</div>;
 if(!hosted)return <p className="muted" style={{fontSize:13}}>Card payment isn&apos;t connected yet, so this plan can&apos;t be bought right now.</p>;
 return <div>
  <button className="btn" disabled={busy} style={{minHeight:48}} onClick={()=>act('hosted')}>Pay by card — {priceLabel}</button>
  {msg&&<p role="status">{msg}</p>}
 </div>;
}
