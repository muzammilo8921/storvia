'use client';
/**
 * Owner → Stores actions (suspend / activate / delete).
 * First real call sites for the mounted ModalProvider + ToastProvider:
 * glass confirm dialog via useConfirm() instead of window.confirm, and
 * toast.success/error instead of window.alert / silent refresh.
 * Deleting from the detail page navigates back to the list — a plain
 * router.refresh() there re-renders a deleted store and 404s.
 */
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useConfirm} from './modal-drawer';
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
 const [busy,setBusy]=useState(false);
 const [curAction,setCurAction]=useState<StoreAction>(action);
 const [curLabel,setCurLabel]=useState(label);
 useEffect(()=>{setCurAction(action);setCurLabel(label)},[action,label]);
 const busyRef=useRef(false); // guard double-clicks before state lands
 const copy=COPY[curAction];
 return <button type="button" className={copy.danger?'btn danger small':'btn secondary small'}
  disabled={busy} aria-busy={busy||undefined}
  aria-label={`${curLabel} — ${storeName}`}
  onClick={async()=>{
   if(busyRef.current)return;
   const ok=await confirm({title:copy.confirmTitle(storeName),description:copy.confirmBody,
    confirmLabel:copy.confirmLabel,cancelLabel:'Keep as is',danger:copy.danger});
   if(!ok)return;
   busyRef.current=true;setBusy(true);
   try{
    const password=curAction!=='store.activate'?(prompt('Enter your owner password to confirm:')||''):'';
    if(curAction!=='store.activate'&&!password){toast.warning('Nothing changed — password not entered, so '+(curAction==='store.delete'?'the store was NOT deleted.':'the store was not suspended.'));return;}
    const r=await fetch('/api/owner',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action:curAction,id:storeId,password})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'That did not work. Please try again.');
    toast.success(copy.done(storeName));
    // Flip Suspend <-> Unsuspend immediately, without waiting for refresh.
    if(curAction==='store.suspend'){setCurAction('store.activate');setCurLabel(label.includes('store')?'Unsuspend store':'Unsuspend');}
    if(curAction==='store.activate'){setCurAction('store.suspend');setCurLabel(label.includes('store')?'Suspend store':'Suspend');}
    if(redirectTo){router.push(redirectTo);router.refresh();}
    else router.refresh();
   }catch(e){
    toast.error(e instanceof Error?e.message:'Network error — nothing was changed.');
   }finally{
    busyRef.current=false;setBusy(false);
   }
  }}>{busy?'Working…':curLabel}</button>;
}
