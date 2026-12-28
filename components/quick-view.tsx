'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {AddToCart} from './storefront';
import {SafeImage} from './safe-image';
import {isPurchasable} from '@/lib/product-options';
import {bundleCap,headlineCompareAt} from '@/lib/catalog';
const money=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
import styles from './quick-view.module.css';
export type QuickViewProduct={id:string;slug?:string;title:string;price:number;
 compareAt?:number|null;image?:string;stock:number;vendor?:string;
 productType?:string;shortDescription?:string;description?:string;
 ratingAvg?:number;ratingCount?:number;
 variants?:{id:string;title:string;price:number;stock:number;weightKg?:number;[k:string]:any}[];[k:string]:any};
/** Quick view: native <dialog> (Esc/backdrop/focus handled by the browser)
 * with the real AddToCart, so variant/qty/stock/cart rules match the
 * product page exactly. Mounted only while open, so qty resets each time. */
export function QuickView({slug,product,currency,accent}:
 {slug:string;product:QuickViewProduct;currency:string;accent?:string}){
 const [open,setOpen]=useState(false);
 const ref=useRef<HTMLDialogElement>(null);
 const href=`/s/${slug}/product/${product.slug||product.id}`;
 useEffect(()=>{const d=ref.current;if(!d)return;
  if(open&&!d.open)d.showModal(); if(!open&&d.open)d.close();},[open]);
 const desc=(product.shortDescription||product.description||'').trim();
 // Defense in depth: never forward sku/barcode/email/internal fields to
 // the cart even if a caller hands this component a raw product row.
 const safeProduct={id:product.id,slug:product.slug,title:product.title,price:product.price,
  compareAt:product.compareAt??null,image:product.image||'',stock:product.stock??0,
  options:(product as any).options||'[]',media:(product as any).media||'[]',
  kind:(product as any).kind||'physical',preorderReleaseAt:(product as any).preorderReleaseAt??null,
  preorderDepositPercent:(product as any).preorderDepositPercent??null,
  bundleAvailable:(product as any).bundleAvailable,
  requiresShipping:(product as any).requiresShipping!==false,weightKg:(product as any).weightKg||0,
  variants:(product.variants||[]).map((v:any)=>({id:v.id,title:v.title||'',price:v.price,
   compareAt:v.compareAt??null,stock:v.stock??0,image:v.image||'',optionValues:v.optionValues||'{}',
   weightKg:v.weightKg||0,trackStock:v.trackStock!==false,backorder:v.backorder||'deny',
   requiresShipping:v.requiresShipping!==false,active:v.active!==false,
   isDefault:!!v.isDefault,position:v.position||0}))};
 return <>
  <button type="button" className={styles.trigger}
   aria-haspopup="dialog" aria-label={`Jaldi dekhein: ${product.title}`}
   onClick={e=>{e.preventDefault();e.stopPropagation();setOpen(true)}}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/>
    <circle cx="12" cy="12" r="3"/></svg>
   Jaldi dekhein</button>
  {open&&<dialog ref={ref} className={styles.dialog} aria-label={`Jaldi dekhein: ${product.title}`}
   onClose={()=>setOpen(false)}
   onClick={e=>{if(e.target===ref.current)setOpen(false)}}>
   <button type="button" className={styles.close} aria-label="Band karein"
    autoFocus onClick={()=>setOpen(false)}>×</button>
   <div className={styles.body}>
    <SafeImage className={styles.img} src={product.image} alt={product.title}
     width={800} height={600}/>
    <div className={styles.info}>
     {(product.vendor||product.productType)&&
      <p className={styles.meta}>{[product.vendor,product.productType].filter(Boolean).join(' · ')}</p>}
     <h2>{product.title}</h2>
     {!!product.ratingCount&&<p className={styles.meta}>
      <span className="stars" aria-hidden="true">
       {'★'.repeat(Math.round(product.ratingAvg||0))}{'☆'.repeat(5-Math.round(product.ratingAvg||0))}</span>
      {' '}{(product.ratingAvg||0).toFixed(1)} ({product.ratingCount})</p>}
     <p className={styles.price} style={accent?{color:accent}:undefined}>
      {(()=>{/* dec27-next21 honest price/stock: "se shuru" is the cheapest
         PURCHASABLE variant (sold-out cheap size must not promise a price
         nobody can pay), compare-at only beside a single real price, and
         stock pill only when nothing at all is buyable — product.stock is
         0 for variant-only products that are very much in stock. */
       const vs=(product.variants||[]).filter((v:any)=>v.active!==false);
       // dec28-next26: virtual variants all sell at stock 0 (range truth).
       const virt=['digital','membership'].includes((product as any).kind||'')
         ||(!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
       const bc=bundleCap(product as any); // dec28-next34
       const ps=vs.filter((v:any)=>virt||(bc!==undefined?bc>0:isPurchasable(v))).map((v:any)=>Number(v.price)).filter((n:number)=>n>0);
       const all=vs.map((v:any)=>Number(v.price)).filter((n:number)=>n>0);
       const lo=ps.length?Math.min(...ps):all.length?Math.min(...all):product.price,hi=ps.length?Math.max(...ps):lo;
       // dec28-next25: preorder too (digital/membership already) — a
       // live preorder at stock 0 is buyable, not "Stock khatam".
       const virtual=['digital','membership'].includes((product as any).kind||'')
         ||(!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
       const buyable=virtual||(bc!==undefined?bc>0:vs.length?vs.some((v:any)=>isPurchasable(v)):product.stock>0);
       return <>{hi>lo?`${money(lo,currency)} se shuru`:money(lo,currency)}{' '}
        {(()=>{const ca=headlineCompareAt(product as any);return ca?<s className="muted"> {money(ca,currency)}</s>:null})()}
        {!buyable&&<span className="pill"> Stock khatam hai</span>}
        {(()=>{/* dec28-next33: headline is the FULL price — name the
           advance due now + balance at release beside it. */
         const pct=(product as any).preorderDepositPercent;
         if(!virt||!(product as any).preorderReleaseAt||pct==null||pct>=100)return null;
         const adv=Math.round(lo*Math.min(100,Math.max(0,pct)))/100;
         return <span className="muted" style={{display:'block',fontSize:13,fontWeight:600}}>
          Pre-order · {adv>0?`abhi advance ${money(adv,currency)}${hi>lo?' se shuru':''}, baaki release par`:'abhi advance nahi, kul qeemat release par'}</span>})()}
        </>})()}</p>
     {desc&&<p className={styles.desc}>{desc.length>280?desc.slice(0,280)+'…':desc}</p>}
     <AddToCart slug={slug} currency={currency} product={safeProduct}/>
     <Link className={styles.full} href={href} style={accent?{color:accent}:undefined}>
      Poori tafseel dekhein →</Link>
    </div>
   </div>
  </dialog>}
 </>;
}
