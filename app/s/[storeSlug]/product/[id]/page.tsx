
import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';import {money} from '@/lib/utils';
import {AddToCart} from '@/components/storefront';import {ReviewsSection} from '@/components/reviews-section';import {reviewSummary,verifiedBuyerEmails,publicReview} from '@/lib/reviews';import {hasApp} from '@/lib/apps';
import {WishlistButton,BackInStockForm} from '@/components/storefront-apps';import {StickyBuyBar} from '@/components/sticky-buy-bar';import {RecentlyViewed,TrackRecent} from '@/components/recently-viewed';import {ViewContentEvent} from '@/components/pixels';import {Stars} from '@/components/ui';import {ProductCard} from '@/components/product-card';import {ProductGlassPanel} from '@/components/product-glass-panel';import {ProductShare} from '@/components/product-share';import {ProductGallery} from '@/components/product-gallery';import {variantPriceRange,totalVariantStock,hasRealVariants} from '@/lib/variants';
import {JsonLd} from '@/components/json-ld';import {buildMetadata,productJsonLd,breadcrumbJsonLd,metaDescription} from '@/lib/seo';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Product not found',noindex:true});
 const product=await prisma.product.findFirst({where:{id,storeId:store.id,status:'active'}});
 if(!product)return buildMetadata({title:`Product not found — ${store.name}`,noindex:true});
 const currency=store.themeObj.currency||'Rs';
 return buildMetadata({title:`${product.title} — ${store.name}`,
  description:metaDescription(product.description)||`Buy ${product.title} at ${store.name}.`,
  path:`/s/${storeSlug}/product/${product.id}`,image:product.image||undefined,imageAlt:product.title,
  siteName:store.name,type:'product',price:{amount:product.price,currency},
  availability:product.stock>0?'in stock':'out of stock',
  keywords:[product.title,store.name,store.category].filter(Boolean) as string[]});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const product=await prisma.product.findFirst({where:{id,storeId:store.id,status:'active'},include:{variants:true,collection:true,
  reviews:{where:{status:'approved'},orderBy:{createdAt:'desc'}}}});
 if(!product)notFound();
 const avg=product.reviews.length?product.reviews.reduce((a,r)=>a+r.rating,0)/product.reviews.length:0;
 const vRange=variantPriceRange(product.variants,product.price);
 const vStock=product.variants.length?totalVariantStock(product.variants):product.stock;
 const realVariants=hasRealVariants(product.variants);
 // Related: same collection first (newest first), then fill remaining slots
 // with the store's newest other active products — never duplicates/current.
 const sameCollection=product.collectionId?await prisma.product.findMany({where:{storeId:store.id,status:'active',collectionId:product.collectionId,id:{not:id}},take:4,orderBy:{createdAt:'desc'},include:{reviews:{where:{status:'approved'},select:{rating:true}}}}):[];
 const related=sameCollection.length>=4?sameCollection:[...sameCollection,...await prisma.product.findMany({where:{storeId:store.id,status:'active',id:{notIn:[id,...sameCollection.map(p=>p.id)]}},take:4-sameCollection.length,orderBy:{createdAt:'desc'},include:{reviews:{where:{status:'approved'},select:{rating:true}}}})];
 const appsOn=(k:string)=>hasApp(store as any,k);
 const verified=appsOn('reviews')?await verifiedBuyerEmails(store.id,product.id):new Set<string>();
 const initialReviews=product.reviews.slice(0,10).map(r=>({...publicReview(r,verified),createdAt:r.createdAt.toISOString()}));
 const jsonLd=[productJsonLd({store:store as any,product:product as any,currency,priceMin:vRange.min,priceMax:vRange.max,offerCount:realVariants?product.variants.length:1,stock:vStock,reviewsEnabled:appsOn('reviews')}),
  breadcrumbJsonLd([{name:store.name,path:`/s/${storeSlug}`},{name:'Shop',path:`/s/${storeSlug}/shop`},...(product.collection?[{name:product.collection.title,path:`/s/${storeSlug}/shop?collection=${product.collection.slug}`}]:[]),{name:product.title,path:`/s/${storeSlug}/product/${product.id}`}])];
 return <div>
  <JsonLd data={jsonLd}/>
  <ViewContentEvent id={product.id} title={product.title} price={product.price} currency={currency}/>
  {appsOn('recently')&&<TrackRecent slug={storeSlug} product={JSON.parse(JSON.stringify(product))}/>}
  <Link href={`/s/${storeSlug}/shop`} className="muted">← Shop</Link>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))',marginTop:18,alignItems:'start'}}>
   <div><ProductGallery image={product.image} title={product.title}/></div>
   <div>
    {product.collection&&<span className="pill">{product.collection.title}</span>}
    <h1 style={{fontSize:'clamp(27px,7vw,40px)',lineHeight:1.12,overflowWrap:'anywhere',letterSpacing:-1,margin:'12px 0'}}>{product.title}</h1>
    {appsOn('reviews')&&product.reviews.length>0&&<p><a href="#reviews" style={{color:'inherit',textDecoration:'none'}}><Stars n={avg}/> <span className="muted">{avg.toFixed(1)} ({product.reviews.length} reviews)</span></a></p>}
    <div className="row"><span style={{fontSize:30,fontWeight:800,color:t.accent}}>{vRange.max>vRange.min?`${money(vRange.min,currency)} – ${money(vRange.max,currency)}`:money(vRange.min,currency)}</span>
    {product.compareAt&&product.compareAt>vRange.min&&<s className="muted" style={{fontSize:20}}>{money(product.compareAt,currency)}</s>}
    {realVariants&&<span className="pill">{product.variants.length} variants</span>}</div>
    <p style={{lineHeight:1.7}}>{product.description}</p>
    <ProductGlassPanel stock={vStock} price={vRange.min} compareAt={product.compareAt} currency={currency} codEnabled={!!store.settingsObj.codEnabled} bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled}/>
    <AddToCart slug={storeSlug} currency={currency} product={JSON.parse(JSON.stringify(product))}/>
    <div className="row" style={{marginTop:14}}>
     {appsOn('wishlist')&&<WishlistButton slug={storeSlug} product={JSON.parse(JSON.stringify(product))}/>}
     <ProductShare title={product.title} storeName={store.name}/>
     {appsOn('loyalty')&&<span className="pill">Earn {Math.max(1,Math.floor(product.price/100))} loyalty points</span>}
    </div>
    {appsOn('backinstock')&&vStock<=0&&<BackInStockForm slug={storeSlug} productId={product.id}/>}
    {appsOn('quickbuy')&&<StickyBuyBar slug={storeSlug} currency={currency} accent={t.accent} product={JSON.parse(JSON.stringify(product))}/>}
   </div>
  </div>
  {appsOn('reviews')&&<ReviewsSection slug={storeSlug} productId={product.id} initial={initialReviews} summary={reviewSummary(product.reviews)} accent={t.accent}/>}
  {appsOn('recently')&&<RecentlyViewed slug={storeSlug} currentId={product.id} currency={currency} accent={t.accent}/>}
  {related.length>0&&<section style={{marginTop:50}}><h2>You may also like</h2>
   <div className="grid grid4">{related.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={appsOn('wishlist')}/>)}</div></section>}
 </div>
}
