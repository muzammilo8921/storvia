'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
const plain=(s:string)=>s.replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
import './owner-products.css';

export const PRODUCT_STATUSES=['active','draft','archived'];

/** Owner moderation: activate / draft / archive any store's product.
 *  Hiding a live (active) listing asks first via the glass confirm modal;
 *  every change toasts with an Undo, because under a status filter the row
 *  vanishes on refresh and the inline "Saved ✓" would never be seen. */
export function OwnerProductStatus({id,status,title}:{id:string;status:string;title?:string}){
 const router=useRouter();
 const confirm=useConfirm();
 const [value,setValue]=useState(status); // unknown states show as-is, never faked as Draft
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(false);
 const [err,setErr]=useState('');
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 // Keep the pill in sync if the server value changes under us (router.refresh
 // after another moderation, filter change) instead of showing a stale status.
 useEffect(()=>{if(!busy)setValue(status);},[status,busy]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 // `from`/`skipConfirm` exist for the toast Undo: its closure predates the
 // optimistic setValue, so the render-time `value`/`busy` guards are stale.
 async function change(next:string,opts?:{from?:string;skipConfirm?:boolean}){
  const prev=opts?.from??value;
  if(next===prev||(!opts&&busy))return;
  if(!opts?.skipConfirm&&prev==='active'&&next!=='active'){
   setBusy(true); // lock the select while the modal is up (no queued confirms)
   const ok=await confirm({title:`Move “${title||'this product'}” to ${plain(next)}?`,
    description:'It is live now — customers will no longer see it in the store.',
    confirmLabel:next==='archived'?'Archive product':'Move to draft',danger:next==='archived'});
   if(!ok){setBusy(false);return;}
  }
  setValue(next);setBusy(true);setErr('');setSaved(false);
  try{
   const r=await fetch('/api/owner/products',{method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,status:next})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(humanError({status:r.status,action:'Product status change',permissionFrom:'an owner account',dataSafe:'The product status was not changed.'}));
   setSaved(true);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>setSaved(false),2200);
   toast.success(`${d.title||title||'Product'} is now ${plain(next)}.`,
    {action:{label:'Undo',onClick:()=>{void change(prev,{from:next,skipConfirm:true});}}});
   router.refresh();
  }catch(e:any){setValue(prev);
   setErr(e?.message?.includes("didn't go through")?e.message:NETWORK_ERROR('Product status change')); }
  finally{setBusy(false);}
 }
 return <span className="op-status" data-status={value}>
  <span className="op-status-row">
   <span className="op-dot" aria-hidden/>
   <CustomSelect className="input op-select" aria-label={title?`Status of ${title}`:'Product status'} value={value} disabled={busy}
    aria-busy={busy} onChange={e=>change(e.target.value)}>
    {PRODUCT_STATUSES.map(s=><option key={s} value={s}>{plain(s)}</option>)}
    {!PRODUCT_STATUSES.includes(value)&&<option value={value}>{plain(value)}</option>}
   </CustomSelect>
  </span>
  <span aria-live="polite">
   {busy?<span className="muted" style={{fontSize:12}}>Saving…</span>
    :saved?<span className="op-saved">Saved ✓</span>
    :err?<span className="op-error">{err}</span>:null}
  </span>
 </span>;
}
