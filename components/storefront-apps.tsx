'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {toggleWishItem,parseWishlist} from '@/lib/wishlist';
import CustomSelect from './custom-select';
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
  const vs=(product.variants||[]).filter((v:any)=>v.active!==false&&(virtual||(bc!==undefined?bc>0:v.stock>0||v.trackStock===false||String(v.backorder||'').startsWith('allow'))));
  const activeVs=(product.variants||[]).filter((v:any)=>v.active!==false); // dec29-next50: sold-out par base price savedPrice jhoot (qeemat-kam ka jhoota dawa)
  const r=toggleWishItem(getWishlist(slug) as any,{...product,price:vs.length?Math.min(...vs.map((v:any)=>v.price)):activeVs.length?Math.min(...activeVs.map((v:any)=>v.price)):product.price});
  localStorage.setItem(wishKey(slug),JSON.stringify(r.list));
  window.dispatchEvent(new Event('storvia-wishlist'));setOn(r.on);
 }}>{on?'♥ Wishlist mein saved hai':'♡ Wishlist mein dalein'}</button>
}
export function WishlistView({slug,currency}:{slug:string;currency:string}){
 const [items,setItems]=useState<WishItem[]>([]);
 useEffect(()=>{setItems(getWishlist(slug))},[slug]);
 if(items.length===0)return <div className="card" style={{textAlign:'center',padding:50}}><h2>Wishlist khaali hai</h2>
  <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/shop`}>Abhi shopping karein</Link></div>;
 return <div className="grid grid4">{items.map(i=><div className="product-card" key={i.id}>
  {i.image&&<img src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{currency} {i.price.toLocaleString()}</div>
  <div className="row" style={{marginTop:10}}><Link className="btn small" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/product/${i.id}`}>Dekhein</Link>
  <button className="btn danger small" style={{minHeight:52}} onClick={()=>{const l=items.filter(x=>x.id!==i.id);setItems(l);localStorage.setItem(wishKey(slug),JSON.stringify(l));window.dispatchEvent(new Event('storvia-wishlist'))}}>Hata dein</button></div>
  </div></div>)}</div>
}
export function RecentlyViewed({slug,currentId,currency}:{slug:string;currentId:string;currency:string}){
 const [items,setItems]=useState<WishItem[]>([]);
 useEffect(()=>{
  const key=`storvia-recent-${slug}`;let list:WishItem[]=[];
  try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  setItems(list.filter(i=>i.id!==currentId).slice(0,4));
 },[slug,currentId]);
 if(items.length===0)return null;
 return <section style={{marginTop:50}}><h2>Haal hi mein dekha</h2>
 <div className="grid grid4">{items.map(i=><Link key={i.id} href={`/s/${slug}/product/${i.id}`} className="product-card">
  {i.image&&<img src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{currency} {i.price.toLocaleString()}</div></div></Link>)}</div></section>
}
export function TrackRecent({slug,product}:{slug:string;product:any}){
 useEffect(()=>{
  if(product.memberOnly)return; // member DTO: never snapshot title/price/image locally
  const key=`storvia-recent-${slug}`;let list:WishItem[]=[];
  try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  list=[{id:product.id,title:product.title,price:product.price,image:product.image||''},...list.filter(i=>i.id!==product.id)].slice(0,8);
  localStorage.setItem(key,JSON.stringify(list));
 },[slug,product.id]);
 return null;
}
export function BackInStockForm({slug,productId,variants}:{slug:string;productId:string;variants?:any[]}){
 const soldOut=(variants||[]).filter((v:any)=>v&&v.active!==false&&v.trackStock!==false&&v.stock<=0&&!String(v.backorder||'').startsWith('allow'));
 // dec29-next52: "Koi bhi option" (product-level alert) is rejected 409
 // by the server whenever ANY variant is sellable, yet it was the
 // default whenever 2+ options were sold out — the first tap always
 // failed. Product-level only when every active option is sold out;
 // otherwise the shopper picks a sold-out option (first preselected).
 const anyBuyableVariant=(variants||[]).some((v:any)=>v&&v.active!==false&&!soldOut.includes(v));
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
  if(busy)return;setBusy(true);setErr('');
  const saved=readToken(variantId);
  const proof=action==='unsubscribe'?(token||(saved&&saved.email===email.trim().toLowerCase()?saved.token:'')):'';
  try{const r=await fetch(`/api/s/${slug}/back-in-stock`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email,productId,variantId:variantId||undefined,action,...(proof?{token:proof}:{})})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){if(action==='unsubscribe'){
    try{localStorage.removeItem(tokenKey(variantId))}catch{}
    setToken('');setDone(false);setMsg('Hata diya — ab is cheez ke stock ki email nahi aayegi.') }
   else{setDone(true);
    if(typeof d.token==='string'&&d.token){setToken(d.token);
     try{localStorage.setItem(tokenKey(variantId),
      JSON.stringify({email:email.trim().toLowerCase(),token:d.token}))}catch{}}
    setMsg(d.already?'Aap pehle se list mein hain — stock aate hi email bhejein ge. Spam folder bhi dekh lena.':'Ho gaya — stock aate hi is email par khabar bhejein ge. Spam folder bhi dekh lena.') }}
  // dec29-next52: reason-named Roman — 409 (stock aa gaya), 429, 403
  // and 404 all read "dobara dabayein", which could never succeed.
  else setErr(r.status===409?'Khushkhabri — ye cheez ab stock mein hai, order kar sakte hain. Khabar ki zaroorat nahi rahi.'
   :r.status===429?'Bohat zyada koshish ho gayi hai — kuch dair ruk kar dobara try karein.'
   :r.status===403?(action==='unsubscribe'?'Is browser se hatana nahi ho raha — kisi email ke neeche diye unsubscribe link se hatayein, ya sign in karke try karein.':'Is store par stock-khabar wali sahulat ab band hai.')
   :r.status===404?'Ye cheez ab store par nahi mili — page dobara khol kar dekhein.'
   :/email/i.test(String(d.error||''))?'Email sahi likhein, maslan naam@gmail.com — khabar isi par aayegi.'
   :'Save nahi hua — email yahin likha hai, dobara dabayein.')}catch{setErr('Internet ka masla hai — kuch save nahi hua, email yahin hai. Dobara dabayein.')}finally{setBusy(false)}};
 return <form className="card" style={{marginTop:18}} onSubmit={e=>{e.preventDefault();if(!done)submit('subscribe')}}>
  <b>{soldOut.length&&anyBuyableVariant?'Jo option stock mein nahi, woh aaye to khabar dein':'Stock khatam hai — wapas aaye to khabar dein'}</b>
  <p className="muted" style={{margin:'6px 0 0',fontSize:13.5}}>Sirf stock ki khabar ke liye email chahiye — aam cheezon ke order par email lazmi nahi, download/membership/subscription ke liye chahiye hoga.</p>
  {msg&&<div className="success" role="status" style={{overflowWrap:'anywhere',marginTop:10}}>{msg}</div>}
  {err&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere',marginTop:10}}>{err}</div>}
  {!done&&<>
   {soldOut.length>1&&<div style={{marginTop:10}}><label htmlFor="bis-variant">Kaunsa option?</label>
    <CustomSelect id="bis-variant" className="input" style={{minHeight:52,fontSize:16}} value={variantId}
     onChange={(e:any)=>setVariantId(e.target.value)}>
     {!anyBuyableVariant&&<option value="">Koi bhi option</option>}
     {soldOut.map((v:any)=><option key={v.id} value={v.id}>{v.title}</option>)}
    </CustomSelect></div>}
   <div className="row" style={{marginTop:10,flexWrap:'wrap'}}><input className="input" type="email" required placeholder="Aap ka email" aria-label="Aap ka email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} style={{flex:'1 1 200px',minWidth:0,minHeight:52,fontSize:16}}/>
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
 if(!email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||items.length===0)return;
 try{await fetch(`/api/s/${slug}/abandoned`,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email,items:items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId||undefined,title:i.title,variant:i.variant||'',image:i.image||'',quantity:i.quantity,price:i.price}))})})}catch{}
}
