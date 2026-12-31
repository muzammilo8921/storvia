'use client';
import {useEffect,useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import {shopperEmailOk} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import Link from 'next/link';
import {toggleWishItem,parseWishlist} from '@/lib/wishlist';
import CustomSelect from './custom-select';
import {SafeImage} from './safe-image'; // dec30-next106 tooti wishlist/recent photo broken icon thi
import {isOffValue} from '@/lib/validation';
import {cleanEmailPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147 lamba email spelling ilzaam tha // dec30-next92 paste nishan // dec29-next74 band variant
export type WishItem={id:string;title:string;price:number;image:string};
const wishKey=(slug:string)=>`storvia-wishlist-${slug}`;
export function getWishlist(slug:string):WishItem[]{try{return parseWishlist(localStorage.getItem(wishKey(slug)))}catch{return[]}}
export function WishlistButton({slug,product}:{slug:string;product:any}){
 const [on,setOn]=useState(false);
 useEffect(()=>{const f=()=>setOn(getWishlist(slug).some(i=>i.id===product.id));
  f();window.addEventListener('storvia-wishlist',f);
  return()=>window.removeEventListener('storvia-wishlist',f)},[slug,product.id]);
 return <button type="button" className="btn secondary" style={{minHeight:52}} aria-pressed={on} onClick={()=>{
  // dec28-next25: digital/membership/preorder variants are purchasable
  // at stock 0 — savedPrice must not fall back to base for them.
  const virtual=['digital','membership'].includes(product.kind)
   ||(!!product.preorderReleaseAt&&new Date(product.preorderReleaseAt)>new Date());
  const bc=product.kind==='bundle'&&product.bundleAvailable!==undefined
   ?(product.bundleAvailable===null?99:Number(product.bundleAvailable)||0):undefined;
  const vs=(product.variants||[]).filter((v:any)=>v&&!isOffValue(v.active)&&Number.isFinite(v.price)&&v.price>=0&&(virtual||(bc!==undefined?bc>0:v.stock>0||v.trackStock===false||String(v.backorder||'').startsWith('allow'))));
  const activeVs=(product.variants||[]).filter((v:any)=>v&&!isOffValue(v.active)&&Number.isFinite(v.price)&&v.price>=0); // dec29-next50: sold-out par base price savedPrice jhoot (qeemat-kam ka jhoota dawa)
  // dec30-next81: negative/NaN base price savedPrice ban kar reload par
  // parseWishlist se gir jata tha — saved heart jhoot tha.
  const basePrice=Number.isFinite(product.price)&&product.price>=0?product.price:0;
  const r=toggleWishItem(getWishlist(slug) as any,{...product,title:typeof product.title==='string'?product.title:'Cheez',price:vs.length?Math.min(...vs.map((v:any)=>v.price)):activeVs.length?Math.min(...activeVs.map((v:any)=>v.price)):basePrice});
  // dec29-next64: storage band (private mode) par click khamosh murda tha
  // dec30-next81: setItem khamosh no-op par bhi "saved hai" tha — verify.
  try{const v=JSON.stringify(r.list);localStorage.setItem(wishKey(slug),v);
   if(localStorage.getItem(wishKey(slug))!==v)throw new Error('save')}
  catch{alert('Is browser mein wishlist save nahi ho rahi — browser ki private/incognito setting band karke dobara try karein. Paisay nahi katay.');return}
  window.dispatchEvent(new Event('storvia-wishlist'));setOn(r.on);
 }}>{on?'♥ Wishlist mein saved hai':'♡ Wishlist mein dalein'}</button>
}
export function WishlistView({slug,currency}:{slug:string;currency:string}){
 const [items,setItems]=useState<WishItem[]>([]);
 useEffect(()=>{setItems(getWishlist(slug))},[slug]);
 if(items.length===0)return <div className="card" style={{textAlign:'center',padding:50}}><h2>Wishlist khaali hai</h2>
  <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${encodeURIComponent(slug)}/shop`}>Abhi shopping karein</Link></div>;
 return <div className="grid grid4">{items.map(i=><div className="product-card" key={i.id}>
  {i.image&&/^(\/(?![/\\])|https?:\/\/)/i.test(i.image)&&<SafeImage src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{typeof currency==='string'&&currency?currency:'Rs'} {(Number.isFinite(i.price)&&i.price>=0?i.price:0).toLocaleString('en-PK')}</div>
  <div className="row" style={{marginTop:10}}><Link className="btn small" style={{minHeight:52,alignItems:'center'}} href={`/s/${encodeURIComponent(slug)}/product/${encodeURIComponent(i.id)}`}>Dekhein</Link>
  <button className="btn danger small" style={{minHeight:52}} onClick={()=>{const l=items.filter(x=>x.id!==i.id);
   // dec29-next67: storage band par click murda / jhooti saaf thi
   try{localStorage.setItem(wishKey(slug),JSON.stringify(l));
    if(localStorage.getItem(wishKey(slug))!==JSON.stringify(l))throw new Error('save')}
   catch{alert('Is browser mein wishlist save nahi ho rahi — ye cheez hat nahi saki, private/incognito setting band karke dobara try karein. Paisay nahi katay.');return}
   setItems(l);window.dispatchEvent(new Event('storvia-wishlist'))}}>Hata dein</button></div>
  </div></div>)}</div>
}
export function RecentlyViewed({slug,currentId,currency}:{slug:string;currentId:string;currency:string}){
 const [items,setItems]=useState<WishItem[]>([]);
 useEffect(()=>{
  const key=`storvia-recent-${slug}`;let list:WishItem[]=[];
  try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  setItems((Array.isArray(list)?list:[]).filter((i:any)=>i&&typeof i.id==='string'&&typeof i.title==='string'&&i.id!==currentId).slice(0,4)); // dec30-next81 poison history crash
 },[slug,currentId]);
 if(items.length===0)return null;
 return <section style={{marginTop:50}}><h2>Haal hi mein dekha</h2>
 <div className="grid grid4">{items.map(i=><Link key={i.id} href={`/s/${encodeURIComponent(slug)}/product/${encodeURIComponent(i.id)}`} className="product-card">
  {i.image&&/^(\/(?![/\\])|https?:\/\/)/i.test(i.image)&&<SafeImage src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{typeof currency==='string'&&currency?currency:'Rs'} {(Number.isFinite(i.price)&&i.price>=0?i.price:0).toLocaleString('en-PK')}</div></div></Link>)}</div></section>
}
export function TrackRecent({slug,product}:{slug:string;product:any}){
 useEffect(()=>{
  if(product.memberOnly)return; // member DTO: never snapshot title/price/image locally
  const key=`storvia-recent-${slug}`;let list:WishItem[]=[];
  try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  list=[{id:product.id,title:product.title,price:product.price,image:product.image||''},...list.filter(i=>i.id!==product.id)].slice(0,8);
  try{localStorage.setItem(key,JSON.stringify(list))}catch{/* dec29-next67: history save na ho to page na giray */}
 },[slug,product.id]);
 return null;
}
export function BackInStockForm({slug,productId,variants}:{slug:string;productId:string;variants?:any[]}){
 const soldOut=(variants||[]).filter((v:any)=>v&&!isOffValue(v.active)&&!isOffValue(v.trackStock)&&!(Number(v.stock)>0)&&!String(v.backorder||'').startsWith('allow')); // dec29-next74: band option khabar list mein tha
 // dec29-next52: "Koi bhi option" (product-level alert) is rejected 409
 // by the server whenever ANY variant is sellable, yet it was the
 // default whenever 2+ options were sold out — the first tap always
 // failed. Product-level only when every active option is sold out;
 // otherwise the shopper picks a sold-out option (first preselected).
 const anyBuyableVariant=(variants||[]).some((v:any)=>v&&!isOffValue(v.active)&&!soldOut.includes(v));
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);
 const [variantId,setVariantId]=useState(soldOut.length===1||(anyBuyableVariant&&soldOut.length>1)?soldOut[0].id:'');
 // Scoped removal token: subscribe returns it ONLY when this call created/
 // reset the alert; unsubscribe without it (or a member session / email
 // unsubscribe link) is 403 by design — bare email must never cancel an
 // alert. Persist it per store+product+variant so removal still works
 // after a reload; it binds that exact alert and nothing else.
 const tokenKey=(v:string)=>`storvia-bis-${slug}-${productId}-${v||'any'}`;
 const readToken=(v:string):{email:string;token:string}|null=>{
  try{const d=JSON.parse(localStorage.getItem(tokenKey(v))||'null');
   return d&&typeof d.email==='string'&&typeof d.token==='string'&&d.token?d:null}catch{return null}};
 const [token,setToken]=useState('');
 // Restore a previous subscribe (same browser): show the remove action.
 useEffect(()=>{const saved=readToken(variantId);
  if(saved){setEmail(saved.email);setToken(saved.token);setDone(true)}
  else{setToken('');setDone(false)}},[slug,productId,variantId]); // eslint-disable-line
 const submit=async(action:'subscribe'|'unsubscribe')=>{
  if(busy)return;
  const overBisEmail=action==='subscribe'?overLongEmail(email,200):null; // dec31-next147 server had 200, lamba email generic "valid email" khata tha
  if(overBisEmail){setErr(overLongEmailMsg(email,overBisEmail,200,'Stock ki khabar save nahi hui.','Apna chhota wala email likhein, saath ki tafseel hata dein — khabar isi par aayegi.'));document.getElementById('bis-email')?.focus();return}
  if(action==='subscribe'&&!shopperEmailOk(email)){setErr(email.trim()?`"${email.trim().slice(0,60)}" email theek nahi lag raha — maslan naam@gmail.com likhein, stock ki khabar isi par aayegi. Abhi save nahi hua, paisay nahi katay.`:'Email ka khaana khaali hai — apna email likhein, maslan naam@gmail.com, stock ki khabar isi par aayegi. Abhi save nahi hua, paisay nahi katay.'); /* dec31-next123 khaali ko spelling ka ilzaam tha */document.getElementById('bis-email')?.focus();return}
  if(shopperOffline()){setErr(action==='unsubscribe'?'Internet band hai — khabar band nahi hui, abhi bhi aayegi. Internet on karke dobara dabayein.':'Internet band hai — email save nahi hua, yahin likha hai. Internet on karke dobara dabayein. Paisay nahi katay.');return} // dec30-next99
  setBusy(true);setErr('');
  const saved=readToken(variantId);
  const proof=action==='unsubscribe'?(token||(saved&&saved.email===email.trim().toLowerCase()?saved.token:'')):'';
  try{const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/back-in-stock`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email,productId,variantId:variantId||undefined,action,...(proof?{token:proof}:{})})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d.ok===true){if(action==='unsubscribe'){ // dec29-next77 ok:false, dec30-next81 ok:'false' par bhi "Ho gaya" jhoot tha
    // dec29-next67: saboot hat na sakay to reload par button wapas —
    // khabar asal mein band hai, ye sach saath likhein.
    let removed=false;try{localStorage.removeItem(tokenKey(variantId));
     removed=!localStorage.getItem(tokenKey(variantId))}catch{}
    setToken('');setDone(false);setMsg(removed?'Hata diya — ab is cheez ke stock ki email nahi aayegi.'
     :'Hata diya — ab is cheez ke stock ki email nahi aayegi. Is browser mein purana saboot hat nahi saka, page dobara khula to hatane wala button phir dikh sakta hai; khabar asal mein band ho chuki hai, dobara dabane ki zaroorat nahi.') }
   else{setDone(true);
    let tokenSaved=true;
    if(typeof d.token==='string'&&d.token){setToken(d.token);
     // dec29-next67: saboot save fail khamosh tha — reload ke baad
     // yahan se khabar band karna mumkin nahi rehta tha.
     try{const tv=JSON.stringify({email:email.trim().toLowerCase(),token:d.token});
      localStorage.setItem(tokenKey(variantId),tv);
      tokenSaved=localStorage.getItem(tokenKey(variantId))===tv}catch{tokenSaved=false}}
    setMsg((d.already===true?'Aap pehle se list mein hain — stock aate hi email bhejein ge. Spam folder bhi dekh lena.':'Ho gaya — stock aate hi is email par khabar bhejein ge. Spam folder bhi dekh lena.')
     +(tokenSaved?'':' Lekin is browser mein hatane wala saboot save nahi ho saka — page dobara khula to yahan se khabar band nahi hogi, kisi email ke unsubscribe link se ya sign in karke band karein. Paisay nahi katay.')) }}
  // dec29-next52: reason-named Roman — 409 (stock aa gaya), 429, 403
  // and 404 all read "dobara dabayein", which could never succeed.
  else setErr(r.ok?'Save tay nahi hua — email yahin likha hai, dobara dabayein. Paisay nahi katay.':r.status===409?'Khushkhabri — ye cheez ab stock mein hai, order kar sakte hain. Khabar ki zaroorat nahi rahi.'
   :r.status===429?'Bohat zyada koshish ho gayi hai — kuch dair ruk kar dobara try karein.'
   :r.status===403?(action==='unsubscribe'?'Is browser se hatana nahi ho raha — kisi email ke neeche diye unsubscribe link se hatayein, ya sign in karke try karein.':'Is store par stock-khabar wali sahulat ab band hai.')
   :r.status===404?'Ye cheez ab store par nahi mili — page dobara khol kar dekhein.'
   :/email/i.test(String(d.error||''))?'Email sahi likhein, maslan naam@gmail.com — khabar isi par aayegi.'
   // dec29-next64: 5xx/catch par "save nahi hua" tay jhoot — ho bhi sakta hai
   :r.status>=500?(action==='unsubscribe'?'Store ki taraf se masla hai — khabar band hui ya nahi, tay nahi hai. Page dobara khol kar check karein, phir hi dobara dabayein. Paisay nahi katay.':'Store ki taraf se masla hai — email save hua ya nahi, tay nahi hai. Dobara dabayein to dohra nahi hoga, pehle se list mein hon to waisa hi likha aayega. Paisay nahi katay.')
   :'Save nahi hua — email yahin likha hai, dobara dabayein.')}catch{setErr(action==='unsubscribe'?'Internet ka masla hai — khabar band hui ya nahi, tay nahi hai. Page dobara khol kar check karein, phir hi dobara dabayein.':'Internet ka masla hai — email save hua ya nahi, tay nahi hai. Dobara dabayein to dohra nahi hoga, pehle se list mein hon to waisa hi likha aayega.')}finally{setBusy(false)}};
 return <form className="card" noValidate style={{marginTop:18}} onSubmit={e=>{e.preventDefault();if(!done)submit('subscribe')}}>
  <b>{soldOut.length&&anyBuyableVariant?'Jo option stock mein nahi, woh aaye to khabar dein':'Stock khatam hai — wapas aaye to khabar dein'}</b>
  <p className="muted" style={{margin:'6px 0 0',fontSize:13.5}}>Sirf stock ki khabar ke liye email chahiye — aam cheezon ke order par email lazmi nahi, download/membership/subscription ke liye chahiye hoga.</p>
  {msg&&<div className="success" role="status" style={{overflowWrap:'anywhere',marginTop:10}}>{msg}</div>}
  {err&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere',marginTop:10}}>{err}</div>}
  {soldOut.length>1&&<div style={{marginTop:10}}><label htmlFor="bis-variant">Kaunsa option?</label>
    <CustomSelect id="bis-variant" className="input" style={{minHeight:52,fontSize:16}} value={variantId}
     onChange={(e:any)=>{setVariantId(e.target.value);setMsg('');setErr('')}}>
     {!anyBuyableVariant&&<option value="">Koi bhi option</option>}
     {soldOut.map((v:any)=><option key={v.id} value={v.id}>{typeof v.title==='string'&&v.title?v.title:'Option'}</option>)}
    </CustomSelect></div>} {/* dec29-next77: done par select gayab — doosray option ki khabar lag hi nahi sakti thi */}
  {!done&&<>
   <div className="row" style={{marginTop:10,flexWrap:'wrap'}}><input id="bis-email" name="email" className="input" type="email" required placeholder="Aap ka email" aria-label="Aap ka email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={email} onChange={e=>{setEmail(cleanEmailPaste(e.target.value));setErr('')}} style={{flex:'1 1 200px',minWidth:0,minHeight:52,fontSize:16}}/>
   <button className="btn" disabled={busy} style={{minHeight:52,flex:'1 1 140px',justifyContent:'center'}}>{busy?'Save ho raha hai…':'Khabar dein'}</button></div></>}
  {/* dec29-next52: already-pending from another browser returns no
      removal token — the remove button then 403'd every tap. Only
      offer removal we can actually prove; name the real route. */}
  {done&&token&&<button type="button" className="btn secondary" style={{marginTop:10,minHeight:52}} disabled={busy}
   onClick={()=>submit('unsubscribe')}>Ab khabar nahi chahiye</button>}
  {done&&!token&&<p className="muted" style={{margin:'10px 0 0',fontSize:13.5}}>Khabar band karni ho to kisi email ke neeche diye unsubscribe link se hatayein, ya sign in karke yahin se hatayein.</p>}
 </form>
}
export {FreeShippingBar} from './free-shipping-bar';
export async function captureAbandoned(slug:string,email:string,items:any[]){
 if(typeof email!=='string'||!email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!Array.isArray(items)||items.length===0)return; // dec30-next81
 try{await shopperFetch(`/api/s/${encodeURIComponent(slug)}/abandoned`,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email,items:items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId||undefined,title:i.title,variant:i.variant||'',image:i.image||'',quantity:i.quantity,price:i.price}))})})}catch{}
}
