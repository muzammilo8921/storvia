'use client';
import {useState} from 'react';

export function BillingActions({slug,planId,priceLabel,hosted,bankInstructions}:{slug:string;planId:'growth'|'pro';priceLabel:string;hosted?:boolean;bankInstructions?:string}){
 const [reference,setReference]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 async function act(action:'hosted'|'manual'){
  setBusy(true);setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/billing`,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,planId,reference})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.form){const f=document.createElement('form');f.method='POST';f.action=d.form.action;for(const [k,v] of Object.entries(d.form.fields||{})){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=String(v);f.appendChild(i)}document.body.appendChild(f);f.submit();return;}
   if(r.ok&&d.url){window.location.href=d.url;return;}
   setMsg(r.ok?(d.message||'Saved.'):(d.error||'Could not save.'));
  }catch{setMsg('Network error. Try again.')}
  setBusy(false);
 }
 return <div>
  {hosted&&<button className="btn" disabled={busy} onClick={()=>act('hosted')}>Pay online — {priceLabel}</button>}
  <p className="muted" style={{fontSize:13}}>{bankInstructions||'Bank transfer: pay using details from Storvia support, then enter the reference.'}</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <input className="input" style={{flex:1,minWidth:180}} value={reference}
    onChange={e=>setReference(e.target.value)} placeholder="Payment reference" aria-label="Payment reference"/>
   <button className="btn secondary" disabled={busy||reference.trim().length<3}
    onClick={()=>act('manual')}>I've paid</button>
  </div>
  {msg&&<p role="status">{msg}</p>}
 </div>;
}
