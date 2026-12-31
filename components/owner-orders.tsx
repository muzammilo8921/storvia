'use client';
import CustomSelect from './custom-select';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import styles from './owner-orders.module.css';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {ownerOrderStatuses} from '@/lib/order-detail'; // dec31-next125
const plain=(s:string)=>s.replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());
// dec31-next125 (adaa): one human label everywhere on All orders —
// filter/By status printed raw ready_for_pickup while pills read
// "Ready for pickup".
export const ownerStatusLabel=plain;
export const ORDER_STATUSES=['pending','confirmed','ready_for_pickup','shipped','delivered','cancelled'];
const DOT:Record<string,string>={pending:'#f59e0b',confirmed:'#6d28d9',ready_for_pickup:'#0891b2',shipped:'#2563eb',delivered:'#16a34a',cancelled:'#dc2626'};
export function OwnerOrderStatus({id,status:statusRaw,number,reactivateBlocked=false}:{id:string;status:string;number?:string;reactivateBlocked?:boolean}){
 const status=typeof statusRaw==='string'&&statusRaw?statusRaw:'pending'; // corrupt status crashed plain()
 const router=useRouter();
 // Only moves the owner API accepts (next125): no Cancelled target and
 // no reactivation — those restock/refund/revoke in the seller
 // dashboard, a bare owner write skipped all of it.
 const options=ownerOrderStatuses(status);
 const [busy,setBusy]=useState(false);
 const busyRef=useRef(false); // state-only busy let a same-tick double change send two PATCHes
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
   <CustomSelect className={styles.select} aria-label="Order status" disabled={busy||options.length<2} value={val}
    onChange={async e=>{
     const next=e.target.value;
     if(busyRef.current||next===confirmed)return;
     busyRef.current=true;
     setVal(next);setBusy(true);setNote(null);
     try{
      const r=await fetch('/api/owner/orders',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,status:next})});
      const d=await r.json().catch(()=>({}));
      // ok:"false"/empty-200 showed Confirmed (next67); API echoes
      // number+status — another order's number is no proof (next81).
      if(!r.ok||d?.ok!==true||d?.status!==next||(number?String(d?.number)!==String(number):!(typeof d?.number==='string'||typeof d?.number==='number')||String(d.number)===''))throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Status change',permissionFrom:'an owner account',dataSafe:'The order status was not changed.'}));
      // The select itself now reads the new status — a "Saved ·
      // Confirmed" hint under it said the same fact twice.
      setConfirmed(next);setNote(null);router.refresh();
     }catch(err){
      setVal(confirmed);
      flash('err',err instanceof Error&&err.message.includes("didn't go through")?err.message:NETWORK_ERROR('Status change'));
     }finally{setBusy(false);busyRef.current=false}
    }}>{options.map(s=><option key={s} value={s}>{plain(s)}</option>)}
    {/* Current state outside the pickable list (e.g. refunded) must
        still show — else the select silently reads Pending. */}
    {!options.includes(val)&&<option value={val}>{plain(val)}</option>}</CustomSelect>
   {busy&&<span className={styles.spin} aria-hidden="true"/>}
  </span>
  {status==='cancelled'&&<span className={styles.lock}>
   {reactivateBlocked?'Refund on this order — it cannot be reactivated.':'Reactivate in the seller dashboard.'}
  </span>}
  <span aria-live="polite" className={`${styles.hint} ${busy||note?styles.show:''} ${note?styles[note.kind]:''}`}>
   {busy?'Saving…':note?`${note.kind==='ok'?'✓ ':''}${note.text}`:' '}
  </span>
 </span>
}
