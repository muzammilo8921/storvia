'use client';
import {useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
// Inline restock/correction: type a delta (+10 / -2) or an absolute set value.
export function InventoryAdjust({slug,productId,variantId,stock}:{slug:string;productId:string;variantId:string|null;stock:number}){
 const router=useRouter();const confirm=useConfirm();
 const [val,setVal]=useState('');const [busy,setBusy]=useState(false);
 const acting=useRef(false);const valRef=useRef('');
 const setValBoth=(v:string)=>{valRef.current=v;setVal(v);};
 const [err,setErr]=useState('');const [ok,setOk]=useState('');
 useUnsavedGuard(!!val.trim(),'typed stock quantity');
 async function send(body:any,label:string){
  // Lock from first tap: busy state alone let a double-tap apply the
  // delta twice, and queued a second Mark-out confirm.
  if(acting.current)return;acting.current=true;
  const sentVal=valRef.current;
  try{
  if(body.setTo===0&&stock>0&&!(await confirm({title:'Mark out of stock?',danger:true,
   description:`Stock goes from ${stock} to 0 and shoppers cannot buy this until you restock.`,
   confirmLabel:'Mark out',cancelLabel:'Keep stock'})))return;
  setBusy(true);setErr('');setOk('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/inventory`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({productId,variantId,...body})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok||d?.ok===false){setErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Stock update',dataSafe:'Stock was not changed.'}));return;}
   // A newer quantity typed during the save stays, not cleared/false-done.
   if(valRef.current===sentVal){setValBoth('');setOk(label);}
   else setOk(label+' Newer quantity typed is not saved yet.');
   router.refresh();
  }catch{setErr(NETWORK_ERROR('Stock update')+' Stock was not changed.');}
  finally{setBusy(false);}
  }finally{acting.current=false;}
 }
 const valid=/^-?\d+$/.test(val.trim());
 const n=valid?parseInt(val,10):NaN;
 const btn={minHeight:44} as const;
 return <span style={{display:'inline-flex',gap:6,alignItems:'center',flexWrap:'wrap'}}>
  <input value={val} onChange={e=>{setValBoth(e.target.value);setErr('');setOk('');}} inputMode="numeric"
   placeholder="e.g. 10 or -2"
   style={{width:110,minHeight:44,padding:'6px 8px',borderRadius:8,border:'1px solid #d1d5db'}}
   aria-label="Stock quantity to add, remove, or set"/>
  <button className="btn small" style={btn} disabled={busy||!valid||n===0||stock+n<0}
   onClick={()=>send({delta:n},`Stock ${stock} → ${stock+n}.`)}>{busy?'Saving…':n>0?`Add ${n}`:n<0?`Remove ${-n}`:'Add / remove'}</button>
  <button className="btn small" style={btn} disabled={busy||!valid||n<0||n===stock}
   onClick={()=>send({setTo:n},`Stock set to ${n}.`)}>Set to {valid&&n>=0?n:'…'}</button>
  <button className="btn small" style={btn} disabled={busy||stock===0}
   onClick={()=>send({setTo:0},'Marked out of stock.')}>Mark out</button>
  {val.trim()&&!valid&&<span role="alert" style={{color:'#b45309',fontSize:12}}>Whole numbers only — e.g. 10 to add, -2 to remove.</span>}
  {valid&&n!==0&&<span className="muted" style={{fontSize:12}}>{stock} → {stock+n} ({n>0?'+':''}{n}){stock+n<0?' ⚠ below zero — remove less':''}</span>}
  {ok&&<span role="status" style={{color:'#15803d',fontSize:12}}>{ok}</span>}
  {err&&<span role="alert" style={{color:'#dc2626',fontSize:12,overflowWrap:'anywhere'}}>{err}</span>}
 </span>;
}
