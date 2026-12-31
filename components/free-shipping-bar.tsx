'use client';
// Agent 61 — Free Shipping Bar (app key: freeshipping).
// Two modes: pass `total` (cart/checkout summary, already-discounted subtotal)
// or pass `slug` alone and it reads the live cart from localStorage, updating
// on add/remove (storvia-cart event + cross-tab storage) — for header/product use.
import {useEffect,useState} from 'react';
import {freeShippingProgress,freeShippingMessage} from '@/lib/free-shipping';

function cartTotal(slug:string):number{
 try{const a=JSON.parse(localStorage.getItem(`storvia-cart-${slug}`)||'[]');
  if(!Array.isArray(a))return 0;
  // dec29-next74: negative-price line kul ghata kar muft delivery ka jhoot bolti thi
  // dec30-next75b: baghair productId wali ghost line (getCart use gira
  // deta hai) muft delivery unlock kar deti thi jabke cart khaali tha.
  return a.reduce((s:number,i:any)=>s+(i&&typeof i.productId==='string'&&i.productId
    &&Number.isFinite(i.price)&&i.price>0?i.price:0)
    *Math.min(99,Math.max(1,Math.floor(Number(i?.quantity)||1))),0);
 }catch{return 0}
}
export function FreeShippingBar({total,over,currency:rawCurrency,accent:rawAccent,slug,preDiscount:rawPre}:
 {total?:number;over:number;currency:string;accent?:string;slug?:string;preDiscount?:boolean}){
 const [live,setLive]=useState<number|null>(null);
 useEffect(()=>{
  if(total!==undefined||!slug)return;
  const f=()=>setLive(cartTotal(slug));
  const g=(e:StorageEvent)=>{if(e.key===`storvia-cart-${slug}`)f()};
  f();window.addEventListener('storvia-cart',f);window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-cart',f);window.removeEventListener('storage',g)};
 },[slug,total]);
 const currency=typeof rawCurrency==='string'&&rawCurrency.trim()?rawCurrency.trim():'Rs'; // dec30-next81
 const accent=typeof rawAccent==='string'&&rawAccent.trim()?rawAccent.trim():undefined;
 const preDiscount=rawPre===true; // dec30-next81: 'false' par discount-se-pehle warning jhoot
 const p=freeShippingProgress(total!==undefined?total:(live??0),over,currency);
 if(p.state==='disabled')return null;
 const msg=freeShippingMessage(p,currency,preDiscount);
 const bar=p.unlocked?'#16a34a':(accent||'#6d28d9');
 return <div style={{marginBottom:16}} data-freeshipping={p.state}>
  <p className="muted" role="status" style={{margin:'0 0 8px',fontWeight:p.unlocked||p.state==='almost'?700:undefined,
   color:p.unlocked?'#16a34a':undefined}}>{msg}</p>
  <div role="progressbar" aria-label={msg} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent}
   style={{height:10,background:'#f0eef7',borderRadius:999,overflow:'hidden'}}>
   <div style={{height:'100%',width:p.percent+'%',background:bar,borderRadius:999,
    transition:'width .45s ease'}}/></div>
 </div>;
}
export default FreeShippingBar;
