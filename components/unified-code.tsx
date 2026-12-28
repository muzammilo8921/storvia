'use client';
/** One code box (Sebastian48): shoppers don't know/care whether their code
 * is a discount or a gift card — two boxes meant guessing, and a gift code
 * typed in the discount box just errored. One input + Apply tries the
 * discount preview first, then the gift-card preview; whichever the server
 * accepts is applied and labelled. Preview only — checkout re-validates.
 * Preserves DiscountApply behaviours: automatic-discount probe on mount,
 * ?discount= shared link, re-check when cart/email/shipping changes.
 * Multi-code comma lists stay supported by both preview endpoints. */
import {useEffect,useRef,useState} from 'react';
import type {AppliedDiscount} from './discount-apply';
import {discountStorageKey} from './discount-apply';
import type {AppliedGiftCard} from './gift-card-apply';
const norm=(c:unknown)=>String(c??'').trim().toUpperCase().replace(/\s+/g,'');

export function UnifiedCode({slug,currency,items,email,phone,shippingFee,country,totalDue,allowDiscount=true,allowGift=true,probeEmail='',discountValue,giftValue,onDiscountCode,onGiftCode,onDiscount,onGift}:{
 slug:string;currency:string;items:{productId:string;variantId?:string;sellingPlanId?:string;quantity:number}[];
 email?:string;phone?:string;shippingFee?:number;country?:string;totalDue?:number;
 allowDiscount?:boolean;allowGift?:boolean;probeEmail?:string;
 discountValue:string;giftValue:string;
 onDiscountCode:(v:string)=>void;onGiftCode:(v:string)=>void;
 onDiscount:(d:AppliedDiscount|null)=>void;onGift:(g:AppliedGiftCard|null)=>void;
}){
 const [value,setValue]=useState(discountValue||giftValue||'');
 const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');
 const [disc,setDisc]=useState<AppliedDiscount|null>(null);
 const [gift,setGift]=useState<AppliedGiftCard|null>(null);
 const seq=useRef(0);
 const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
 const phoneDigits=String(phone||'').replace(/\D/g,'');
 const cartKey=JSON.stringify(items)+'|'+(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email||'')?email:'')+'|'+phoneDigits.slice(-10)+'|'+(shippingFee||0)+'|'+(country||'');
 // Code is waiting on identity (per-customer / first-order code): keep it
 // in the box and re-check by itself once mobile/email is complete.
 const [needIdentity,setNeedIdentity]=useState(false);

 async function tryDiscount(codes:string[],quiet=false):Promise<boolean|'identity'|'disabled'>{
  const r=await fetch(`/api/s/${slug}/discount`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({code:codes[0]||'',codes,shippingFee,country:country||undefined,
    // Phone is identity too: email-optional COD shoppers have no email,
    // and per-customer codes fail closed without email OR mobile.
    email:email&&email.includes('@')?email:undefined,
    phone:phoneDigits.length>=7?phone:undefined,items})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d.ok){const a:AppliedDiscount={code:d.code||'',label:d.label,discount:d.discount,
    subtotal:d.subtotal,discountedSubtotal:d.discountedSubtotal,message:d.message,
    automatic:!!d.automatic,title:d.title,shippingDiscount:d.shippingDiscount||0,applied:d.applied||[],
    memberDiscount:d.memberDiscount||0,memberTitle:d.memberTitle||''};
   setDisc(a);onDiscount(a);if(codes.length)onDiscountCode(codes.join(','));return true}
  if(d.reason==='identity_required'){
   // Not a spelling mistake: say what is missing, keep the code in the
   // box, and stop (no gift-card guess, no generic invalid-code text).
   setNeedIdentity(true);
   if(!quiet)setMsg('Ye code check karne ke liye pehle upar apna mobile number likh dein (email hai to wo bhi chalega). Code yahin likha rahega — number mukammal hote hi khud check ho jayega. COD par email lazmi nahi, mobile number hi aapki pehchan hai.');
   return 'identity';}
  // Bad typed code: automatic/member saving still applies at checkout,
  // so keep it in the total instead of clearing the whole discount.
  if(codes.length&&d.discount>0&&Array.isArray(d.applied)&&d.applied.length){
   const a:AppliedDiscount={code:'',label:d.memberTitle||'',discount:d.discount,
    subtotal:d.subtotal,discountedSubtotal:d.discountedSubtotal,message:'',
    automatic:true,title:d.applied[0]?.title||'',shippingDiscount:d.shippingDiscount||0,
    applied:d.applied,memberDiscount:d.memberDiscount||0,memberTitle:d.memberTitle||''};
   setDisc(a);onDiscount(a);onDiscountCode('');}
  if(d.reason==='disabled')return 'disabled';
  if(!quiet&&d.reason==='min_order'&&d.shortfall>0)
   setMsg(`Code abhi nahi lag sakta — ${fmt(d.shortfall)} ki aur shopping kar lein to ye code lag jayega.`);
  return false;
 }
 async function tryGift(codes:string[]):Promise<boolean>{
  const r=await fetch(`/api/s/${slug}/gift-card`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(totalDue==null?{code:codes[0],codes}:{code:codes[0],codes,total:Math.max(0,totalDue)})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d.ok){const a:AppliedGiftCard={code:d.code,balance:d.balance,applied:d.applied,
    remainingBalance:d.remainingBalance,expiresAt:d.expiresAt??null,message:d.message,cards:d.cards||[]};
   setGift(a);onGift(a);onGiftCode(codes.join(','));return true}
  return false;
 }
 async function apply(raw:string,quiet=false){
  const codes=[...new Set(String(raw||'').split(',').map(norm).filter(Boolean))].slice(0,5);
  if(!codes.length&&!quiet){setMsg('Code likhein pehle.');return}
  const my=++seq.current;setBusy(true);if(!quiet)setMsg('');
  try{
   // GIFT-… shape goes straight to gift; anything else discount first.
   const giftFirst=codes.length>0&&codes.every(c=>c.startsWith('GIFT'));
   let ok:boolean|'identity'|'disabled'=false;
   if(giftFirst&&allowGift)ok=await tryGift(codes);
   if(!ok&&(codes.length?allowDiscount:true))ok=await tryDiscount(codes,quiet);
   if(ok==='disabled'){
    // Codes off at this store, but automatic/member still apply:
    // re-probe codeless so the total keeps that saving, then say so.
    await tryDiscount([],true);
    if(my!==seq.current)return;
    if(!quiet)setMsg('Is store par discount code nahi chalta — code hata dein. Member/automatic discount ho to woh khud lag jayega.');
    setBusy(false);return;}
   if(ok==='identity'){
    if(my!==seq.current)return;
    // Preview cannot promise this code yet; checkout re-validates with
    // the real phone/email and stays authoritative either way.
    setDisc(null);onDiscount(null);setBusy(false);return;}
   if(!ok&&!giftFirst&&allowGift&&codes.length)ok=await tryGift(codes);
   if(my!==seq.current)return;
   if(ok){setMsg('');setNeedIdentity(false)}
   else if(!quiet)setMsg(prev=>prev||'Ye code nahi chala — spelling check karke dobara likhein. Discount code ho ya gift card, yehi box dono ke liye hai.');
   else if(!codes.length){setDisc(null);onDiscount(null)}
  }catch{if(my===seq.current&&!quiet)setMsg('Code check nahi ho saka — internet check karke dobara try karein.')}
  if(my===seq.current)setBusy(false);
 }
 // Automatic discount probe / shared ?discount= link, once.
 const booted=useRef(false);
 useEffect(()=>{if(booted.current||!items.length)return;booted.current=true;
  let shared='';try{shared=norm(new URLSearchParams(window.location.search).get('discount')||'')
   ||norm(localStorage.getItem(discountStorageKey(slug))||'');
   if(shared)localStorage.setItem(discountStorageKey(slug),shared)}catch{}
  if(shared&&shared.length>=2&&allowDiscount){setValue(shared);void apply(shared)}
  else void apply('',true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[items.length]);
 // Cart/email/shipping changed under an applied discount: re-check quietly.
 const discCode=disc?.code;const discAuto=disc?.automatic;
 useEffect(()=>{if(!disc)return;const t=setTimeout(()=>{void apply(discAuto&&!discCode?'':(discCode||''),!!discAuto)},900);
  return()=>clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[cartKey]);
 const probedMemberEmail=useRef('');const memberProbeArmed=useRef(false);
 useEffect(()=>{const e=String(email||'').trim().toLowerCase();
  if(!probeEmail||e!==probeEmail.trim().toLowerCase()||disc)return;
  // First match is the boot probe's job; later matches (email cleared
  // then retyped) need a fresh probe or the member saving stays lost.
  if(!memberProbeArmed.current){memberProbeArmed.current=true;return}
  if(probedMemberEmail.current===e+cartKey)return;
  const t=setTimeout(()=>{probedMemberEmail.current=e+cartKey;void apply('',true)},700);
  return()=>clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[email,probeEmail,disc,cartKey]);
 useEffect(()=>{if(!needIdentity||!norm(value))return;
  if(phoneDigits.length<10&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email||''))return;
  const t=setTimeout(()=>{setNeedIdentity(false);void apply(value)},700);
  return()=>clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[needIdentity,phoneDigits,email]);
 // Gift applied/remaining split follows amount due locally (no refetch).
 const giftBalance=gift?.balance;
 useEffect(()=>{if(!gift||totalDue==null)return;
  const due=Math.max(0,Math.round(totalDue*100)/100);
  const nextApplied=Math.min(gift.balance,due);
  if(nextApplied===gift.applied)return;
  const next={...gift,applied:nextApplied,remainingBalance:Math.round((gift.balance-nextApplied)*100)/100};
  setGift(next);onGift(next);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[totalDue,giftBalance]);

 const chip=(label:string,amount:number,remove?:()=>void)=>(
  <p role="status" className="row between" style={{gap:10,flexWrap:'wrap',margin:'8px 0 0',background:'rgba(247,254,231,.8)',border:'1px solid #d9f99d',borderRadius:12,padding:'8px 12px'}}>
   <span style={{minWidth:0,overflowWrap:'anywhere'}}>{label} <b>− {fmt(amount)}</b>{!remove&&<span className="muted"> (khud lag gaya hai)</span>}</span>
   {remove&&<button type="button" onClick={remove} style={{background:'none',border:0,color:'#b91c1c',fontWeight:700,cursor:'pointer',minHeight:52,padding:'0 6px',textDecoration:'underline'}}>hata dein</button>}</p>);
 const showBox=allowDiscount||allowGift;
 return <div>
  {showBox&&<><label htmlFor={`code-${slug}`}>Discount ya gift card code <span className="muted" style={{fontWeight:400}}>(ek hi box hai)</span></label>
  <div className="row" style={{gap:8,flexWrap:'nowrap'}}>
   <input id={`code-${slug}`} className="input" autoComplete="off" autoCapitalize="characters" spellCheck={false}
    maxLength={260} placeholder="Apna discount / gift code likhein" value={value}
    style={{flex:1,minWidth:0,fontSize:16,minHeight:52}} aria-describedby={`code-msg-${slug}`}
    onChange={e=>{const v=e.target.value.toUpperCase();setValue(v);
     // Editing the box after a code applied must not leave the OLD code
     // in the total while the shopper sees a different code typed: clear
     // the applied preview + parent codes until Apply is tapped again.
     const typed=[...new Set(v.split(',').map(norm).filter(Boolean))].join(',');
     const appliedCodes=[disc?.code,gift?.code].filter(Boolean).join(',');
     if((disc||gift)&&typed!==appliedCodes){seq.current++;
      // dec28-next38: an AUTOMATIC discount is not the typed code —
      // editing the box must not kill it (total rose until reload).
      if(disc&&disc.code){setDisc(null);onDiscount(null);onDiscountCode('');
       setTimeout(()=>void apply('',true),0)}
      if(gift){setGift(null);onGift(null);onGiftCode('')}
      setMsg('Code badal gaya hai — purana code hata diya hai. Naya code lagane ke liye Code lagayein wala button dabayein, warna kul rakam baghair code ke hogi.')}
     else setMsg('')}}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void apply(value)}}}/>
   <button type="button" className="btn secondary" disabled={busy||norm(value).length<2}
    style={{minHeight:52,flex:'none'}} onClick={()=>void apply(value)}>{busy?'Check ho raha…':'Code lagayein'}</button>
  </div></>}
  <div id={`code-msg-${slug}`} aria-live="polite">
   {msg&&<p role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:600,fontSize:14}}>{msg}</p>}
   {disc&&chip(`${(disc.applied?.length?disc.applied.map(a=>a.code||a.title).join(' + '):(disc.code||disc.title||'Discount'))} lag gaya`,
     disc.discount+(disc.shippingDiscount||0),
     disc.code?()=>{seq.current++;setDisc(null);onDiscount(null);onDiscountCode('');setValue(gift?.code||'');setTimeout(()=>void apply('',true),0);setMsg('');try{localStorage.removeItem(discountStorageKey(slug))}catch{}}:undefined)}
   {gift&&chip(`Gift card ••${gift.code.slice(-4)} lag gaya — balance ${fmt(gift.balance)}, is order ke baad ${fmt(gift.remainingBalance)} bachega`,
     gift.applied,()=>{seq.current++;setGift(null);onGift(null);onGiftCode('');setValue(disc?.code||'');setMsg('')})}
  </div>
 </div>;
}
