'use client';
/**
 * Owner → Stores actions (suspend / activate / delete).
 * Glass confirm dialog via useConfirm() instead of window.confirm.
 * Results sit under the button tapped, once — except a delete, whose
 * row/page goes away, so its success toast is the only confirmation.
 * Cancelling the password prompt is silent (nothing was attempted).
 * Deleting from the detail page navigates back to the list — a plain
 * router.refresh() there re-renders a deleted store and 404s.
 */
import {useEffect,useRef,useState} from 'react';
import {humanError} from '@/lib/human-status';
import {useRouter} from 'next/navigation';
import {useConfirm,usePrompt} from './modal-drawer';
import {toast} from './toast';

type StoreAction='store.suspend'|'store.activate'|'store.delete';

const COPY:Record<StoreAction,{confirmTitle:(n:string)=>string;confirmBody:string;confirmLabel:string;done:(n:string)=>string;danger?:boolean}>={
 'store.suspend':{
  confirmTitle:n=>`Suspend ${n}?`,
  confirmBody:'Reversible: its storefront closes to customers until you unsuspend. Products, orders and data are kept — nothing is deleted.',
  confirmLabel:'Suspend store',
  done:n=>`${n} suspended — storefront closed.`,
 },
 'store.activate':{
  confirmTitle:n=>`Unsuspend ${n}?`,
  confirmBody:'Its storefront will reopen to customers right away.',
  confirmLabel:'Unsuspend store',
  done:n=>`${n} is active again.`,
 },
 'store.delete':{
  confirmTitle:n=>`Delete ${n}?`,
  confirmBody:'Permanent — not suspend, not archive. This deletes the store and ALL its data (products, orders, customers) and cannot be undone. To only close it for now, use Suspend instead.',
  confirmLabel:'Delete permanently',
  done:n=>`${n} deleted.`,
  danger:true,
 },
};

export function OwnerStoreAction({action,storeId,storeName,label,redirectTo}:{
 action:StoreAction;storeId:string;storeName:string;label:string;
 /** Where to go after success instead of refreshing (detail-page delete). */
 redirectTo?:string;
}){
 const router=useRouter();
 const confirm=useConfirm();
 const promptDialog=usePrompt();
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState<{text:string;error?:boolean}|null>(null);
 const [curAction,setCurAction]=useState<StoreAction>(action);
 const [curLabel,setCurLabel]=useState(label);
 useEffect(()=>{setCurAction(action);setCurLabel(label)},[action,label]);
 const busyRef=useRef(false); // guard double-clicks before state lands
 const copy=COPY[curAction];
 return <span style={{display:'inline-flex',flexDirection:'column',gap:4,alignItems:'flex-start',maxWidth:'100%'}}><button type="button" style={{minHeight:44}} className={copy.danger?'btn danger small':'btn secondary small'}
  disabled={busy} aria-busy={busy||undefined}
  aria-label={`${curLabel} — ${storeName}`}
  onClick={async()=>{
   if(busyRef.current)return;
   busyRef.current=true; // lock from first tap, before the confirm dialog
   // One dialog, not two: password actions confirm IN the password prompt.
   if(curAction==='store.activate'){
    const ok=await confirm({title:copy.confirmTitle(storeName),description:copy.confirmBody,
     confirmLabel:copy.confirmLabel,cancelLabel:'Keep as is',danger:copy.danger});
    if(!ok){busyRef.current=false;return;}
   }
   setBusy(true);setResult(null);
   try{
    const pw=curAction!=='store.activate'?(await promptDialog({title:copy.confirmTitle(storeName),description:copy.confirmBody+' Enter your owner password to confirm.',placeholder:'Owner password',inputType:'password',confirmLabel:copy.confirmLabel,cancelLabel:'Keep as is',danger:copy.danger})):'';
    const password=pw;
    if(password===null)return; // cancelled the prompt — silent, nothing attempted
    if(curAction!=='store.activate'&&!password){setResult({error:true,text:'Password not entered — '+(curAction==='store.delete'?'the store was not deleted.':'the store was not suspended.')});return;}
    const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action:curAction,id:storeId,password})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||d?.ok!==true)throw new Error(r.ok?'That could not be confirmed — the store was not claimed as changed. Refresh and check its status.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Store update',dataSafe:'Nothing was changed.'})); // ok:'false' flipped Suspend->Unsuspend (next69)
    if(curAction==='store.delete')toast.success(copy.done(storeName));
    else setResult({text:copy.done(storeName)});
    // Flip Suspend <-> Unsuspend immediately, without waiting for refresh.
    if(curAction==='store.suspend'){setCurAction('store.activate');setCurLabel(label.includes('store')?'Unsuspend store':'Unsuspend');}
    if(curAction==='store.activate'){setCurAction('store.suspend');setCurLabel(label.includes('store')?'Suspend store':'Suspend');}
    if(redirectTo){router.push(redirectTo);router.refresh();}
    else router.refresh();
   }catch(e){
    setResult({error:true,text:e instanceof Error?e.message:'Network error — nothing was changed.'});
   }finally{
    busyRef.current=false;setBusy(false);
   }
  }}>{busy?'Working…':curLabel}</button>
  {result&&<span className={result.error?'error':'muted'} role={result.error?'alert':'status'}
   style={{fontSize:13,overflowWrap:'anywhere'}}>{result.text}</span>}
 </span>;
}
