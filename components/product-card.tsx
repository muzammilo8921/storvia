
import Link from 'next/link';
import {money} from '@/lib/utils';
import {WishlistHeart} from './wishlist';
import {SafeImage} from './safe-image';
export function ProductCard({slug,product,currency,accent,wishlist}:{slug:string;product:any;currency:string;accent?:string;wishlist?:boolean}){
 return <Link href={`/s/${slug}/product/${product.id}`} className="product-card" style={{position:'relative'}}>
  {wishlist&&<span style={{position:'absolute',top:10,right:10,zIndex:2}}><WishlistHeart slug={slug} product={product}/></span>}
  <SafeImage src={product.image} alt={product.title} width={800} height={600} loading="lazy" decoding="async" fetchPriority="low"/>
  <div className="product-body">
   <b>{product.title}</b>
   {(()=>{const revs=Array.isArray(product.reviews)?product.reviews.filter((r:any)=>!r.status||r.status==='approved'):[];
     const count=product.reviewCount??revs.length;
     const avg=product.ratingAverage??(revs.length?revs.reduce((a:number,r:any)=>a+r.rating,0)/revs.length:0);
     return count>0?<div className="muted" style={{marginTop:4}}><span className="stars">{'★'.repeat(Math.round(avg))}{'☆'.repeat(5-Math.round(avg))}</span> {Number(avg).toFixed(1)} ({count})</div>:null})()}
   <div className="row" style={{marginTop:8}}>
    <b style={{color:accent||'#6d28d9'}}>{money(product.price,currency)}</b>
    {product.compareAt&&product.compareAt>product.price&&<s className="muted">{money(product.compareAt,currency)}</s>}
    {product.stock<=0&&<span className="pill">Sold out</span>}
   </div>
  </div>
 </Link>
}
