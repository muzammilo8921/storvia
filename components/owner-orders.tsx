'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import styles from './owner-orders.module.css';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
const plain=(s:string)=>s.replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
export const ORDER_STATUSES=['pending','confirmed','shipped','delivered','cancelled'];
const DOT:Record<string,string>={pending:'#f59e0b',confirmed:'#6d28d9',shipped:'#2563eb',delivered:'#16a34a',cancelled:'#dc2626'};
export function OwnerOrderStatus({id,status,number}:{id:string;status:string;number?:string}){
 const router=useRouter();const confirm=useConfirm();
 const [busy,setBusy]=useState(false);
 const [val,setVal]=useState(status);
 // Last server-confirmed status: a failed change reverts here, not to the
 // (possibly stale) prop captured before an earlier successful change.
 const [confirmed,setConfirmed]=useState(status);
 const [note,setNote]=useState<{kind:'ok'|'err';text:string}|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{setVal(status);setConfirmed(status)},[status]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
 const flash=(kind:'ok'|'err',text:string)=>{
  setNote({kind,text});
  if(timer.current)clearTimeout(timer.current);
  timer.current=setTimeout(()=>setNote(null),kind==='ok'?2600:5200);
 };
 return <span className={styles.wrap}>
  <span className={styles.pill}>
   <span className={styles.dot} style={{background:DOT[val]||'#9ca3af'}} aria-hidden="true"/>
   <CustomSelect className={styles.select} aria-label="Order status" disabled={busy} value={val}
    onChange={async e=>{
     const next=e.target.value;
     if(busy||next===confirmed)return;
     // Show the picked value + lock the select while the glass confirm is
     // open; declining restores `confirmed` (a different value, so React
     // re-renders and the controlled select visibly resets).
     setVal(next);setBusy(true);setNote(null);
     if(next==='cancelled'){
      const ok=await confirm({title:`Cancel order${number?` ${number}`:''}?`,danger:true,
       description:'The customer will see this order as cancelled. You can change the status back afterwards.',
       confirmLabel:'Cancel order',cancelLabel:'Keep order'});
      if(!ok){setVal(confirmed);setBusy(false);return}
     }
     try{
      const r=await fetch('/api/owner/orders',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,status:next})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(humanError({status:r.status,action:'Status change',permissionFrom:'an owner account',dataSafe:'The order status was not changed.'}));
      setConfirmed(next);flash('ok',`Saved · ${plain(next)}`);router.refresh();
     }catch(err){
      setVal(confirmed);
      flash('err',err instanceof Error&&err.message.includes("didn't go through")?err.message:NETWORK_ERROR('Status change'));
     }finally{setBusy(false)}
    }}>{ORDER_STATUSES.map(s=><option key={s} value={s}>{plain(s)}</option>)}
    {/* Current state outside the pickable list (e.g. refunded) must
        still show — else the select silently reads Pending. */}
    {!ORDER_STATUSES.includes(val)&&<option value={val}>{plain(val)}</option>}</CustomSelect>
   {busy&&<span className={styles.spin} aria-hidden="true"/>}
  </span>
  <span aria-live="polite" className={`${styles.hint} ${busy||note?styles.show:''} ${note?styles[note.kind]:''}`}>
   {busy?'Saving…':note?`${note.kind==='ok'?'✓ ':''}${note.text}`:' '}
  </span>
 </span>
}
