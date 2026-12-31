'use client';
// Order next step (Adaa16A): one big thumb button for the one next action,
// with fulfilment / payment / verification as three separate plain lines.
// Status changes go through the same order update the list uses, so stock,
// emails and order updates stay in one place.
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {orderNextAction,orderStatusMeaning,paymentMeaning,verificationMeaning} from '@/lib/seller-human';
import {OrderStatusPill,acquireOrderLock,releaseOrderLock} from './order-detail-status';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

export function OrderNextAction({slug,id,status:statusRaw,paymentMethod:pmRaw,paymentStatus:psRaw,shippingMethod,hasCourier,codConfirmed}:{
 slug:string;id:string;status:string;paymentMethod:string;paymentStatus:string;
 shippingMethod?:string;hasCourier?:boolean;codConfirmed?:boolean}){
 const status=typeof statusRaw==='string'&&statusRaw?statusRaw:'pending';
 const paymentMethod=typeof pmRaw==='string'?pmRaw:'';
 const paymentStatus=typeof psRaw==='string'?psRaw:'';
 const router=useRouter();
 const [busy,setBusy]=useState(false);const [err,setErr]=useState('');const [msg,setMsg]=useState('');
 // After the refresh the status (and next button) moved on, but "Done"
 // stayed under the new button as if that step was already done.
 useEffect(()=>{setMsg('');setErr('')},[status]);
 const next=orderNextAction(status,{shippingMethod,hasCourier});
 const verify=verificationMeaning({method:paymentMethod,paymentStatus,status,codConfirmed});
 // COD not yet confirmed with the customer: checking IS the next step.
 // The big button goes there first; confirming/dispatching anyway stays
 // available, smaller, so the two never read as equal choices.
 const codCheckFirst=!!verify&&(paymentMethod||'cod').toLowerCase()==='cod'&&!codConfirmed
  &&['pending','confirmed'].includes(status)&&!!next.label;

 /* Scroll-target buttons were dead when the section was not on the
    page: tap, nothing, no word (next92 probe). Say so plainly. */
 const jumpTo=(id:string,what:string)=>{
  const el=document.getElementById(id);
  if(!el){setErr(`${what} section is not on this page — refresh and try again. Nothing was changed.`);return;}
  setErr('');el.scrollIntoView({behavior:'smooth',block:'start'});
  if(!el.hasAttribute('tabindex'))el.setAttribute('tabindex','-1');
  el.focus?.({preventScroll:true});};
 async function act(){
  if(!next.action||busy)return;
  if(codCheckFirst){jumpTo('cod-confirmation','Customer confirmation');return;}
  await doAct();
 }
 async function doAct(){
  if(!next.action)return;
  if(next.action==='courier'){jumpTo('courier-booking','Courier booking');return;}
  if(!acquireOrderLock(slug,id))return;
  setBusy(true);setErr('');setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/orders/${encodeURIComponent(id)}`,{
    method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({status:next.action})});
   const d=await r.json().catch(()=>({}));
   // ok:"false" read "Done — order updated." (next67); require echo.
   if(!r.ok||d?.ok!==true||d?.data?.status!==next.action){setErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Order update',dataSafe:'The order was not changed.'}));return;}
   setMsg('Done — order updated.');
   router.refresh();
  }catch{setErr(NETWORK_ERROR('Order update')+' The order was not changed.');}
  finally{setBusy(false);releaseOrderLock(slug,id);}
 }

 const line=(label:string,text:string)=>(
  <p style={{margin:'6px 0 0',display:'flex',gap:8,flexWrap:'wrap'}}>
   <b style={{flex:'0 0 92px'}}>{label}</b><span style={{flex:'1 1 160px',minWidth:0}}>{text}</span></p>);

 return <section className="card" aria-label="Next step" style={{marginTop:18}}>
  <div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'center'}}>
   <h3 style={{margin:0}}>Next step</h3><OrderStatusPill status={status}/>
  </div>
  {line('Order',orderStatusMeaning(status))}
  {line('Payment',paymentMeaning(paymentMethod,paymentStatus))}
  {verify&&line('Check first',verify)}
  {next.label&&<button type="button" className="btn" disabled={busy} onClick={act}
   style={{marginTop:14,width:'100%',minHeight:54,justifyContent:'center',fontSize:16,fontWeight:800}}>
   {busy?'Updating…':codCheckFirst?'Call / WhatsApp customer first ↓':next.label}</button>}
  {codCheckFirst&&<button type="button" className="btn secondary" disabled={busy} onClick={doAct}
   style={{marginTop:8,width:'100%',minHeight:44,justifyContent:'center'}}>
   {next.label} without calling</button>}
  {msg&&<p role="status" style={{marginTop:10,color:'#166534',fontWeight:700}}>{msg}</p>}
  {err&&<p role="alert" style={{marginTop:10,color:'#991b1b',fontWeight:700}}>{err}</p>}
 </section>;
}
