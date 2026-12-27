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
    // Never show raw server English to the shopper; map by status.
    setErr(r.status===404
     ?'Is order number, mobile number aur email par koi pending payment wala order nahi mila. Mobile number wahi likhein jo checkout par diya tha, country code ke saath.'
     :r.status===429?'Bohat zyada koshish ho gayi hai — kuch minute ruk kar dobara try karein. Paisay nahi katay.'
     :r.status===409?'Yeh order ab pending payment mein nahi hai — ho sakta hai payment ho chuki ho. Dobara pay na karein, pehle order track karein.'
     :'Payment shuru nahi ho saki — details check karke dobara try karein. Paisay nahi katay.');
   }catch{busyRef.current=false;setBusy(false);setErr('Internet ka masla hai — dobara try karein.')}}}>
  <h2 style={{marginTop:0}}>Pending payment mukammal karein</h2>
  {!open&&<><p className="muted" style={{marginTop:0}}>Online order ki payment pending hai?</p>
  <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',minHeight:52}}
   onClick={()=>setOpen(true)}>Payment dobara shuru karein</button></>}
  {open&&<><p className="muted" style={{marginTop:0}}>Ye <b>dobara payment nahi</b> hai — sirf pending payment complete hoga, naya order nahi banega. Agar paisay kat chuke hain to dobara pay na karein; kuch minute ruk kar order track karein.</p>
  {err&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere'}}>{err}</div>}
  <label htmlFor="pr-number">Order number</label>
  <input id="pr-number" className="input" required placeholder="SV-…" autoComplete="off" style={{minHeight:52,fontSize:16}}
   value={number} onChange={e=>setNumber(e.target.value)}/>
  <div style={{minWidth:0}}><label htmlFor="pr-phone">Mobile number (jo checkout par diya tha)</label>
   <PhoneInput id="pr-phone" strictMobile required value={phone} onChange={setPhone}/></div>
  <label htmlFor="pr-email">Email (jo checkout par diya tha)</label>
  <p className="muted" style={{fontSize:13,margin:'0 0 6px'}}>Online payment ke liye email lazmi hai taake payment sirf aapke order par lage. COD order ke liye email lazmi nahi hota.</p>
  <input id="pr-email" className="input" type="email" required autoComplete="email" inputMode="email" style={{minHeight:52,fontSize:16}}
   placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/>
  <p className="muted" style={{fontSize:13}}>Number bilkul wahi ho jo order par hai, country code ke saath.
   {phone&&<> Number check kar lein: <b dir="ltr">{phoneReadback(phone).display}</b></>}</p>
  <p className="muted" style={{fontSize:13}}>COD par switch karna hai? Yahan se payment method change nahi hota — store se WhatsApp / call par keh dein, wo order par note kar dein ge.</p>
  <button className="btn" disabled={busy} style={{width:'100%',justifyContent:'center',minHeight:52}}>
   {busy?'Payment shuru ho rahi hai…':'Payment mukammal karein'}</button></>}
 </form>;
}
