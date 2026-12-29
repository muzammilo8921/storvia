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
import {currencyExponent} from '@/lib/markets'; // dec29-next55: JPY/KWD rakam exponent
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
 // dec29-next55: stacked codes — primary code alone made any edit/
 // recheck/remove silently drop the rest of the applied list.
 const [discCodes,setDiscCodes]=useState<string[]>([]);
 const [giftCodes,setGiftCodes]=useState<string[]>([]);
 const noteRef=useRef('');const partialRef=useRef<string[]>([]);
 const seq=useRef(0);
 const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`;
 const phoneDigits=String(phone||'').replace(/\D/g,'');
 const cartKey=JSON.stringify(items)+'|'+(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email||'')?email:'')+'|'+phoneDigits.slice(-10)+'|'+(shippingFee||0)+'|'+(country||'');
 // Code is waiting on identity (per-customer / first-order code): keep it
 // in the box and re-check by itself once mobile/email is complete.
 const [needIdentity,setNeedIdentity]=useState(false);

 async function tryDiscount(codes:string[],quiet=false):Promise<boolean|'identity'|'disabled'|'partial'>{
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
   setDisc(a);onDiscount(a);
   const okCodes=(d.applied||[]).filter((x:any)=>x.code).map((x:any)=>x.code);
   setDiscCodes(okCodes);if(codes.length)onDiscountCode(okCodes.join(','));
   // Combine-dropped stacked code: name it — chip kul sirf lage hue
   // codes ka hai, doosra code khamoshi se gayab nahi hona chahiye.
   const dropped=(d.dropped||[]).map((x:any)=>x.code).filter(Boolean);
   if(dropped.length)noteRef.current=`${dropped.join(', ')} code doosre code ke saath nahi lagta — sirf ${okCodes.join(', ')||'automatic discount'} laga hai, kul rakam usi hisaab se hai.`;
   return true}
  // dec29-next51: codeless (automatic/member) saving identity/bad-code par
  // bhi checkout par lagti hai — pehle wo total mein rakhein.
  const codeless=(keepCode=false)=>{if(codes.length&&d.discount>0&&Array.isArray(d.applied)&&d.applied.length){
   const a:AppliedDiscount={code:'',label:d.memberTitle||'',discount:d.discount,
    subtotal:d.subtotal,discountedSubtotal:d.discountedSubtotal,message:'',
    automatic:true,title:d.applied[0]?.title||'',shippingDiscount:d.shippingDiscount||0,
    applied:d.applied,memberDiscount:d.memberDiscount||0,memberTitle:d.memberTitle||''};
   setDisc(a);onDiscount(a);setDiscCodes([]);if(!keepCode)onDiscountCode('');return true}return false};
  // dec29-next55: ek code laga, doosra nahi — laga hua rakhein, bura
  // code form se hata dein (warna checkout poora order reject karta
  // hai), aur baaki codes gift card ke tor par bhi try hon ge.
  const partialCodes=(d.appliedAll||[]).filter((x:any)=>x.code).map((x:any)=>x.code);
  if(codes.length&&partialCodes.length&&d.reason!=='identity_required'&&d.reason!=='disabled'){
   const a:AppliedDiscount={code:partialCodes[0],label:'',discount:d.discountTotal||0,
    subtotal:d.subtotal,discountedSubtotal:Math.max(0,(d.subtotal||0)-(d.discountTotal||0)),message:'',
    automatic:false,title:'',shippingDiscount:d.shippingDiscountTotal||0,
    applied:d.appliedAll,memberDiscount:d.memberDiscount||0,memberTitle:d.memberTitle||''};
   setDisc(a);onDiscount(a);setDiscCodes(partialCodes);partialRef.current=partialCodes;onDiscountCode(partialCodes.join(','));}
  if(d.reason==='identity_required'){codeless(true); // typed code checkout ke liye parent mein rahe
   // Not a spelling mistake: say what is missing, keep the code in the
   // box, and stop (no gift-card guess, no generic invalid-code text).
   setNeedIdentity(true);
   if(!quiet)setMsg('Ye code check karne ke liye pehle upar apna mobile number likh dein (email hai to wo bhi chalega). Code yahin likha rahega — number mukammal hote hi khud check ho jayega. COD par email lazmi nahi, mobile number hi aapki pehchan hai.');
   return 'identity';}
  if(!codeless()&&codes.length&&d.reason&&d.reason!=='disabled'){
   // Engine ka faisla hai code ab nahi lagta (cart badal gaya) — purana
   // chip/total stale tha. 429/5xx (reason nahi) par purana rehne dein.
   setDisc(null);onDiscount(null);setDiscCodes([]);}
  if(d.reason==='disabled')return 'disabled';
  if(!quiet&&codes.length){
   const raw=String(d.error||'');
   if(d.reason==='min_order'&&d.shortfall>0)
    setMsg(`Code abhi nahi lag sakta — is code wali cheezon ki ${fmt(d.shortfall)} ki aur shopping kar lein to ye code lag jayega.`);
   else if(d.reason==='min_qty')
    setMsg(`Ye code kam se kam ${d.minQty||'kuch'} cheezon par lagta hai — cart mein aur add karein, ya code hata kar order kar dein.`);
   else if(d.reason==='max_order')
    setMsg(`Ye code sirf ${fmt(d.maxOrder||0)} tak ke order par lagta hai — is cart par nahi lagega. Code hata kar order kar dein.`);
   else if(d.reason==='per_customer_limit')
    setMsg('Ye code aap pehle istemal kar chuke hain — dobara nahi lagega. Code hata kar order kar dein.');
   else if(/first orders only/i.test(raw))
    setMsg('Ye code sirf pehle order par hai — code hata kar order kar dein.');
   else if(/not available in your country/i.test(raw))
    setMsg('Ye code is mulk / sheher ke order par nahi lagta — code hata kar order kar dein.');
   else if(/not available for this email/i.test(raw))
    setMsg('Ye code is email ke liye nahi hai — wahi email likhein jis par code mila tha, ya code hata kar order kar dein.');
   else if(d.reason==='not_eligible'||d.reason==='no_eligible'||d.reason==='no_saving'||/does not apply|no saving/i.test(raw))
    setMsg('Ye code in cheezon par nahi lagta — code hata kar order kar dein, ya wo cheezein add karein jin par code hai.');
   else if(/too many/i.test(raw))
    setMsg('Bohat zyada koshish ho gayi hai — kuch minute ruk kar code dobara check karein. Paisay nahi katay.');
   else if(/choose a variant for (.+?)\.?$/i.test(raw))
    setMsg(`"${(raw.match(/choose a variant for (.+?)\.?$/i)?.[1]??"cheez")}" ka option (size/rang) pehle chunein, phir code check karein.`);
   else if(/unavailable|not available/i.test(raw))
    setMsg('Cart ki ek cheez ab nahi mil rahi — cart check karke wo cheez hata dein, phir code lagayein.');
  }
  return partialCodes.length?'partial':false;
 }
 async function tryGift(codes:string[]):Promise<boolean>{
  const r=await fetch(`/api/s/${slug}/gift-card`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(totalDue==null?{code:codes[0],codes}:{code:codes[0],codes,total:Math.max(0,totalDue)})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d.ok){const a:AppliedGiftCard={code:d.code,balance:d.balance,applied:d.applied,
    remainingBalance:d.remainingBalance,expiresAt:d.expiresAt??null,message:d.message,cards:d.cards||[]};
   setGift(a);onGift(a);setGiftCodes(codes);onGiftCode(codes.join(','));return true}
  return false;
 }
 async function apply(raw:string,quiet=false){
  const allCodes=[...new Set(String(raw||'').split(',').map(norm).filter(Boolean))];
  if(!allCodes.length&&!quiet){setMsg('Code likhein pehle.');return}
  const my=++seq.current;setBusy(true);if(!quiet)setMsg('');noteRef.current='';
  try{
   // dec29-next55: ek hi box mein discount + gift dono hon to alag alag
   // lagayein (pehle dono fail ho jate thay); had se zyada codes
   // khamoshi se nahi girte — note mein saaf likha aata hai.
   const giftPart=allCodes.filter(c=>c.startsWith('GIFT'));
   const discPart=allCodes.filter(c=>!c.startsWith('GIFT'));
   const mixed=giftPart.length>0&&discPart.length>0;
   const dCodes=(mixed||!giftPart.length?discPart:[]).slice(0,5);
   const gCodes=giftPart.slice(0,10);
   const truncated=(mixed||!giftPart.length?Math.max(0,discPart.length-5):0)+Math.max(0,giftPart.length-10);
   const truncNote=truncated?` Sirf pehle ${dCodes.length+gCodes.length} codes check hue hain — baaki ${truncated} is order mein nahi lagein ge.`:'';
   let ok:boolean|'identity'|'disabled'|'partial'=false;
   if(!allCodes.length){ok=allowDiscount?await tryDiscount([],true):false}
   else if(mixed){
    let dOk:boolean|'identity'|'disabled'|'partial'=false,gOk=false;
    if(allowDiscount)dOk=await tryDiscount(dCodes,quiet);
    if(allowGift)gOk=await tryGift(gCodes);
    if(dOk==='identity'||dOk==='disabled')ok=dOk;
    else ok=(dOk===true||dOk==='partial')&&gOk?true:(dOk===true||dOk==='partial'||gOk)?'partial':false;
    if(ok==='partial'&&!quiet)noteRef.current=(noteRef.current?noteRef.current+' ':'')+((dOk===true||dOk==='partial')?'Gift card wala code nahi laga — sirf discount laga hai.':'Discount wala code nahi laga — sirf gift card laga hai.');
   } else if(giftPart.length&&allowGift){
    ok=await tryGift(gCodes);
    if(!ok&&allowDiscount)ok=await tryDiscount(gCodes.slice(0,5),quiet);
   } else {
    if(allowDiscount)ok=await tryDiscount(dCodes,quiet);
    if(ok==='partial'&&allowGift){
     // Laga hua discount rakhein; jo code nahi laga wo gift ho sakta hai.
     const rest=dCodes.filter(c=>!partialRef.current.includes(c));
     if(rest.length&&await tryGift(rest))noteRef.current=(noteRef.current?noteRef.current+' ':'')+'Baaki code gift card ke tor par lag gaya hai.';
    }
    if(!ok&&allowGift&&dCodes.length)ok=await tryGift(dCodes.slice(0,10));
   }
   if(ok==='disabled'){
    await tryDiscount([],true);
    if(my!==seq.current)return;
    if(!quiet)setMsg('Is store par discount code nahi chalta — code hata dein. Member/automatic discount ho to woh khud lag jayega.'+truncNote);
    setBusy(false);return;}
   if(ok==='identity'){
    if(my!==seq.current)return;
    setBusy(false);return;}
   if(my!==seq.current)return;
   if(ok===true){setMsg((noteRef.current+truncNote).trim());setNeedIdentity(false)}
   else if(ok==='partial'){setNeedIdentity(false);
    if(!quiet)setMsg(prev=>((prev?prev+' ':'')+noteRef.current+truncNote).trim()||'Kuch codes lag gaye hain, baaki nahi lage — kul rakam lage hue codes ke hisaab se hai.')}
   else if(!quiet)setMsg(prev=>(prev||'Ye code nahi chala — spelling check karke dobara likhein. Discount code ho ya gift card, yehi box dono ke liye hai.')+truncNote);
   else if(!allCodes.length){setDisc(null);onDiscount(null);setDiscCodes([])}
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
 const discAuto=disc?.automatic;const discKey=discCodes.join(',');
 useEffect(()=>{if(!disc)return;const t=setTimeout(()=>{void apply(discKey||'',!discKey)},900);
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
     const appliedCodes=[...discCodes,...giftCodes].join(',');
     if((disc||gift)&&typed!==appliedCodes){seq.current++;
      // dec28-next38: an AUTOMATIC discount is not the typed code —
      // editing the box must not kill it (total rose until reload).
      if(disc&&disc.code){setDisc(null);onDiscount(null);setDiscCodes([]);onDiscountCode('');
       setTimeout(()=>void apply('',true),0)}
      if(gift){setGift(null);onGift(null);setGiftCodes([]);onGiftCode('')}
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
     disc.code?()=>{seq.current++;setDisc(null);onDiscount(null);setDiscCodes([]);onDiscountCode('');setValue(giftCodes.join(','));setTimeout(()=>void apply('',true),0);setMsg('');try{localStorage.removeItem(discountStorageKey(slug))}catch{}}:undefined)}
   {gift&&chip(`Gift card ••${gift.code.slice(-4)} lag gaya — balance ${fmt(gift.balance)}, is order ke baad ${fmt(gift.remainingBalance)} bachega`,
     gift.applied,()=>{seq.current++;setGift(null);onGift(null);setGiftCodes([]);onGiftCode('');setValue(discCodes.join(','));setMsg('')})}
  </div>
 </div>;
}
