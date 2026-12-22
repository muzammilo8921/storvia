'use client';
import Script from 'next/script';
import {useEffect,useRef} from 'react';
import {usePathname} from 'next/navigation';

// Per-provider ID formats: a malformed ID must never inject a broken/foreign script.
const validMeta=(v?:string)=>!!v&&/^\d{5,20}$/.test(v.trim());
const validTikTok=(v?:string)=>!!v&&/^[A-Za-z0-9]{10,40}$/.test(v.trim());
const validGa=(v?:string)=>!!v&&/^(G|GT|AW)-[A-Za-z0-9-]{4,30}$/i.test(v.trim());
const validGtm=(v?:string)=>!!v&&/^GTM-[A-Za-z0-9]{4,20}$/i.test(v.trim());
// Meta/GA4 require ISO-4217; storefront currency is a display label (default "Rs").
export function isoCurrency(c?:string){const s=String(c||'').trim();if(/^[A-Za-z]{3}$/.test(s))return s.toUpperCase();
 const map:Record<string,string>={'Rs':'PKR','Rs.':'PKR','PKR':'PKR','$':'USD','€':'EUR','£':'GBP','₹':'INR','AED':'AED','د.إ':'AED'};return map[s]||'PKR';}
type Item={item_id:string;item_name:string;price:number;quantity?:number};
const dl=(obj:any)=>{try{const w:any=window;w.dataLayer=w.dataLayer||[];w.dataLayer.push({ecommerce:null});w.dataLayer.push(obj)}catch{}};
// Single funnel for every commerce event: Meta + TikTok + GA4 (gtag) + GTM (dataLayer).
export function trackCommerce(kind:'view_item'|'add_to_cart'|'begin_checkout'|'purchase',o:{value:number;currency?:string;items:Item[];transactionId?:string}){
 const w:any=typeof window!=='undefined'?window:{};const currency=isoCurrency(o.currency);const value=Number(o.value)||0;
 const ids=o.items.map(i=>i.item_id);const contents=o.items.map(i=>({id:i.item_id,quantity:i.quantity||1,item_price:i.price}));
 const metaName={view_item:'ViewContent',add_to_cart:'AddToCart',begin_checkout:'InitiateCheckout',purchase:'Purchase'}[kind];
 const ttName={view_item:'ViewContent',add_to_cart:'AddToCart',begin_checkout:'InitiateCheckout',purchase:'CompletePayment'}[kind];
 try{w.fbq&&w.fbq('track',metaName,{content_ids:ids,contents,content_type:'product',value,currency,...(o.transactionId?{order_id:o.transactionId}:{})})}catch{}
 // TikTok contents schema differs from Meta's: content_id/content_type/price.
 const ttContents=o.items.map(i=>({content_id:i.item_id,content_type:'product',content_name:i.item_name,quantity:i.quantity||1,price:i.price}));
 try{w.ttq&&w.ttq.track(ttName,{contents:ttContents,content_type:'product',value,currency,...(o.transactionId?{order_id:o.transactionId}:{})})}catch{}
 if(kind==='add_to_cart')try{w.__svAtc={ids,ts:Date.now()}}catch{} // lets tiktok-pixel.tsx avoid double-firing
 try{w.gtag&&w.gtag('event',kind,{currency,value,items:o.items,...(o.transactionId?{transaction_id:o.transactionId}:{})})}catch{}
 dl({event:kind,ecommerce:{currency,value,items:o.items,...(o.transactionId?{transaction_id:o.transactionId}:{})}});
}
export function trackAddToCart(p:{id:string;title:string;price:number;quantity?:number;currency?:string}){
 trackCommerce('add_to_cart',{value:p.price*(p.quantity||1),currency:p.currency,items:[{item_id:String(p.id),item_name:p.title,price:p.price,quantity:p.quantity||1}]});
}
export function PixelScripts({settings}:{settings:any}){
 const meta=String(settings?.metaPixelId||'').trim(),tiktok=String(settings?.tiktokPixelId||'').trim(),
       ga=String(settings?.gaId||'').trim().toUpperCase(),gtm=String(settings?.gtmId||'').trim().toUpperCase();
 const pathname=usePathname();const first=useRef(true);
 // SPA navigations don't reload scripts: fire PageView/page_view on route change (initial load already fired by init/config).
 useEffect(()=>{if(first.current){first.current=false;return}const w:any=window;const t=setTimeout(()=>{
   try{w.fbq&&w.fbq('track','PageView')}catch{} try{w.ttq&&w.ttq.page()}catch{}
   try{w.gtag&&validGa(ga)&&w.gtag('event','page_view',{page_path:pathname})}catch{}
   if(validGtm(gtm))dl({event:'page_view',page_path:pathname});
 },300);return()=>clearTimeout(t)},[pathname,ga,gtm]);
 return <>
  {validMeta(meta)&&<><Script id="meta-pixel" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${meta}');fbq('track','PageView');`}</Script>
  <noscript><img height="1" width="1" style={{display:'none'}} src={`https://www.facebook.com/tr?id=${meta}&ev=PageView&noscript=1`} alt=""/></noscript></>}
  {validTikTok(tiktok)&&<Script id="tiktok-pixel" strategy="afterInteractive">{`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${tiktok}');ttq.page();}(window,document,'ttq');`}</Script>}
  {validGa(ga)&&<><Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive"/>
  <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('js',new Date());gtag('config','${ga}');`}</Script></>}
  {validGtm(gtm)&&<><Script id="gtm" strategy="afterInteractive">{`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');`}</Script>
  <noscript><iframe src={`https://www.googletagmanager.com/ns.html?id=${gtm}`} height="0" width="0" style={{display:'none',visibility:'hidden'}} title="gtm"/></noscript></>}
 </>
}
export function PurchaseEvent({order,total,currency,items=[]}:{order:string;total:number;currency:string;items?:Item[]}){
 useEffect(()=>{
  const key='sv-purchase-'+order;
  try{if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,'1')}catch{}
  // Fire once, slightly delayed so afterInteractive pixel scripts have loaded (fbq/gtag queue calls anyway).
  const t=setTimeout(()=>trackCommerce('purchase',{value:total,currency,items,transactionId:order}),800);
  return()=>clearTimeout(t);
 },[order,total,currency,JSON.stringify(items)]);
 return null;
}
export function ViewContentEvent({id,title,price,currency}:{id:string;title:string;price:number;currency:string}){
 useEffect(()=>{const t=setTimeout(()=>trackCommerce('view_item',{value:price,currency,items:[{item_id:id,item_name:title,price}]}),600);
  return()=>clearTimeout(t)},[id,title,price,currency]);
 return null;
}
// Reads the storefront cart (localStorage) on the checkout page; deduped per cart fingerprint per session.
export function InitiateCheckoutEvent({slug,currency}:{slug:string;currency:string}){
 useEffect(()=>{const t=setTimeout(()=>{try{
   const raw=JSON.parse(localStorage.getItem(`storvia-cart-${slug}`)||'[]');if(!Array.isArray(raw)||!raw.length)return;
   const items:Item[]=raw.filter((i:any)=>i&&i.productId).map((i:any)=>({item_id:String(i.productId),item_name:String(i.title||''),price:Number(i.price)||0,quantity:Math.max(1,Number(i.quantity)||1)}));
   if(!items.length)return;const value=items.reduce((a,i)=>a+i.price*(i.quantity||1),0);
   const fp='sv-checkout-'+slug+'-'+items.map(i=>i.item_id+'x'+i.quantity).join(',')+'-'+value;
   try{if(sessionStorage.getItem(fp))return;sessionStorage.setItem(fp,'1')}catch{}
   trackCommerce('begin_checkout',{value,currency,items});
  }catch{}},800);return()=>clearTimeout(t)},[slug,currency]);
 return null;
}
