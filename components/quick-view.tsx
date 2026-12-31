'use client';
import {useEffect,useRef,useState} from 'react';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import Link from 'next/link';
import {AddToCart} from './storefront';
import {SafeImage} from './safe-image';
import {isPurchasable} from '@/lib/product-options';
import {isOffValue} from '@/lib/validation'; // dec29-next72
import {bundleCap,headlineCompareAt} from '@/lib/catalog';
const safeAccent=(v:unknown)=>typeof v==='string'&&(/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim())||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(v.trim()))?v.trim():undefined; // dec30-next85 accent url(evil) tracking pixel tha
const safeCurrency=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim().slice(0,12):'Rs'; // dec30-next85 object/be-had currency qeemat bigaadti thi
const money=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
import styles from './quick-view.module.css';
import {useShopperBack} from '@/lib/shopper-back'; // dec30-next101 Back jaldi-dekhein band kare, store se bahar na phenke
export type QuickViewProduct={id:string;slug?:string;title:string;price:number;
 compareAt?:number|null;image?:string;stock:number;vendor?:string;
 productType?:string;shortDescription?:string;description?:string;
 ratingAvg?:number;ratingCount?:number;
 variants?:{id:string;title:string;price:number;stock:number;weightKg?:number;[k:string]:any}[];[k:string]:any};
/** Quick view: native <dialog> (Esc/backdrop/focus handled by the browser)
 * with the real AddToCart, so variant/qty/stock/cart rules match the
 * product page exactly. Mounted only while open, so qty resets each time. */
