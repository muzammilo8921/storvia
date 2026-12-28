
import Link from 'next/link';
import {money} from '@/lib/utils';
import {WishlistHeart} from './wishlist';
import {SafeImage} from './safe-image';
import {QuickView} from './quick-view';
import {isProductListed} from '@/lib/products';
import {productRating,bundleCap,headlineCompareAt} from '@/lib/catalog';
import {isPurchasable,featuredImage,parseMedia} from '@/lib/product-options';
import {publicProduct} from '@/lib/public-product';
// Rs/PKR prices display as whole rupees (no paisa decimals) on cards.
const fmtPrice=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())
 ?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:money(n,currency);
export function ProductCard({slug,product,currency,accent,wishlist,reviews,quickView=true}:{slug:string;product:any;currency:string;accent?:string;wishlist?:boolean;reviews?:boolean;quickView?:boolean}){
 // Listing surfaces only: unlisted/hidden/scheduled/archived never render as cards.
 if(product.status&&!isProductListed(product))return null;
 // Review stars are the Reviews app's storefront surface: uninstalling it
 // (or switching reviews off for this product) must hide them everywhere,
 // cards and quick-view included. Callers pass reviews={hasApp(store,'reviews')}.
 const showReviews=!!reviews&&product.reviewsEnabled!==false;
 const {avg,count}=showReviews?productRating(product):{avg:0,count:0};
 // Plain DTO subset for the client quick-view/wishlist heart: built from
 // the publicProduct allowlist, so sku/barcode/email/internal fields can
 // never cross to the browser even if a caller passes a raw Prisma row.
 const dto=publicProduct(product);
 const qv={id:dto.id,slug:dto.slug,title:dto.title,price:0,
  compareAt:dto.compareAt,image:featuredImage(product),stock:dto.stock??0, // dec28-next27: dto stock already bucketed (<=5 exact); re-99-ing killed quick-view qty cap
  options:dto.options||'[]',media:dto.media||'[]',kind:dto.kind,
  preorderReleaseAt:dto.preorderReleaseAt,preorderDepositPercent:dto.preorderDepositPercent??null,
  bundleAvailable:dto.bundleAvailable,
  requiresShipping:dto.requiresShipping,weightKg:dto.weightKg||0,
  vendor:dto.vendor||'',productType:dto.productType||'',
  shortDescription:dto.shortDescription||'',description:dto.description||'',
  ratingAvg:avg,ratingCount:count,
  variants:(dto.variants||[]).filter((v:any)=>v&&v.id&&typeof v.price==='number')
   .map((v:any)=>({...v}))}; // bucketed stock rides through (see above)
 // dec28-next25: digital/membership/preorder are buyable at stock 0
 // (same truth as AddToCart/catalog isBuyable) — card said "Sold out".
 const virtual=['digital','membership'].includes(dto.kind)
  ||(!!dto.preorderReleaseAt&&new Date(dto.preorderReleaseAt)>new Date());
 const bc=bundleCap(dto); // dec28-next34: component-derived bundle stock
 const buyable=virtual||(bc!==undefined?bc>0:qv.variants.length?qv.variants.some((v:any)=>isPurchasable(v)):isPurchasable({title:product.title||'',price:product.price??0,stock:product.stock??0,trackStock:product.trackStock,backorder:product.backorder}));
 // Variant prices differ: card must not promise the base price for every
 // size/option — show the cheapest purchasable price as "se shuru".
 // Nothing purchasable: cheapest variant (headline fallback), not base.
 // dec28-next26: virtual variants all sell at stock 0, so their prices
 // form the range too — cheapest alone read as a fixed price.
 const purchasablePrices=qv.variants.filter((v:any)=>virtual||(bc!==undefined?bc>0:isPurchasable(v))).map((v:any)=>v.price);
 const allPrices=qv.variants.map((v:any)=>v.price);
 const minPrice=purchasablePrices.length?Math.min(...purchasablePrices)
  :allPrices.length?Math.min(...allPrices):product.price;
 const priceRange=purchasablePrices.length>1&&Math.max(...purchasablePrices)>minPrice;
 // Heart saves qv.price as savedPrice: base price made wishlist
 // price-drop/total lie for variant products (dec28-next24).
 qv.price=minPrice;
 const cardAlt=parseMedia(product.media).find((m:any)=>m.kind==='image')?.alt||product.title;
 return <div className="product-card" style={{position:'relative'}}>
  {wishlist&&<span style={{position:'absolute',top:10,right:10,zIndex:2}}><WishlistHeart slug={slug} product={qv}/></span>}
  {quickView&&<QuickView slug={slug} product={qv} currency={currency} accent={accent}/>}
  <Link href={`/s/${slug}/product/${product.slug||product.id}`}
   style={{display:'block',color:'inherit',textDecoration:'none',height:'100%'}}>
  <SafeImage src={featuredImage(product)} alt={cardAlt} width={800} height={600} sizes="(max-width:640px) 50vw, (max-width:1024px) 33vw, 300px" loading="lazy" decoding="async" fetchPriority="low"/>
  <div className="product-body">
   <b>{product.title}</b>
   {product.shortDescription&&<div className="muted" style={{marginTop:4,fontSize:13}}>{product.shortDescription}</div>}
   {count>0&&<div className="muted" style={{marginTop:4}} aria-label={`5 mein se ${Number(avg).toFixed(1)} stars, ${count} raye`}><span className="stars" aria-hidden="true">{'★'.repeat(Math.round(avg))}{'☆'.repeat(5-Math.round(avg))}</span> {Number(avg).toFixed(1)} ({count} raye)</div>}
   <div className="row" style={{marginTop:8,flexWrap:'wrap',gap:8,alignItems:'baseline'}}>
    <b style={{color:accent||'#6d28d9'}}>{fmtPrice(minPrice,currency)}{priceRange&&<span style={{fontWeight:600}}> se shuru</span>}</b>
    {(()=>{const ca=headlineCompareAt({...product,variants:qv.variants,bundleAvailable:dto.bundleAvailable});return ca?<s className="muted" aria-label={`purani qeemat ${fmtPrice(ca,currency)}`}>{fmtPrice(ca,currency)}</s>:null})()}
    {priceRange&&<span className="muted" style={{fontSize:13}}>size / option par qeemat badal sakti hai</span>}
    {!buyable&&<span className="pill">Sold out — stock khatam</span>}
   </div>
   {(()=>{/* dec28-next33: deposit preorder — card promised only the
      full price; the advance/balance split appeared after opening
      the buy box (wishlist already named it, next30). */
    const pct=dto.preorderDepositPercent;
    const live=!!dto.preorderReleaseAt&&new Date(dto.preorderReleaseAt)>new Date();
    if(!live||pct==null||pct>=100)return null;
    const adv=Math.round(minPrice*Math.min(100,Math.max(0,pct)))/100;
    return <div className="muted" style={{marginTop:4,fontSize:13,fontWeight:600}}>
     Pre-order · {adv>0?(<>abhi advance {fmtPrice(adv,currency)}{priceRange?' se shuru':''}, baaki release par</>):'abhi advance nahi, kul qeemat release par'}</div>})()}
  </div>
  </Link>
 </div>
}
