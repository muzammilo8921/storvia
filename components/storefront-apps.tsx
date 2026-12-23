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
 return <button type="button" className="btn secondary" aria-pressed={on} onClick={()=>{
  const r=toggleWishItem(getWishlist(slug) as any,product);
  localStorage.setItem(wishKey(slug),JSON.stringify(r.list));
  window.dispatchEvent(new Event('storvia-wishlist'));setOn(r.on);
 }}>{on?'♥ Saved to wishlist':'♡ Add to wishlist'}</button>
}
export function WishlistView({slug,currency}:{slug:string;currency:string}){
 const [items,setItems]=useState<WishItem[]>([]);
 useEffect(()=>{setItems(getWishlist(slug))},[slug]);
 if(items.length===0)return <div className="card" style={{textAlign:'center',padding:50}}><h2>Wishlist is empty</h2>
  <Link className="btn" href={`/s/${slug}/shop`}>Shop now</Link></div>;
 return <div className="grid grid4">{items.map(i=><div className="product-card" key={i.id}>
  {i.image&&<img src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{currency} {i.price.toLocaleString()}</div>
  <div className="row" style={{marginTop:10}}><Link className="btn small" href={`/s/${slug}/product/${i.id}`}>View</Link>
  <button className="btn danger small" onClick={()=>{const l=items.filter(x=>x.id!==i.id);setItems(l);localStorage.setItem(wishKey(slug),JSON.stringify(l));window.dispatchEvent(new Event('storvia-wishlist'))}}>Remove</button></div>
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
 return <section style={{marginTop:50}}><h2>Recently viewed</h2>
 <div className="grid grid4">{items.map(i=><Link key={i.id} href={`/s/${slug}/product/${i.id}`} className="product-card">
  {i.image&&<img src={i.image} alt={i.title}/>}
  <div className="product-body"><b>{i.title}</b><div className="muted">{currency} {i.price.toLocaleString()}</div></div></Link>)}</div></section>
}
export function TrackRecent({slug,product}:{slug:string;product:any}){
 useEffect(()=>{
  const key=`storvia-recent-${slug}`;let list:WishItem[]=[];
  try{list=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  list=[{id:product.id,title:product.title,price:product.price,image:product.image||''},...list.filter(i=>i.id!==product.id)].slice(0,8);
  localStorage.setItem(key,JSON.stringify(list));
 },[slug,product.id]);
 return null;
}
export function BackInStockForm({slug,productId,variants}:{slug:string;productId:string;variants?:any[]}){
 const soldOut=(variants||[]).filter((v:any)=>v&&v.active!==false&&v.trackStock!==false&&v.stock<=0&&!String(v.backorder||'').startsWith('allow'));
 const [email,setEmail]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);
 const [variantId,setVariantId]=useState(soldOut.length===1?soldOut[0].id:'');
 const submit=async(action:'subscribe'|'unsubscribe')=>{
  if(busy)return;setBusy(true);
  try{const r=await fetch(`/api/s/${slug}/back-in-stock`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email,productId,variantId:variantId||undefined,action})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){if(action==='unsubscribe'){setDone(false);setMsg('Removed — we will not email you about this.')}
   else{setDone(true);setMsg(d.already?'You are already on the list — we will email you when it is back.':'We will email you when it is back in stock.')}}
  else setMsg(d.error||'Please enter a valid email.')}catch{setMsg('Something went wrong, please try again.')}finally{setBusy(false)}};
 return <form className="card" style={{marginTop:18}} onSubmit={e=>{e.preventDefault();if(!done)submit('subscribe')}}>
  <b>{soldOut.length&&soldOut.length<(variants||[]).length?'A variant is sold out — notify me':'Sold out — notify me'}</b>
  {msg&&<div className="success" role="status">{msg}</div>}
  {!done&&<>
   {soldOut.length>1&&<div style={{marginTop:10}}><label htmlFor="bis-variant">Variant</label>
    <CustomSelect id="bis-variant" className="input" value={variantId}
     onChange={(e:any)=>setVariantId(e.target.value)}>
     <option value="">Any variant</option>
     {soldOut.map((v:any)=><option key={v.id} value={v.id}>{v.title}</option>)}
    </CustomSelect></div>}
   <div className="row" style={{marginTop:10}}><input className="input" type="email" required placeholder="Your email" aria-label="Your email" value={email} onChange={e=>setEmail(e.target.value)} style={{flex:1}}/>
   <button className="btn" disabled={busy}>{busy?'Saving…':'Notify me'}</button></div></>}
  {done&&<button type="button" className="btn secondary small" style={{marginTop:10}} disabled={busy}
   onClick={()=>submit('unsubscribe')}>No longer interested</button>}
 </form>
}
export {FreeShippingBar} from './free-shipping-bar';
export async function captureAbandoned(slug:string,email:string,items:any[]){
 if(!email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||items.length===0)return;
 try{await fetch(`/api/s/${slug}/abandoned`,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email,items:items.map(i=>({productId:i.productId,variantId:i.variantId,title:i.title,variant:i.variant||'',image:i.image||'',quantity:i.quantity,price:i.price}))})})}catch{}
}
