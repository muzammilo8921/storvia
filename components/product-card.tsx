
import Link from 'next/link';
import {currencyExponent} from '@/lib/markets'; // dec29-next56 lib money 2-decimal JPY/KWD par jhoot tha
import {WishlistHeart} from './wishlist';
import {SharedPhotoLink} from './shopper-micro'; // dec31-next142 shared-element photo
import {SafeImage} from './safe-image';
import {QuickView} from './quick-view';
import {isProductListed} from '@/lib/products';
import {productRating,bundleCap,headlineCompareAt} from '@/lib/catalog';
import {isPurchasable,featuredImage,parseMedia} from '@/lib/product-options';
import {publicProduct} from '@/lib/public-product';
import {isOffValue} from '@/lib/validation'; // dec29-next72: dto normalize karta hai, card bhi wahi sach
// Rs/PKR prices display as whole rupees (no paisa decimals) on cards.
const safeAccent=(v:unknown)=>typeof v==='string'&&(/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim())||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(v.trim()))?v.trim():undefined; // dec30-next85 accent url(evil) tracking pixel tha
const safeCurrency=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim().slice(0,12):'Rs'; // dec30-next85 object/be-had currency qeemat bigaadti thi
const fmtPrice=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())
 ?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
export function ProductCard({slug,product,currency:rawCurrency,accent:rawAccent,wishlist,reviews,quickView=true,stale=false,preview=false}:{slug:string;product:any;currency:string;accent?:string;wishlist?:boolean;reviews?:boolean;quickView?:boolean;stale?:boolean;preview?:boolean}){ // dec29-next58: stale snapshot par buyable/sold-out dono jhoot
 const currency=safeCurrency(rawCurrency);const accent=safeAccent(rawAccent);
 // Listing surfaces only: unlisted/hidden/scheduled/archived never render as cards.
 if(product.status&&!isProductListed(product))return null;
 // Review stars are the Reviews app's storefront surface: uninstalling it
 // (or switching reviews off for this product) must hide them everywhere,
 // cards and quick-view included. Callers pass reviews={hasApp(store,'reviews')}.
 const showReviews=!!reviews&&product.reviewsEnabled!==false;
 const ratingRaw=showReviews?productRating(product):{avg:0,count:0};
 const avg=Number.isFinite(ratingRaw.avg)?ratingRaw.avg:0;
 const count=Number.isInteger(ratingRaw.count)&&ratingRaw.count>0&&ratingRaw.count<=10000000?ratingRaw.count:0; // dec30-next85 be-had raye ginti
 const title=typeof product.title==='string'&&product.title.trim()?product.title.trim().slice(0,160):'Cheez'; // dec30-next85 be-had title card phaila deta tha
 const shortDesc=typeof product.shortDescription==='string'?product.shortDescription.slice(0,240):'';
 // Plain DTO subset for the client quick-view/wishlist heart: built from
 // the publicProduct allowlist, so sku/barcode/email/internal fields can
 // never cross to the browser even if a caller passes a raw Prisma row.
 const dto=publicProduct(product);
 const qv={id:dto.id,slug:dto.slug,title,price:0,
  compareAt:dto.compareAt,image:featuredImage(product),stock:dto.stock??0, // dec28-next27: dto stock already bucketed (<=5 exact); re-99-ing killed quick-view qty cap
  options:dto.options||'[]',media:dto.media||'[]',kind:dto.kind,
  preorderReleaseAt:dto.preorderReleaseAt,preorderDepositPercent:dto.preorderDepositPercent??null,
  bundleAvailable:dto.bundleAvailable,
  requiresShipping:dto.requiresShipping,weightKg:dto.weightKg||0,
  vendor:dto.vendor||'',productType:dto.productType||'',
  shortDescription:dto.shortDescription||'',description:dto.description||'',
  ratingAvg:avg,ratingCount:count,
  variants:(dto.variants||[]).filter((v:any)=>v&&v.id&&typeof v.price==='number'&&Number.isFinite(v.price)&&v.price>=0) // dec29-next77: negative/NaN variant Rs -500 headline tha
   .map((v:any)=>({...v}))}; // bucketed stock rides through (see above)
 // dec28-next25: digital/membership/preorder are buyable at stock 0
 // (same truth as AddToCart/catalog isBuyable) — card said "Sold out".
 const virtual=['digital','membership'].includes(dto.kind)
  ||(!!dto.preorderReleaseAt&&new Date(dto.preorderReleaseAt)>new Date());
 const bc=bundleCap(dto); // dec28-next34: component-derived bundle stock
 // dec29-next48: variants exist but every one inactive = checkout rejects
 // (it resolves variants[0]); virtual/bundle must not promise buyable.
 const deadVariants=((dto.variants||[]).length>0&&qv.variants.length===0)||(qv.variants.length>0&&!qv.variants.some((v:any)=>!isOffValue(v.active)));
 const buyable=!deadVariants&&(virtual||(bc!==undefined?bc>0:qv.variants.length?qv.variants.some((v:any)=>isPurchasable(v)):isPurchasable({title:product.title||'',price:product.price??0,stock:product.stock??0,trackStock:product.trackStock,backorder:product.backorder})));
 // Variant prices differ: card must not promise the base price for every
 // size/option — show the cheapest purchasable price as "se shuru".
 // Nothing purchasable: cheapest variant (headline fallback), not base.
 // dec28-next26: virtual variants all sell at stock 0, so their prices
 // form the range too — cheapest alone read as a fixed price.
 // dec29-next48: virtual/bundle bypassed the active check — an inactive
 // cheap variant headlined "se shuru" at a price nobody can pay (catalog
 // purchasableVariants already filters active; card must match).
 const purchasablePrices=qv.variants.filter((v:any)=>!isOffValue(v.active)&&(virtual||(bc!==undefined?bc>0:isPurchasable(v)))).map((v:any)=>v.price);
 const allPrices=qv.variants.filter((v:any)=>!isOffValue(v.active)).map((v:any)=>v.price);
 const baseSane=typeof product.price==='number'&&Number.isFinite(product.price)&&product.price>=0?product.price:null;
 const minPrice=purchasablePrices.length?Math.min(...purchasablePrices)
  :allPrices.length?Math.min(...allPrices):baseSane;
 const priceRange=minPrice!==null&&purchasablePrices.length>1&&Math.max(...purchasablePrices)>minPrice;
 // Heart saves qv.price as savedPrice: base price made wishlist
 // price-drop/total lie for variant products (dec28-next24).
 qv.price=minPrice??0;
 const cardAlt=((typeof parseMedia(product.media).find((m:any)=>m.kind==='image')?.alt==='string'&&parseMedia(product.media).find((m:any)=>m.kind==='image')?.alt)||title).slice(0,160);
 const cardInner=<>
  <SafeImage src={featuredImage(product)} alt={cardAlt} width={800} height={600} sizes="(max-width:640px) 50vw, (max-width:1024px) 33vw, 300px" loading="lazy" decoding="async" fetchPriority="low"/>
  <div className="product-body">
   <b>{title}</b>
   {shortDesc&&<div className="muted" style={{marginTop:4,fontSize:13}}>{shortDesc}</div>}
   {count>0&&(()=>{const r=Math.min(5,Math.max(0,Number(avg)||0));return <div className="muted" style={{marginTop:4}} aria-label={`5 mein se ${r.toFixed(1)} stars, ${count} raye`}><span className="stars" aria-hidden="true">{'★'.repeat(Math.round(r))}{'☆'.repeat(5-Math.round(r))}</span> {r.toFixed(1)} ({count} raye)</div>})()}
   <div className="row" style={{marginTop:8,flexWrap:'wrap',gap:8,alignItems:'baseline'}}>
    {minPrice!==null?<b style={{color:accent||'#6d28d9'}}>{fmtPrice(minPrice,currency)}{priceRange&&<span style={{fontWeight:600}}> se shuru</span>}</b>
     :<b style={{color:accent||'#6d28d9'}}>Qeemat store se pooch lein</b>}
    {minPrice!==null&&(()=>{const ca=headlineCompareAt({...product,variants:qv.variants,bundleAvailable:dto.bundleAvailable});return ca&&Number.isFinite(ca)&&ca>minPrice?<s className="muted" aria-label={`purani qeemat ${fmtPrice(ca,currency)}`}>{fmtPrice(ca,currency)}</s>:null})()}
    {priceRange&&<span className="muted" style={{fontSize:13}}>size / option par qeemat badal sakti hai</span>}
    {stale?<span className="pill">Taaza qeemat / stock check nahi hua</span>:minPrice===null?<span className="pill">Qeemat tay nahi hai</span>:!buyable&&<span className="pill">Sold out — stock khatam</span>}
   </div>
   {(()=>{/* dec28-next33: deposit preorder — card promised only the
      full price; the advance/balance split appeared after opening
      the buy box (wishlist already named it, next30). */
    const pct=dto.preorderDepositPercent;
    const live=!!dto.preorderReleaseAt&&new Date(dto.preorderReleaseAt)>new Date();
    if(!live||pct==null||pct<0||pct>=100||minPrice===null)return null; // dec29-next59: negative deposit = server full-now, advance-0 jhoot tha
    const adv=Math.round(minPrice*Math.min(100,Math.max(0,pct)))/100;
    return <div className="muted" style={{marginTop:4,fontSize:13,fontWeight:600}}>
     Pre-order · {adv>0?(<>abhi advance {fmtPrice(adv,currency)}{priceRange?' se shuru':''}, baaki release par</>):'abhi advance nahi, kul qeemat release par'}</div>})()}
  </div>
 </>;
 return <div translate="no" className="product-card notranslate" style={{position:'relative'}}>
  {wishlist&&!stale&&minPrice!==null&&<span style={{position:'absolute',top:10,right:10,zIndex:2,...(preview?{pointerEvents:'none' as const}:{})}}><WishlistHeart slug={slug} product={qv} preview={preview}/></span>}
  {quickView&&!stale&&minPrice!==null&&<QuickView slug={slug} product={qv} currency={currency} accent={accent}/>}
  {/* Customize preview: inert card body, same look — the live
      product link was a focusable dead end there (next139 probe). */}
  {preview
   ? <div data-preview-link style={{display:'block',color:'inherit',textDecoration:'none',height:'100%'}}>{cardInner}</div>
   : <SharedPhotoLink href={`/s/${encodeURIComponent(String(slug||''))}/product/${encodeURIComponent(String(product.slug||product.id||''))}`}
   style={{display:'block',color:'inherit',textDecoration:'none',height:'100%'}}>{cardInner}</SharedPhotoLink>}
 </div>
}


