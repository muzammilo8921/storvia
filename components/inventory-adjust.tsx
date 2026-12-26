'use client';
import {useState} from 'react';import {useRouter} from 'next/navigation';
// Inline restock/correction: type a delta (+10 / -2) or an absolute set value.
export function InventoryAdjust({slug,productId,variantId,stock}:{slug:string;productId:string;variantId:string|null;stock:number}){
 const router=useRouter();const [val,setVal]=useState('');const [busy,setBusy]=useState(false);const [err,setErr]=useState('');
 async function send(body:any){setBusy(true);setErr('');
  const r=await fetch(`/api/dashboard/${slug}/inventory`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({productId,variantId,...body})});
  const d=await r.json().catch(()=>({}));setBusy(false);
  if(!r.ok){setErr(d.error||'Failed');return;} setVal('');router.refresh();}
 const n=parseInt(val,10);
 return <span style={{display:'inline-flex',gap:6,alignItems:'center',flexWrap:'wrap'}}>
  <input value={val} onChange={e=>setVal(e.target.value)} inputMode="numeric" placeholder="qty"
   style={{width:64,padding:'6px 8px',borderRadius:8,border:'1px solid #d1d5db'}} aria-label="Stock quantity"/>
  <button className="btn small" disabled={busy||!Number.isInteger(n)||n===0||stock+n<0} onClick={()=>send({delta:n})}>+/- Adjust</button>
  <button className="btn small" disabled={busy||!Number.isInteger(n)||n<0} onClick={()=>send({setTo:n})}>Set</button>
  <button className="btn small" disabled={busy||stock===0} onClick={()=>send({setTo:0})}>Mark out</button>
{Number.isInteger(n)&&n!==0&&<span className="muted" style={{fontSize:12}}>{stock} → {stock+n} ({n>0?'+':''}{n}){stock+n<0?' ⚠ below zero':''}</span>}
  {err&&<span style={{color:'#dc2626',fontSize:12}}>{err}</span>}
 </span>;
}
