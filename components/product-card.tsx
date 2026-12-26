
import Link from 'next/link';
import {money} from '@/lib/utils';
import {WishlistHeart} from './wishlist';
import {SafeImage} from './safe-image';
import {QuickView} from './quick-view';
import {isProductListed} from '@/lib/products';
import {productRating} from '@/lib/catalog';
import {isPurchasable,featuredImage,parseMedia} from '@/lib/product-options';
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
 // Plain subset for the client quick-view (no Dates/relations leak across).
 const qv={id:product.id,slug:product.slug,title:product.title,price:product.price,
  compareAt:product.compareAt??null,image:featuredImage(product),stock:product.stock??0,
  options:product.options||'[]',media:product.media||'[]',requiresShipping:product.requiresShipping!==false,weightKg:product.weightKg||0,
  vendor:product.vendor||'',productType:product.productType||'',
  shortDescription:product.shortDescription||'',description:product.description||'',
  ratingAvg:avg,ratingCount:count,
  variants:Array.isArray(product.variants)?product.variants
   .filter((v:any)=>v&&v.id&&typeof v.price==='number')
   .map((v:any)=>({id:v.id,title:v.title||'',price:v.price,stock:v.stock??0,
    weightKg:v.weightKg||0,compareAt:v.compareAt??null,image:v.image||'',
    optionValues:v.optionValues||'{}',trackStock:v.trackStock!==false,backorder:v.backorder||'deny',
    requiresShipping:v.requiresShipping!==false,active:v.active!==false,isDefault:!!v.isDefault,
    position:v.position||0})):[]};
 const buyable=qv.variants.length?qv.variants.some((v:any)=>isPurchasable(v)):product.stock>0;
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
   {count>0&&<div className="muted" style={{marginTop:4}}><span className="stars">{'★'.repeat(Math.round(avg))}{'☆'.repeat(5-Math.round(avg))}</span> {Number(avg).toFixed(1)} ({count})</div>}
   <div className="row" style={{marginTop:8,flexWrap:'wrap',gap:8,alignItems:'baseline'}}>
    <b style={{color:accent||'#6d28d9'}}>{fmtPrice(product.price,currency)}</b>
    {product.compareAt&&product.compareAt>product.price&&<s className="muted">{fmtPrice(product.compareAt,currency)}</s>}
    {!buyable&&<span className="pill">Sold out</span>}
   </div>
  </div>
  </Link>
 </div>
}