export function QuickView({slug,product,currency:rawCurrency,accent:rawAccent}:
 {slug:string;product:QuickViewProduct;currency:string;accent?:string}){
 const currency=safeCurrency(rawCurrency);const accent=safeAccent(rawAccent);
 const [open,setOpen]=useState(false);
 const ref=useRef<HTMLDialogElement>(null);
 // dec30-next96: quick-view mein chuna size "Poori tafseel" par gum ho
 // jata tha (wahan default khulta tha) — chuna variant link mein le jao.
 // Shop/catalog ka URL yahan kabhi nahi badalta.
 const [chosenVariant,setChosenVariant]=useState('');
 useShopperBack(open,()=>setOpen(false)); // dec30-next101
 useEffect(()=>{if(open)setChosenVariant('');},[open]);
 useEffect(()=>{const onSel=(e:Event)=>{const d=(e as CustomEvent).detail;
   if(d&&d.productId===product.id&&typeof d.variantId==='string')setChosenVariant(d.variantId);};
  window.addEventListener('storvia-variant-select',onSel);
  return()=>window.removeEventListener('storvia-variant-select',onSel);},[product.id]);
 const href=`/s/${encodeURIComponent(String(slug||''))}/product/${encodeURIComponent(String(product.slug||product.id||''))}${chosenVariant?`?variant=${encodeURIComponent(chosenVariant)}`:''}`; // dec30-next85 store slug bhi encode
 useEffect(()=>{const d=ref.current;if(!d)return;
  if(open&&!d.open)d.showModal(); if(!open&&d.open)d.close();},[open]);
 const desc=(typeof product.shortDescription==='string'?product.shortDescription:typeof product.description==='string'?product.description:'').trim(); // dec29-next77 object desc crash
 // Defense in depth: never forward sku/barcode/email/internal fields to
 // the cart even if a caller hands this component a raw product row.
 const title=typeof product.title==='string'&&product.title.trim()?product.title.trim().slice(0,160):'Cheez'; // dec30-next85 be-had title
 const vendor=typeof product.vendor==='string'?product.vendor.trim().slice(0,60):'';const productType=typeof product.productType==='string'?product.productType.trim().slice(0,60):''; // dec30-next85 object vendor [object Object] tha
 const ratingCount=Number.isInteger(product.ratingCount)&&(product.ratingCount??0)>0&&(product.ratingCount??0)<=10000000?product.ratingCount:0;
 const safeProduct={id:product.id,slug:product.slug,title,price:product.price,
  compareAt:product.compareAt??null,image:product.image||'',stock:product.stock??0,
  options:(product as any).options||'[]',media:(product as any).media||'[]',
  kind:(product as any).kind||'physical',preorderReleaseAt:(product as any).preorderReleaseAt??null,
  preorderDepositPercent:(product as any).preorderDepositPercent??null,
  bundleAvailable:(product as any).bundleAvailable,
  trackStock:(product as any).trackStock!==false,backorder:(product as any).backorder||'deny', // dec29-next48: no-variant backorder buy box tak
  requiresShipping:(product as any).requiresShipping!==false,weightKg:(product as any).weightKg||0,
  variants:(product.variants||[]).map((v:any)=>({id:v.id,title:v.title||'',price:v.price,
   compareAt:v.compareAt??null,stock:v.stock??0,image:v.image||'',optionValues:v.optionValues||'{}',
   weightKg:v.weightKg||0,trackStock:v.trackStock!==false,backorder:v.backorder||'deny',
   requiresShipping:v.requiresShipping!==false,active:!isOffValue(v.active),
   isDefault:!!v.isDefault,position:v.position||0}))};
 return <>
  <button type="button" className={styles.trigger}
   aria-haspopup="dialog" aria-label={`Jaldi dekhein: ${title}`}
   onClick={e=>{e.preventDefault();e.stopPropagation();setOpen(true)}}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/>
    <circle cx="12" cy="12" r="3"/></svg>
   Jaldi dekhein</button>
  {open&&<dialog ref={ref} translate="no" className={`${styles.dialog} notranslate`} aria-label={`Jaldi dekhein: ${title}`}
   onClose={()=>setOpen(false)}
   onClick={e=>{if(e.target===ref.current)setOpen(false)}}>
   <button type="button" className={styles.close} aria-label="Band karein"
    autoFocus onClick={()=>setOpen(false)}>×</button>
   <div className={styles.body}>
    <SafeImage className={styles.img} src={product.image} alt={title}
     width={800} height={600}/>
    <div className={styles.info}>
     {(vendor||productType)&&
      <p className={styles.meta}>{[vendor,productType].filter(Boolean).join(' · ')}</p>}
     <h2>{title}</h2>
     {(ratingCount??0)>0&&<p className={styles.meta}>
      <span className="stars" aria-hidden="true">
       {'★'.repeat(Math.round(Math.min(5,Math.max(0,Number(product.ratingAvg)||0))))}{'☆'.repeat(5-Math.round(Math.min(5,Math.max(0,Number(product.ratingAvg)||0))))}</span>
      {' '}{Math.min(5,Math.max(0,Number(product.ratingAvg)||0)).toFixed(1)} ({ratingCount})</p>}
     <p className={styles.price} style={accent?{color:accent}:undefined}>
      {(()=>{/* dec27-next21 honest price/stock: "se shuru" is the cheapest
         PURCHASABLE variant (sold-out cheap size must not promise a price
         nobody can pay), compare-at only beside a single real price, and
         stock pill only when nothing at all is buyable — product.stock is
         0 for variant-only products that are very much in stock. */
       const vs=(product.variants||[]).filter((v:any)=>!isOffValue(v.active));
       // dec28-next26: virtual variants all sell at stock 0 (range truth).
       const virt=['digital','membership'].includes((product as any).kind||'')
         ||(!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
       const bc=bundleCap(product as any); // dec28-next34
       const ps=vs.filter((v:any)=>virt||(bc!==undefined?bc>0:isPurchasable(v))).map((v:any)=>Number(v.price)).filter((n:number)=>Number.isFinite(n)&&n>=0); // dec29-next44: Rs 0 variant bhi sab se sasti purchasable hai
       const all=vs.map((v:any)=>Number(v.price)).filter((n:number)=>Number.isFinite(n)&&n>=0);
       const lo=ps.length?Math.min(...ps):all.length?Math.min(...all):(Number.isFinite(product.price)&&product.price>=0?product.price:null),hi=ps.length?Math.max(...ps):lo;
       // dec28-next25: preorder too (digital/membership already) — a
       // live preorder at stock 0 is buyable, not "Stock khatam".
       const virtual=['digital','membership'].includes((product as any).kind||'')
         ||(!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
       // dec29-next48: sab variants inactive = sold out (base stock jhoot);
       // no-variant backorder/untracked = buyable.
       const deadVariants=(product.variants||[]).length>0&&vs.length===0;
       const buyable=!deadVariants&&(virtual||(bc!==undefined?bc>0:vs.length?vs.some((v:any)=>isPurchasable(v)):isPurchasable({stock:product.stock,trackStock:(product as any).trackStock,backorder:(product as any).backorder} as any)));
       if(lo===null)return <>Qeemat store se pooch lein</>;
       return <>{hi!==null&&hi>lo?`${money(lo,currency)} se shuru`:money(lo,currency)}{' '}
        {(()=>{const ca=headlineCompareAt(product as any);return ca?<s className="muted"> {money(ca,currency)}</s>:null})()}
        {!buyable&&<span className="pill"> Stock khatam hai</span>}
        {(()=>{/* dec28-next33: headline is the FULL price — name the
           advance due now + balance at release beside it. */
         const pct=(product as any).preorderDepositPercent;
         if(!(product as any).preorderReleaseAt||new Date((product as any).preorderReleaseAt)<=new Date()||pct==null||pct<0||pct>=100)return null; // dec29-next59: release guzar jaye to advance jhoot (digital/membership virt se chal raha tha)
         const adv=Math.round(lo*Math.min(100,Math.max(0,pct)))/100;
         return <span className="muted" style={{display:'block',fontSize:13,fontWeight:600}}>
          Pre-order · {adv>0?`abhi advance ${money(adv,currency)}${hi!==null&&hi>lo?' se shuru':''}, baaki release par`:'abhi advance nahi, kul qeemat release par'}</span>})()}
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
