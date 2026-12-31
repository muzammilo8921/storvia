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
 *  every change toasts once with an Undo, because under a status filter
 *  the row vanishes on refresh — no second inline "Saved" beside it. */
export function OwnerProductStatus({id,status,title}:{id:string;status:string;title?:string}){
 const router=useRouter();
 const confirm=useConfirm();
 const [value,setValue]=useState(status); // unknown states show as-is, never faked as Draft
 const [busy,setBusy]=useState(false);
 const [err,setErr]=useState('');const lockRef=useRef(false);
 // Keep the pill in sync if the server value changes under us (router.refresh
 // after another moderation, filter change) instead of showing a stale status.
 useEffect(()=>{if(!busy)setValue(status);},[status,busy]);
 // `from`/`skipConfirm` exist for the toast Undo: its closure predates the
 // optimistic setValue, so the render-time `value`/`busy` guards are stale.
 async function change(next:string,opts?:{from?:string;skipConfirm?:boolean}){
  const prev=opts?.from??value;
  if(next===prev||lockRef.current)return; // busy state stale same-tick; Undo double-tap PATCHed twice
  lockRef.current=true;
  if(!opts?.skipConfirm&&prev==='active'&&next!=='active'){
   setBusy(true); // lock the select while the modal is up (no queued confirms)
   const ok=await confirm({title:`Move “${title||'this product'}” to ${plain(next)}?`,
    description:'It is live now — customers will no longer see it in the store.',
    confirmLabel:next==='archived'?'Archive product':'Move to draft',danger:next==='archived'});
   if(!ok){lockRef.current=false;setBusy(false);return;}
  }
  setValue(next);setBusy(true);setErr('');
  try{
   const r=await fetch('/api/owner/products',{method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,status:next})});
   const d=await r.json().catch(()=>({}));
   // ok:'false'/empty-200 toasted "now Draft"; corrupt title printed
   // [object Object]; a disagreeing status echo is no proof (next69).
   // Another product's title in the echo toasted that ghost as done.
   if(!r.ok||d?.ok!==true||d?.status!==next||(title?d?.title!==title:typeof d?.title!=='string'||!d.title))throw new Error(r.ok?'That status change could not be confirmed — refresh and check the status.':humanError({status:r.status,action:'Product status change',permissionFrom:'an owner account',dataSafe:'The product status was not changed.'}));
   toast.success(`${typeof d.title==='string'&&d.title?d.title:title||'Product'} is now ${plain(next)}.`,
    {action:{label:'Undo',onClick:()=>{void change(prev,{from:next,skipConfirm:true});}}});
   router.refresh();
  }catch(e:any){setValue(prev);
   setErr(e?.message?.includes("didn't go through")||e?.message?.includes('could not be confirmed')?e.message:NETWORK_ERROR('Product status change')); }
  finally{lockRef.current=false;setBusy(false);}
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
   {busy?<span className="muted" style={{fontSize:13}}>Saving…</span>
    :err?<span className="op-error" role="alert">{err}</span>:null}
  </span>
 </span>;
}
