'use client';
import {useEffect,useRef,useState} from 'react';
import {shopperFetch,CHECKOUT_TIMEOUT_MS} from '@/lib/shopper-fetch'; // dec30-next90 latka payment-retry
import {PhoneInput} from './country-select';
import {phoneReadback} from './storefront';
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {shopperEmailOk,shopperPhoneOk,focusShopperField} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import {isBlankText} from '@/lib/shopper-blank';
import {cleanEmailPaste,cleanOrderNumberPaste,overLongOrderNumber,overLongOrderNumberMsg,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next145 // dec31-next127 WhatsApp paste nishan: tracking/account par next92 se saaf, yahan reh gaya tha — sahi order par "pending order nahi mila" jhoot, dobara pay ka darr
/** Resume payment for an unpaid online order (POST checkout/retry).
 *  The API requires order number + email + the EXACT phone on the order
 *  (digits compared, country code included) — email alone never starts a
 *  payment session. PhoneInput emits the same +<dial> <number> shape the
 *  checkout stored, so re-entering the same number matches exactly. */
export function PaymentRetryForm({slug:rawSlug,initialNumber:rawNumber='',initialEmail:rawEmail='',defaultOpen:rawOpen=false,codEnabled:rawCod}:
 {slug:string;initialNumber?:string;initialEmail?:string;defaultOpen?:boolean;codEnabled?:boolean}){ // dec29-next76: COD band store par switch ka mashwara jhoot tha
 // dec30-next80: codEnabled/defaultOpen 'false' string sach ban jata tha
 // (COD band par switch mashwara, band form khula); object number/email
 // session poison submit crash karta tha.
 const slug=typeof rawSlug==='string'?rawSlug:'';
 const codEnabled=rawCod===true?true:rawCod===false||rawCod==='false'||rawCod==='off'||rawCod===0?false:undefined;
 const initialNumber=typeof rawNumber==='string'?cleanOrderNumberPaste(rawNumber):''; // dec31-next145: slice(0,40) sahi 41-80 harf wala number chup chaap kaat deta tha
 const initialEmail=typeof rawEmail==='string'?cleanEmailPaste(rawEmail):''; // dec31-next146: slice(0,254) asal lambai kaat deta tha, had 200 hai
 const [open,setOpen]=useState(rawOpen===true);
 const [number,setNumber]=useState(initialNumber);
 const [email,setEmail]=useState(initialEmail);
 const [phone,setPhone]=useState('');
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 // Wallet/bank app-switch: keep order no. + email for this tab session so
 // coming back does not mean typing everything again. Phone not saved.
 useEffect(()=>{try{const d=JSON.parse(sessionStorage.getItem(`storvia-retry-${slug}`)||'null');
   if(d&&typeof d==='object'){if(!initialNumber&&typeof d.number==='string')setNumber(cleanOrderNumberPaste(d.number)); // dec31-next145: session number bhi slice(0,40) se kat jata tha
   if(!initialEmail&&typeof d.email==='string')setEmail(cleanEmailPaste(d.email))}}catch{}},[slug]); // eslint-disable-line dec31-next146 session email slice(0,254) se kat jata tha
 useEffect(()=>{try{sessionStorage.setItem(`storvia-retry-${slug}`,JSON.stringify({number,email}))}catch{}},[slug,number,email]);
 return <form className="card" noValidate style={{maxWidth:560,margin:'20px auto 0',textAlign:'start'}}
  onSubmit={async e=>{e.preventDefault();if(busyRef.current)return;
   if(isBlankText(number)){setErr('Order number khaali hai — confirmation wala order number (SV-…) likhein. Paisay nahi katay, payment shuru nahi hui.');focusShopperField('pr-number');return}
   const overRetryNum=overLongOrderNumber(number,80); // dec31-next145: retry had 80 hai, lamba number "pending order nahi mila" khata tha
   if(overRetryNum){setErr(overLongOrderNumberMsg(number,overRetryNum,80,'Payment shuru nahi hui.'));focusShopperField('pr-number');return}
   if(isBlankText(phone)){setErr('Mobile number khaali hai — wahi mobile number likhein jo checkout par diya tha, country code ke saath. Paisay nahi katay, payment shuru nahi hui.');focusShopperField('pr-phone');return}
   if(!shopperPhoneOk(phone)){setErr('Mobile number theek nahi lag raha — Pakistan ka mobile 03 se shuru, kul 11 digits hota hai (masalan 0300 1234567). Wahi number likhein jo checkout par diya tha. Paisay nahi katay.');focusShopperField('pr-phone');return}
   const overRetryEmail=overLongEmail(email,200); // dec31-next146: retry email had 200 hai, lamba email generic details-blame khata tha
   if(overRetryEmail){setErr(overLongEmailMsg(email,overRetryEmail,200,'Payment shuru nahi hui.'));focusShopperField('pr-email');return}
   if(isBlankText(email)){setErr('Email ka khaana khaali hai — wahi email likhein jo checkout par diya tha, maslan naam@gmail.com. Paisay nahi katay, payment shuru nahi hui.');focusShopperField('pr-email');return}
   if(!shopperEmailOk(email)){setErr(`"${email.trim().slice(0,60)}" email theek nahi lag raha — wahi email likhein jo checkout par diya tha, maslan naam@gmail.com. Paisay nahi katay, payment shuru nahi hui.`);focusShopperField('pr-email');return}
   // dec30-next99: band internet par payment shuru hui hi nahi —
   // 'shuru hua ya nahi tay nahi' wala darr jhoot tha.
   if(shopperOffline()){setErr('Internet band hai — payment shuru nahi hui, paisay nahi katay. Details yahin hain; internet on karke dobara dabayein.');return}
   busyRef.current=true;setBusy(true);setErr('');
   try{const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/checkout/retry`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({orderNumber:cleanOrderNumberPaste(number),email:cleanEmailPaste(email),phone})},CHECKOUT_TIMEOUT_MS); // dec29-next73: paste wala space/chhota harf track ki tarah saaf
    const d=await r.json().catch(()=>({}));
    // dec29-next73: corrupt echo ka javascript:/data: redirect chal
    // jata tha, fields object na ho to ajeeb form banta tha. Sirf
    // https ya isi site ka path, fields sirf primitive values.
    const safeUrl=(u:any)=>{if(typeof u!=='string'||!u.trim())return false;
     const v=u.trim();if(v.startsWith('/')&&!v.startsWith('//'))return true;
     try{return new URL(v).protocol==='https:'}catch{return false}};
    // dec30-next75b: ok:false ke saath redirect/form aa jaye to bhi
    // payment shuru samajh kar bhej deta tha — checkout next77 jaisa sach.
    if(r.ok&&(d?.ok===false||d?.ok==='false')){busyRef.current=false;setBusy(false);
     setErr('Payment shuru hua ya nahi, tay nahi hai — paisay kat gaye hon to dobara pay na karein. Kuch minute ruk kar order track karein, pending dikhe tab hi dobara try karein.');return}
    if(r.ok&&d.paymentForm&&safeUrl(d.paymentForm.action)
     &&d.paymentForm.fields&&typeof d.paymentForm.fields==='object'&&!Array.isArray(d.paymentForm.fields)
     &&Object.values(d.paymentForm.fields).every(v=>['string','number','boolean'].includes(typeof v))){
     const f=document.createElement('form');f.method='POST';
     f.action=d.paymentForm.action;
     for(const [k,v] of Object.entries(d.paymentForm.fields)){
      const i=document.createElement('input');i.type='hidden';i.name=k;
      i.value=String(v);f.appendChild(i)}
     document.body.appendChild(f);f.submit();return}
    if(r.ok&&safeUrl(d.redirectUrl)){window.location.href=d.redirectUrl;return}
    busyRef.current=false;setBusy(false);
    // dec29-next65: ok lekin na form na redirect, ya 5xx — details-blame
    // jhoot tha aur session shuru ho chuka ho sakta hai.
    if(r.ok||r.status>=500){setErr('Store ki taraf se masla hai — payment shuru hua ya nahi, tay nahi hai. Paisay kat gaye hon to dobara pay na karein; kuch minute ruk kar order track karein, pending dikhe tab hi dobara try karein.');return}
    // Never show raw server English to the shopper; map by status.
    setErr(r.status===404
     ?'Is order number, mobile number aur email par koi pending payment wala order nahi mila — paisay nahi katay. Mobile number wahi likhein jo checkout par diya tha, country code ke saath.'
     :r.status===429?'Bohat zyada koshish ho gayi hai — kuch minute ruk kar dobara try karein. Paisay nahi katay.'
     :r.status===409?'Yeh order ab pending payment mein nahi hai — ho sakta hai payment ho chuki ho. Dobara pay na karein, pehle order track karein.'
     :'Payment shuru nahi ho saki — details check karke dobara try karein. Paisay nahi katay.');
   }catch{busyRef.current=false;setBusy(false);/* dec29-next58: shuru hua ya nahi tay nahi — dobara pay wala loop band */setErr('Internet ka masla hai — payment shuru hua ya nahi, ye tay nahi. Paisay kat gaye hon to dobara pay na karein; kuch minute ruk kar order track karein, pending dikhe tab hi dobara try karein.')}}}>
  <h2 style={{marginTop:0}}>Pending payment mukammal karein</h2>
  {!open&&<><p className="muted" style={{marginTop:0}}>Online order ki payment pending hai?</p>
  <button type="button" className="btn secondary" style={{width:'100%',justifyContent:'center',minHeight:52}}
   onClick={()=>setOpen(true)}>Payment dobara shuru karein</button></>}
  {open&&<><p className="muted" style={{marginTop:0}}>Ye <b>dobara payment nahi</b> hai — sirf pending payment complete hoga, naya order nahi banega. Agar paisay kat chuke hain to dobara pay na karein; kuch minute ruk kar order track karein.</p>
  {err&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere'}}>{err}</div>}
  <label htmlFor="pr-number">Order number</label>
  <input id="pr-number" name="order-number" className="input" required placeholder="SV-…" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="next" style={{minHeight:52,fontSize:16}}
   value={number} onChange={e=>{setNumber(cleanOrderNumberPaste(e.target.value));setErr('')}}/>
  <div style={{minWidth:0}}><label htmlFor="pr-phone">Mobile number (jo checkout par diya tha)</label>
   <PhoneInput id="pr-phone" name="tel" enterKeyHint="next" strictMobile required value={phone} onChange={v=>{setPhone(v);setErr('')}}/></div>
  <label htmlFor="pr-email">Email (jo checkout par diya tha)</label>
  <p className="muted" style={{fontSize:13,margin:'0 0 6px'}}>Online payment ke liye email lazmi hai taake payment sirf aapke order par lage.{codEnabled===false?' Is store par COD nahi hai.':' COD order ke liye email lazmi nahi hota.'}</p>
  <input id="pr-email" name="email" className="input" type="email" required autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" style={{minHeight:52,fontSize:16}}
   placeholder="you@example.com" value={email} onChange={e=>{setEmail(cleanEmailPaste(e.target.value));setErr('')}}/>
  <p className="muted" style={{fontSize:13}}>Number bilkul wahi ho jo order par hai, country code ke saath.
   {phone&&<> Number check kar lein: <b dir="ltr">{phoneReadback(phone).display}</b></>}</p>
  {codEnabled!==false&&<p className="muted" style={{fontSize:13}}>COD par switch karna hai? Yahan se payment method change nahi hota — store se WhatsApp / call par keh dein, wo order par note kar dein ge.</p>}
  <button className="btn" disabled={busy} style={{width:'100%',justifyContent:'center',minHeight:52}}>
   {busy?'Payment shuru ho rahi hai…':'Payment mukammal karein'}</button></>}
 </form>;
}
