'use client';
import Script from 'next/script';
import {useEffect,useRef} from 'react';
import {usePathname} from 'next/navigation';

import {validMetaPixelId as validMeta,validTikTokPixelId as validTikTok,validGaId as validGa,validGtmId as validGtm,gtmAllowedOnPath,bearerTokenPath,pixelsAllowedOnPath,stripSensitiveSearch,isoCurrency} from '@/lib/pixel-ids';
export {isoCurrency};
type Item={item_id:string;item_name:string;price:number;quantity?:number};
/* Pixel isolation: fbq/ttq/gtag/GTM are page-global and survive SPA
   navigation, so without a binding, store B's events fire into store A's
   pixels (and a changed pixel ID never loads, Next dedupes the Script id).
   PixelScripts binds {slug,ids} on window; every event below is addressed
   to that store's IDs only (trackSingle / ttq.instance / send_to), skipped
   when the URL is a different store, and PixelScripts hard-reloads once
   when the loaded pixel identity changes so old containers truly unload. */
type PixelBinding={slug:string;meta:string;tiktok:string;ga:string;gtm:string};
const binding=():PixelBinding|null=>{try{return (window as any).__svPixel||null}catch{return null}};
const urlSlug=()=>{try{return location.pathname.match(/^\/s\/([^/]+)/)?.[1]||''}catch{return ''}};
const pixelBlocked=()=>{try{const w:any=window;
  if(w.__svPixelBlocked)return true;
  const b=binding(),u=urlSlug();
  return !!(b?.slug&&u&&b.slug!==u);}catch{return false}};
/* GTM is seller-controlled arbitrary JS (any tag the seller adds runs
   with full page access), unlike the fixed Meta/TikTok/GA4 snippets.
   On checkout/account/recover it could read form fields (email, phone,
   address, gift-card code, login/OTP inputs) — so the container never
   loads there and dataLayer pushes are dropped there. Custom domains
   serve these at /checkout etc. (no /s/<slug> prefix), hence the
   segment match instead of a prefix match.
   dec30-next99: it also never loads on /s/<slug> at all. That is the
   PLATFORM origin — the host holding merchant + platform-owner session
   cookies, where a signed-in seller/owner previewing a store stays
   instead of canonicalising to the store's domain. A malicious
   seller's tag there could call dashboard/owner APIs with the
   visitor's credentials (cross-tenant session abuse). GTM loads only
   on the store's own host (clean paths, no platform session cookie).
   lib/pixel-ids gtmAllowedOnPath is the single fail-closed gate. */
export const gtmSensitivePath=(path:string)=>/(^|\/)(checkout|account|recover)(\/|$)/.test(path||'');
const dl=(obj:any)=>{try{const w:any=window;const b=binding();
  if(!gtmAllowedOnPath(location.pathname))return;
  if(b?!b.gtm:!w.__svGtm)return; // dataLayer pushes only for this store's GTM
  w.dataLayer=w.dataLayer||[];w.dataLayer.push({ecommerce:null});w.dataLayer.push(obj)}catch{}};
// Single funnel for every commerce event: Meta + TikTok + GA4 (gtag) + GTM (dataLayer).
// Returns false when blocked (pixel identity changing / wrong store) so
// callers do not mark dedupe for an event that never fired.
/* dec30-next104: bearer-token pages (subscriptions?token=, recover?t=,
   unsubscribe/confirm?t=, discount/<code>, confirmation?proof=) must
   never hand the token to Meta/TikTok/Google via the full-URL PageView
   (dl/page_location) or to seller GTM tags. Fixed pixels don't load or
   fire there; confirmation keeps Purchase, with proof/token stripped
   from the URL first. lib/pixel-ids is the single fail-closed gate. */
