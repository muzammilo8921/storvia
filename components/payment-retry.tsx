'use client';
import {useEffect,useRef,useState} from 'react';
import {PhoneInput} from './country-select';
import {phoneReadback} from './storefront';
/** Resume payment for an unpaid online order (POST checkout/retry).
 *  The API requires order number + email + the EXACT phone on the order
 *  (digits compared, country code included) — email alone never starts a
 *  payment session. PhoneInput emits the same +<dial> <number> shape the
 *  checkout stored, so re-entering the same number matches exactly. */
export function PaymentRetryForm({slug,initialNumber='',initialEmail='',defaultOpen=false}:
 {slug:string;initialNumber?:string;initialEmail?:string;defaultOpen?:boolean}){
 const [open,setOpen]=useState(defaultOpen);
 const [number,setNumber]=useState(initialNumber);
 const [email,setEmail]=useState(initialEmail);
 const [phone,setPhone]=useState('');
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 // Wallet/bank app-switch: keep order no. + email for this tab session so
 // coming back does not mean typing everything again. Phone not saved.
 useEffect(()=>{try{const d=JSON.parse(sessionStorage.getItem(`storvia-retry-${slug}`)||'null');
   if(d){if(!initialNumber&&d.number)setNumber(d.number);if(!initialEmail&&d.email)setEmail(d.email)}}catch{}},[slug]); // eslint-disable-line
 useEffect(()=>{try{sessionStorage.setItem(`storvia-retry-${slug}`,JSON.stringify({number,email}))}catch{}},[slug,number,email]);
 return <form className="card" style={{maxWidth:560,margin:'20px auto 0',textAlign:'start'}}
  onSubmit={async e=>{e.preventDefault();if(busyRef.current)return;busyRef.current=true;setBusy(true);setErr('');
   try{const r=await fetch(`/api/s/${slug}/checkout/retry`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({orderNumber:number.trim(),email:email.trim(),phone})});
    const d=await r.json().catch(()=>({}));
    if(r.ok&&d.paymentForm){const f=document.createElement('form');f.method='POST';
     f.action=d.paymentForm.action;
     for(const [k,v] of Object.entries(d.paymentForm.fields||{})){
      const i=document.createElement('input');i.type='hidden';i.name=k;
      i.value=String(v);f.appendChild(i)}
     document.body.appendChild(f);f.submit();return}
    if(r.ok&&d.redirectUrl){window.location.href=d.redirectUrl;return}
    busyRef.current=false;setBusy(false);
    setErr(r.status===404
     ?'No unpaid order matches that order number, email and phone. Check the phone is exactly the one used at checkout, country code included.'
     :(d.error||'Payment could not start. Please try again.'));
   }catch{busyRef.current=false;setBusy(false);setErr('Network error — please try again.')}}}>
  <h2 style={{marginTop:0}}>Complete your payment</h2>
  {!open&&<><p className="muted" style={{marginTop:0}}>Payment pending for an online order?</p>
  <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',minHeight:52}}
   onClick={()=>setOpen(true)}>Resume payment</button></>}
  {open&&<><p className="muted" style={{marginTop:0}}>Ye <b>dobara payment nahi</b> hai — sirf pending payment complete hoga, naya order nahi banega. Agar paisay kat chuke hain to dobara pay na karein; kuch minute ruk kar order track karein.</p>
  {err&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere'}}>{err}</div>}
  <label htmlFor="pr-number">Order number</label>
  <input id="pr-number" className="input" required placeholder="SV-…" autoComplete="off"
   value={number} onChange={e=>setNumber(e.target.value)}/>
  <label htmlFor="pr-email">Email</label>
  <input id="pr-email" className="input" type="email" required autoComplete="email" inputMode="email"
   placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/>
  <div style={{minWidth:0}}><label htmlFor="pr-phone">Phone used at checkout</label>
   <PhoneInput id="pr-phone" required value={phone} onChange={setPhone}/></div>
  <p className="muted" style={{fontSize:13}}>Must match the phone on the order exactly, country code included.
   {phone&&<> Number check: <b dir="ltr">{phoneReadback(phone).display}</b></>}</p>
  <p className="muted" style={{fontSize:13}}>COD par switch karna hai? Yahan se payment method change nahi hota — store se WhatsApp / call par keh dein, wo order par note kar dein ge.</p>
  <button className="btn" disabled={busy} style={{width:'100%',justifyContent:'center',minHeight:52}}>
   {busy?'Starting payment…':'Resume payment'}</button></>}
 </form>;
}