const stripBearerFromUrl=()=>{try{
  const clean=stripSensitiveSearch(location.search);
  if(clean!==location.search)history.replaceState(null,'',location.pathname+clean+location.hash);
}catch{}};
export function trackCommerce(kind:'view_item'|'add_to_cart'|'begin_checkout'|'purchase',o:{value:number;currency?:string;items:Item[];transactionId?:string;eventId?:string}):boolean{
 const w:any=typeof window!=='undefined'?window:{};const currency=isoCurrency(o.currency);const value=Number(o.value)||0;
 if(typeof window!=='undefined'&&pixelBlocked())return false;
 if(typeof window!=='undefined'&&!pixelsAllowedOnPath(location.pathname))return false;
 if(typeof window!=='undefined'&&bearerTokenPath(location.pathname))stripBearerFromUrl();
 const b=binding();
 const items=Array.isArray(o.items)?o.items.filter(i=>i&&typeof i==='object'):[];
 const ids=items.map(i=>i.item_id);const contents=items.map(i=>({id:i.item_id,quantity:i.quantity||1,item_price:i.price}));
 const metaName={view_item:'ViewContent',add_to_cart:'AddToCart',begin_checkout:'InitiateCheckout',purchase:'Purchase'}[kind];
 const ttName={view_item:'ViewContent',add_to_cart:'AddToCart',begin_checkout:'InitiateCheckout',purchase:'CompletePayment'}[kind];
 const metaParams={content_ids:ids,contents,content_type:'product',value,currency,...(o.transactionId?{order_id:o.transactionId}:{})};
 try{if(w.fbq&&(!b||b.meta)){if(b?.meta)w.fbq('trackSingle',b.meta,metaName,metaParams,o.eventId?{eventID:o.eventId}:undefined);
  else w.fbq('track',metaName,metaParams,o.eventId?{eventID:o.eventId}:undefined)}}catch{}
 // TikTok contents schema differs from Meta's: content_id/content_type/price.
 const ttContents=items.map(i=>({content_id:i.item_id,content_type:'product',content_name:i.item_name,quantity:i.quantity||1,price:i.price}));
 const ttParams={contents:ttContents,content_type:'product',value,currency,...(o.transactionId?{order_id:o.transactionId}:{})};
 try{if(w.ttq&&(!b||b.tiktok)){const tt=b?.tiktok&&w.ttq.instance?w.ttq.instance(b.tiktok):w.ttq;
  tt.track&&tt.track(ttName,ttParams)}}catch{}
 if(kind==='add_to_cart')try{w.__svAtc={ids,ts:Date.now(),slug:b?.slug||urlSlug()}}catch{} // lets tiktok-pixel.tsx avoid double-firing
 try{if(w.gtag&&(!b||b.ga))w.gtag('event',kind,{currency,value,items,
  ...(b?.ga?{send_to:b.ga}:{}),...(o.transactionId?{transaction_id:o.transactionId}:{})})}catch{}
 dl({event:kind,ecommerce:{currency,value,items,...(o.transactionId?{transaction_id:o.transactionId}:{})}});
 return true;
}
export function trackAddToCart(p:{id:string;title:string;price:number;quantity?:number;currency?:string}){
 trackCommerce('add_to_cart',{value:p.price*(p.quantity||1),currency:p.currency,items:[{item_id:String(p.id),item_name:p.title,price:p.price,quantity:p.quantity||1}]});
}
export function PixelScripts({settings,slug=''}:{settings:any;slug?:string}){
 const meta=validMeta(String(settings?.metaPixelId||'').trim())?String(settings.metaPixelId).trim():'',
       tiktok=validTikTok(String(settings?.tiktokPixelId||'').trim())?String(settings.tiktokPixelId).trim():'',
       ga=validGa(String(settings?.gaId||'').trim())?String(settings.gaId).trim().toUpperCase():'',
       gtm=validGtm(String(settings?.gtmId||'').trim())?String(settings.gtmId).trim().toUpperCase():'';
 const pathname=usePathname();const first=useRef(true);
 const gtmOff=!gtmAllowedOnPath(pathname||'');
 const gtmLive=gtmOff?'':gtm;
 // dec30-next104: no fixed pixels on bearer-token pages (confirmation
 // excepted for Purchase; its proof is stripped by the inline script
 // below before any afterInteractive pixel can read the URL).
 const pixelsOff=!pixelsAllowedOnPath(pathname||'');
 const metaLive=pixelsOff?'':meta,tiktokLive=pixelsOff?'':tiktok,gaLive=pixelsOff?'':ga;
 const stripProof=bearerTokenPath(pathname||'')&&!pixelsOff;
 const ids=[metaLive,tiktokLive,gaLive,gtmLive].join('|');
 // Bind during render (client only) so child effects (ViewContent/Purchase)
 // already see this store's identity; flag a changing identity as blocked
 // until the reload below unloads the previous store's containers.
 if(typeof window!=='undefined'){const w:any=window;const prev=w.__svPixelIds;
  w.__svPixelBlocked=!!(prev&&prev.replace(/\|/g,'')&&prev!==ids);
  w.__svPixel={slug,meta:metaLive,tiktok:tiktokLive,ga:gaLive,gtm:gtmLive} as PixelBinding;w.__svGtm=!!gtmLive;}
 useEffect(()=>{const w:any=window;
  if(gtmOff&&w.__svGtmLoaded){location.reload();return;}
  const prev=w.__svPixelIds;
  if(prev&&prev.replace(/\|/g,'')&&prev!==ids){location.reload();return;}
  w.__svPixelIds=ids;w.__svPixelBlocked=false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ids]);
 // SPA navigations don't reload scripts: fire PageView/page_view on route change (initial load already fired by init/config).
 useEffect(()=>{if(first.current){first.current=false;return}const w:any=window;
   if(pixelBlocked())return;
   if(!pixelsAllowedOnPath(pathname||''))return;
   if(bearerTokenPath(pathname||''))stripBearerFromUrl();
   try{if(w.fbq&&meta)w.fbq('trackSingle',meta,'PageView')}catch{}
   try{if(w.ttq&&tiktok){const tt=w.ttq.instance?w.ttq.instance(tiktok):w.ttq;tt.page&&tt.page()}}catch{}
   try{w.gtag&&ga&&w.gtag('event','page_view',{page_path:pathname,send_to:ga})}catch{}
   if(gtmLive)dl({event:'page_view',page_path:pathname});
 },[pathname,meta,tiktok,ga,gtmLive]);
 return <>
  {stripProof&&<script dangerouslySetInnerHTML={{__html:"try{var u=new URL(location.href);['token','t','proof'].forEach(function(k){u.searchParams.delete(k)});history.replaceState(null,'',u.pathname+u.search+u.hash)}catch(e){}"}}/>}
  {validMeta(metaLive)&&<link rel="preconnect" href="https://connect.facebook.net"/>}
  {validTikTok(tiktokLive)&&<link rel="preconnect" href="https://analytics.tiktok.com"/>}
  {(validGa(gaLive)||validGtm(gtmLive))&&<link rel="preconnect" href="https://www.googletagmanager.com"/>}
  {validMeta(metaLive)&&<><Script id="meta-pixel" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaLive}');fbq('track','PageView');`}</Script>
  <noscript><img height="1" width="1" style={{display:'none'}} src={`https://www.facebook.com/tr?id=${metaLive}&ev=PageView&noscript=1`} alt=""/></noscript></>}
  {validTikTok(tiktokLive)&&<Script id="tiktok-pixel" strategy="afterInteractive">{`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${tiktokLive}');ttq.page();}(window,document,'ttq');`}</Script>}
  {validGa(gaLive)&&<><Script src={`https://www.googletagmanager.com/gtag/js?id=${gaLive}`} strategy="afterInteractive"/>
  <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('js',new Date());gtag('config','${gaLive}');`}</Script></>}
  {validGtm(gtmLive)&&<><Script id="gtm" strategy="afterInteractive">{`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmLive}');window.__svGtmLoaded=true;`}</Script>
  <noscript><iframe src={`https://www.googletagmanager.com/ns.html?id=${gtmLive}`} height="0" width="0" style={{display:'none',visibility:'hidden'}} title="gtm"/></noscript></>}
 </>
}
export function PurchaseEvent({order,total,currency,items=[]}:{order:string;total:number;currency:string;items?:Item[]}){
 useEffect(()=>{
  const key='sv-purchase-'+order;
  try{if(sessionStorage.getItem(key))return}catch{}
  // fbq/gtag/ttq stubs queue calls before their scripts load, so fire now;
  // mark dedupe only after firing so a quick navigation cannot lose it.
  const fired=trackCommerce('purchase',{value:total,currency,items,transactionId:order,eventId:'purchase-'+order}); // dedupes with server CAPI Purchase
  if(fired)try{sessionStorage.setItem(key,'1')}catch{}
 },[order,total,currency,JSON.stringify(items)]);
 return null;
}
export function ViewContentEvent({id,title,price,currency}:{id:string;title:string;price:number;currency:string}){
 useEffect(()=>{trackCommerce('view_item',{value:price,currency,items:[{item_id:id,item_name:title,price}]})},[id,title,price,currency]);
 return null;
}
// Reads the storefront cart (localStorage) on the checkout page; deduped per cart fingerprint per session.
export function InitiateCheckoutEvent({slug,currency}:{slug:string;currency:string}){
 useEffect(()=>{try{
   const raw=JSON.parse(localStorage.getItem(`storvia-cart-${slug}`)||'[]');if(!Array.isArray(raw)||!raw.length)return;
   const items:Item[]=raw.filter((i:any)=>i&&i.productId).map((i:any)=>({item_id:String(i.productId),item_name:String(i.title||''),price:Number(i.price)||0,quantity:Math.max(1,Number(i.quantity)||1)}));
   if(!items.length)return;const value=items.reduce((a,i)=>a+i.price*(i.quantity||1),0);
   const fp='sv-checkout-'+slug+'-'+items.map(i=>i.item_id+'x'+i.quantity).join(',')+'-'+value;
   try{if(sessionStorage.getItem(fp))return}catch{}
   const fired=trackCommerce('begin_checkout',{value,currency,items});
   if(fired)try{sessionStorage.setItem(fp,'1')}catch{}
  }catch{}},[slug,currency]);
 return null;
}
