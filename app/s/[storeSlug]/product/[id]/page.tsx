import '../../storefront-polish.css';

import Link from 'next/link';import {notFound,permanentRedirect} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';import {currencyExponent} from '@/lib/markets'; // dec29-next56
import {AddToCart} from '@/components/storefront';import {ReviewsSection} from '@/components/reviews-section';import {reviewSummary,publicReview} from '@/lib/reviews';import {publicProduct} from '@/lib/public-product';import {hasApp} from '@/lib/apps';
import {WishlistButton,BackInStockForm} from '@/components/storefront-apps';import {StickyBuyBar} from '@/components/sticky-buy-bar';import {RecentlyViewed,TrackRecent} from '@/components/recently-viewed';import {ViewContentEvent} from '@/components/pixels';import {Stars} from '@/components/ui';import {ProductCard} from '@/components/product-card';import {ProductGlassPanel} from '@/components/product-glass-panel';import {ProductShare} from '@/components/product-share';import {ProductGallery} from '@/components/product-gallery';import {variantPriceRange,hasRealVariants} from '@/lib/variants';
import {sanitizeHtml} from '@/lib/sanitize';import {isProductLive,listedProductWhere,liveProductWhere,parseTags,parseIdList} from '@/lib/products';
import {optionsForProduct,optionValuesFor,isPurchasable} from '@/lib/product-options';import {minPurchasablePrice,isBuyable,bundleCap,headlineCompareAt} from '@/lib/catalog';
import {isOffValue} from '@/lib/validation'; // dec29-next72
import {loyaltyConfig,pointsForAmount} from '@/lib/loyalty';import {getCustomerSession} from '@/lib/customer-account';import {activeMembership,attachBundleAvailability} from '@/lib/product-types-server';
import {JsonLd} from '@/components/json-ld';import {Breadcrumbs} from '@/components/breadcrumbs';import {buildMetadata,productJsonLd,breadcrumbJsonLd,metaDescription} from '@/lib/seo';
export const dynamic='force-dynamic';
// Rs/PKR prices display as whole rupees (no paisa decimals) storefront-wide.
const fmtPrice=(n:number,currency:string)=>/^(rs|pkr)$/i.test(String(currency||'').trim())
 ?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
// Exact stock is seller-private: client DTOs only carry buyable (99 cap,
// server revalidates/clamps) vs sold out (0, backorder state preserved).
const bucket=(n:any,track:any)=>track===false?99:n<=0?0:n<=5?n:99;
const maskStock=(dto:any)=>({...dto,stock:bucket(dto.stock,dto.trackStock),
 variants:(dto.variants||[]).map((v:any)=>({...v,stock:bucket(v.stock,v.trackStock)}))});
/** Param is slug (canonical), id (legacy links) or an old slug (redirect). */
async function resolveProduct(storeId:string,param:string,include?:any){
 const bySlug=await prisma.product.findFirst({where:{storeId,slug:param},...(include?{include}:{})});
 if(bySlug)return{product:bySlug,canonical:true};
 const byId=await prisma.product.findFirst({where:{storeId,id:param},...(include?{include}:{})});
 if(byId)return{product:byId,canonical:false};
 const redir=await (prisma as any).productRedirect.findFirst({where:{storeId,fromSlug:param},include:{product:include?{include}:true}}).catch(()=>null);
 if(redir?.product)return{product:redir.product,canonical:false};
 return{product:null,canonical:false};
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Product not found',noindex:true});
 const {product}=await resolveProduct(store.id,id,{variants:true});
 if(!product||!isProductLive(product as any))return buildMetadata({title:`Product not found — ${store.name}`,noindex:true});
 // Member-only: metadata is public (crawlers/link previews) — no title,
 // description, image or price may leak through it.
 if((product as any).memberOnly)return buildMetadata({title:`Members only — ${store.name}`,
  description:'This product is for store members.',path:`/s/${storeSlug}/product/${product.slug||product.id}`,
  noindex:true,siteName:store.name});
 const currency=store.themeObj.currency||'Rs';
 await attachBundleAvailability(store.id,[product] as any[]);
 return buildMetadata({title:(product as any).seoTitle?.trim()||`${product.title} — ${store.name}`,
  description:metaDescription((product as any).seoDescription||(product as any).shortDescription||product.description)||`Buy ${product.title} at ${store.name}.`,
  path:`/s/${storeSlug}/product/${product.slug||product.id}`,image:product.image||undefined,imageAlt:product.title,
  noindex:(product as any).visibility==='unlisted',
  siteName:store.name,type:'product',
  // dec28-next24: link preview promised base price + product.stock
  // (variant-only in-stock read "out of stock" at a price nobody pays).
  // dec28-next32: virtual (digital/membership/live preorder) variants sell
  // at stock 0 — OG fell back to base price + "out of stock" for them.
  price:{amount:minPurchasablePrice(product as any),currency},
  availability:isBuyable(product as any)?'in stock':'out of stock',
  keywords:[product.title,store.name,store.category,(product as any).vendor,(product as any).productType,...parseTags((product as any).tags)].filter(Boolean) as string[]});
}
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string;id:string}>;searchParams?:Promise<{variant?:string|string[]}>}){
 const {storeSlug,id}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const {product,canonical}=await resolveProduct(store.id,id,{variants:true,collection:true,
  reviews:{where:{status:'approved'},orderBy:{createdAt:'desc'},take:200,select:{id:true,productId:true,authorName:true,rating:true,title:true,body:true,createdAt:true,helpfulCount:true,reply:true,replyAt:true,verifiedBuyer:true}}});
 if(!product||!isProductLive(product as any))notFound();
 if((product as any).memberOnly){
  const sess=await getCustomerSession(store.id).catch(()=>null);
  const member=sess?await activeMembership(store.id,(sess as any).email||'').catch(()=>null):null;
  if(!member)return <div className="card" style={{textAlign:'center',padding:'clamp(24px,6vw,56px) clamp(16px,5vw,56px)',maxWidth:560,margin:'30px auto'}}>
   <h1>Sirf members ke liye</h1><p className="muted">Ye cheez sirf store ke members ke liye hai. Apne member account se login karein to dikhegi. {store.settingsObj.codEnabled?'Baaki cheezein baghair account, COD par bhi mil jati hain.':'Baaki cheezein baghair account bhi mil jati hain — payment bank / online hogi.'}</p>
   <div className="row" style={{justifyContent:'center',marginTop:20,flexWrap:'wrap'}}>
    <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${storeSlug}/account`}>Login karein</Link>
    <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${storeSlug}/shop`}>Shopping jaari rakhein</Link></div></div>;
 }
 if(!canonical){/* dec30-next96: purane/id link par share hua ?variant= canonical redirect mein gum na ho */
  const sp=searchParams?await searchParams.catch(()=>null):null;
  const vv=typeof sp?.variant==='string'?sp.variant.slice(0,200):'';
  permanentRedirect(`/s/${storeSlug}/product/${product.slug||product.id}${vv?`?variant=${encodeURIComponent(vv)}`:''}`);}
 // dec29-next77: reviews take:200 cap — 201+ par count/average/summary pehli 200 ka jhoot tha
 const reviewAgg=await prisma.review.groupBy({by:['rating'],where:{productId:product.id,status:'approved'},_count:{_all:true}}).catch(()=>null);
 const reviewSummaryAll=(()=>{if(!reviewAgg)return reviewSummary(product.reviews);
  const rows=reviewAgg.map((g:any)=>({rating:Math.min(5,Math.max(1,Number(g.rating)||0)),n:g._count?._all||0})).filter((g:any)=>g.n>0);
  const count=rows.reduce((a:number,g:any)=>a+g.n,0);if(!count)return reviewSummary(product.reviews);
  const average=rows.reduce((a:number,g:any)=>a+g.rating*g.n,0)/count;
  return {count,average:Math.round(average*10)/10,
   distribution:[5,4,3,2,1].map(stars=>{const n=rows.filter((g:any)=>Math.round(g.rating)===stars).reduce((a:number,g:any)=>a+g.n,0);
    return {stars,count:n,percent:Math.round(n/count*100)}}),
   recommendPercent:Math.round(rows.filter((g:any)=>g.rating>=4).reduce((a:number,g:any)=>a+g.n,0)/count*100)};})();
 const avg=Math.min(5,Math.max(0,reviewSummaryAll.average||0));
 // dec28-next24: headline/glass/loyalty/JSON-LD range is purchasable
 // variants only — cheapest sold-out size must not headline the page.
 // Nothing buyable: fall back to the full range (sold-out state shows).
 // dec28-next26: virtual variants all sell at stock 0 — headline range,
 // glass-panel stock, offer count and back-in-stock form all read them
 // as sold out while AddToCart sold them.
 await attachBundleAvailability(store.id,[product] as any[]);
 const virtual=['digital','membership'].includes((product as any).kind)
  ||(!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
 // dec28-next34: bundle headline/stock from components, not own stock.
 const bc=bundleCap(product as any);
 // dec29-next48: inactive variants priced the headline (virtual/bundle
 // bypass) and all-inactive read buyable while checkout rejects them;
 // no-variant backorder/untracked read sold out while card/catalog sell.
 const buyableVariants=product.variants.filter((v:any)=>!isOffValue(v.active)&&(virtual||(bc!==undefined?bc>0:isPurchasable(v))));
 const vRange=variantPriceRange(buyableVariants.length?buyableVariants:product.variants.filter((v:any)=>!isOffValue(v.active)),product.price);
 const deadVariants=product.variants.length>0&&!product.variants.some((v:any)=>!isOffValue(v.active));
 const anyBuyable=!deadVariants&&(virtual||(bc!==undefined?bc>0:product.variants.length?buyableVariants.length>0:isPurchasable({stock:product.stock,trackStock:(product as any).trackStock,backorder:(product as any).backorder} as any)));
 const headlineCa=headlineCompareAt(product as any); // dec28-next35: variant-own strike, not base
 const specAxes=optionsForProduct(product as any,product.variants as any);
 // dec29-next57: spec table band variant ke rang/size bhi gin deti thi —
 // sirf active variant mein mojood values dikhayein.
 const specOptions=specAxes.map(axis=>({...axis,values:axis.values.filter(ov=>product.variants.some((v:any)=>!isOffValue(v.active)&&optionValuesFor(v,specAxes)[axis.name]===ov.value))})).filter(axis=>axis.values.length);
 const realVariants=hasRealVariants(product.variants);
 // Related: same collection first (newest first), then fill remaining slots
 // with the store's newest other active products — never duplicates/current.
 // dec28-next25: upsell/cross/related cards need variants or variant-only
 // items show base price + false "Sold out" (product.stock is 0 for them).
 const pickIds=[...new Set([...parseIdList((product as any).upsellIds),...parseIdList((product as any).crossSellIds)])].filter(x=>x!==product.id);
 const picks=pickIds.length?await prisma.product.findMany({where:{storeId:store.id,...liveProductWhere(),memberOnly:false,id:{in:pickIds}},include:{reviews:{where:{status:'approved'},select:{rating:true}},variants:{orderBy:{position:'asc'},take:200, /* dec29-next50 dead-variant */select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}}):[];
 const byId=new Map(picks.map(x=>[x.id,x]));
 const upsells=parseIdList((product as any).upsellIds).map(x=>byId.get(x)).filter(Boolean) as typeof picks;
 const crossSellsRaw=parseIdList((product as any).crossSellIds).map(x=>byId.get(x)).filter(Boolean) as typeof picks;
 const crossSells=crossSellsRaw.filter(p=>!upsells.some(u=>u.id===p.id)); // dec29-next77: ek hi cheez upsell + cross dono mein dohra card thi
 const sameCollection=product.collectionId?await prisma.product.findMany({where:{storeId:store.id,...listedProductWhere(),collectionId:product.collectionId,id:{notIn:[product.id,...pickIds]}},take:4,orderBy:{createdAt:'desc'},include:{reviews:{where:{status:'approved'},select:{rating:true}},variants:{orderBy:{position:'asc'},take:200, /* dec29-next50 dead-variant */select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}}):[];
 const related=sameCollection.length>=4?sameCollection:[...sameCollection,...await prisma.product.findMany({where:{storeId:store.id,...listedProductWhere(),id:{notIn:[product.id,...pickIds,...sameCollection.map(p=>p.id)]}},take:4-sameCollection.length,orderBy:{createdAt:'desc'},include:{reviews:{where:{status:'approved'},select:{rating:true}},variants:{orderBy:{position:'asc'},take:200, /* dec29-next50 dead-variant */select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}})];
 await attachBundleAvailability(store.id,[...picks,...related] as any[]);
 const appsOn=(k:string)=>hasApp(store as any,k);
 const reviewsOn=appsOn('reviews')&&(product as any).reviewsEnabled!==false;
 const anySoldOutVariant=!virtual&&bc===undefined&&product.variants.some((v:any)=>!isOffValue(v.active)&&!isPurchasable(v)); // dec29-next57: band variant par stock-khabar form jhoot tha
 const pub=maskStock(publicProduct(product));
 const initialReviews=product.reviews.slice(0,10).map((r:any)=>({...publicReview(r),createdAt:r.createdAt.toISOString()}));
 const jsonLd=[productJsonLd({store:store as any,product:product as any,currency,priceMin:vRange.min,priceMax:vRange.max,offerCount:realVariants?Math.max(1,buyableVariants.length):1,stock:anyBuyable?99:0,reviewsEnabled:reviewsOn}),
  breadcrumbJsonLd([{name:store.name,path:`/s/${storeSlug}`},{name:'Shop',path:`/s/${storeSlug}/shop`},...(product.collection?[{name:product.collection.title,path:`/s/${storeSlug}/collections/${product.collection.slug}`}]:[]),{name:product.title,path:`/s/${storeSlug}/product/${product.slug||product.id}`}])];
 return <div>
  <JsonLd data={jsonLd}/>
  <ViewContentEvent id={product.id} title={product.title} price={vRange.min} currency={currency}/>
  {appsOn('recently')&&<TrackRecent slug={storeSlug} product={pub}/>}
  <Breadcrumbs jsonLd={false} items={[{name:store.name,href:`/s/${storeSlug}`},
   ...(product.collection?[{name:'Collections',href:`/s/${storeSlug}/collections`},
    {name:product.collection.title,href:`/s/${storeSlug}/collections/${encodeURIComponent(product.collection.slug)}`}]
    :[{name:'Shop',href:`/s/${storeSlug}/shop`}]),
   {name:product.title}]}/>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',marginTop:18,alignItems:'start'}}>
   <div><ProductGallery image={product.image} title={product.title} media={(product as any).media}/></div>
   <div>
    {product.collection&&<Link className="pill" href={`/s/${storeSlug}/collections/${encodeURIComponent(product.collection.slug)}`}>{product.collection.title}</Link>}
    <h1 style={{fontSize:'clamp(27px,7vw,40px)',lineHeight:1.12,overflowWrap:'anywhere',letterSpacing:-1,margin:'12px 0'}}>{product.title}</h1>
    {reviewsOn&&reviewSummaryAll.count>0&&<p><a href="#reviews" style={{color:'inherit',textDecoration:'none'}}><Stars n={avg}/> <span className="muted">{avg.toFixed(1)} ({reviewSummaryAll.count} reviews)</span></a></p>}
    <div className="row" style={{flexWrap:'wrap',gap:10}}><span style={{fontSize:30,fontWeight:800,color:t.accent}}>{vRange.max>vRange.min?`${fmtPrice(vRange.min,currency)} – ${fmtPrice(vRange.max,currency)}`:fmtPrice(vRange.min,currency)}</span>
    {headlineCa&&<s className="muted" style={{fontSize:20}}>{fmtPrice(headlineCa,currency)}</s>}
    </div>
    {(()=>{/* dec28-next33: headline is full price — advance/balance
       split named here, not only inside the buy box below. */
     const pct=(product as any).preorderDepositPercent;
     const live=!!(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date();
     if(!live||pct==null||pct<0||pct>=100)return null; // dec29-next59 negative=full-now
     const adv=Math.round(vRange.min*Math.min(100,Math.max(0,pct)))/100;
     return <p style={{margin:'6px 0 0',fontSize:14,fontWeight:700,color:'#b45309'}}>
      Pre-order · {adv>0?`abhi advance ${fmtPrice(adv,currency)}${vRange.max>vRange.min?' se shuru':''}, baaki release par dena hoga`:'abhi advance nahi, kul qeemat release par deni hogi'}</p>})()}
    {realVariants&&<p className="muted" style={{margin:'6px 0 0',fontSize:14}}>{vRange.max>vRange.min?'Qeemat size / rang ke hisaab se badalti hai — neechay apna option chunein, usi ki qeemat aur stock saaf dikh jayega.':'Sab options ki qeemat yehi hai — neechay apna option chunein.'}{anySoldOutVariant?' Jo option khatam hai wo band (sold out) dikhega, order nahi hoga.':''}</p>}
    {(product as any).shortDescription&&<p style={{lineHeight:1.7,fontWeight:600}}>{(product as any).shortDescription}</p>}
    {(product as any).descriptionHtml
      ?<div className="sv-desc" style={{lineHeight:1.7,overflowWrap:'anywhere',maxWidth:'100%'}} dangerouslySetInnerHTML={{__html:sanitizeHtml((product as any).descriptionHtml)}}/>
      :<p style={{lineHeight:1.7}}>{product.description}</p>}
    {parseTags((product as any).tags).length>0&&<div className="row" style={{flexWrap:'wrap',gap:6,marginTop:10}}>{parseTags((product as any).tags).map(t=><Link key={t} href={`/s/${storeSlug}/shop?tag=${encodeURIComponent(t)}`} className="pill">{t}</Link>)}</div>}
    {(specOptions.length>0||(product as any).vendor||(product as any).productType||(product as any).weightKg>0)&&
     <table style={{marginTop:16,borderCollapse:'collapse',fontSize:14,width:'100%',maxWidth:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><tbody>
      {specOptions.map(a=><tr key={a.name}><td className="muted" style={{padding:'4px 16px 4px 0'}}>{a.name}</td><td>{a.values.map(v=>v.value).join(', ')}</td></tr>)}
      {(product as any).vendor&&<tr><td className="muted" style={{padding:'4px 16px 4px 0'}}>Brand</td><td>{(product as any).vendor}</td></tr>}
      {(product as any).productType&&<tr><td className="muted" style={{padding:'4px 16px 4px 0'}}>Type</td><td>{(product as any).productType}</td></tr>}
      {(product as any).weightKg>0&&<tr><td className="muted" style={{padding:'4px 16px 4px 0'}}>Weight</td><td>{(product as any).weightKg} kg</td></tr>}
     </tbody></table>}
    <ProductGlassPanel stock={anyBuyable?99:0} /* masked: exact vStock must not serialize to client */ price={vRange.min} compareAt={headlineCa} availabilityLabel={virtual&&!['digital','membership'].includes((product as any).kind)?'Pre-order hai — release par bheja jayega':(product as any).kind==='digital'?'Payment / store confirm ke baad download milega':(product as any).kind==='membership'?'Membership payment / store confirm ke baad shuru hogi':virtual?'Pre-order hai — release par bheja jayega':undefined} currency={currency} codEnabled={!!store.settingsObj.codEnabled&&!['digital','membership'].includes((product as any).kind)} /* dec29-next48: glass chip says parcel milne par — download/membership par parcel nahi */ bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled}/>
    <AddToCart slug={storeSlug} currency={currency} product={pub}/>
    <div className="row" style={{marginTop:14,flexWrap:'wrap'}}>
     {appsOn('wishlist')&&<WishlistButton slug={storeSlug} product={pub}/>}
     <ProductShare title={product.title} storeName={store.name}/>
     {anyBuyable&&appsOn('loyalty')&&pointsForAmount(vRange.min,loyaltyConfig(store as any))>0&&<span className="pill">Email se order karein to {vRange.max>vRange.min?'kam se kam ':''}{pointsForAmount(vRange.min,loyaltyConfig(store as any))} loyalty points mil sakte hain (payment/delivery ke baad)</span>}
    </div>
    {appsOn('backinstock')&&(!anyBuyable||anySoldOutVariant)&&<BackInStockForm slug={storeSlug} productId={product.id} variants={(product.variants||[]).map((v:any)=>({id:v.id,title:v.title,active:v.active,trackStock:v.trackStock,stock:v.stock>0?1:0,backorder:v.backorder}))}/>}
    {appsOn('quickbuy')&&<StickyBuyBar slug={storeSlug} currency={currency} accent={t.accent} product={pub}/>}
   </div>
  </div>
  {reviewsOn&&<ReviewsSection slug={storeSlug} productId={product.id} initial={initialReviews} summary={reviewSummaryAll} accent={t.accent} reviewPoints={appsOn('loyalty')?loyaltyConfig(store as any).reviewPoints:0}/>}
  {appsOn('recently')&&<RecentlyViewed slug={storeSlug} currentId={product.id} currency={currency} accent={t.accent} wishlist={appsOn('wishlist')} reviews={appsOn('reviews')}/>}
  {upsells.length>0&&<section style={{marginTop:50}}><h2>Is se behtar wala bhi dekhein</h2>
   <div className="grid grid4">{upsells.map(p=><ProductCard key={p.id} slug={storeSlug} product={publicProduct(p)} currency={currency} accent={t.accent} wishlist={appsOn('wishlist')} reviews={appsOn('reviews')}/>)}</div></section>}
  {crossSells.length>0&&<section style={{marginTop:50}}><h2>Is ke saath ye bhi chalta hai</h2>
   <div className="grid grid4">{crossSells.map(p=><ProductCard key={p.id} slug={storeSlug} product={publicProduct(p)} currency={currency} accent={t.accent} wishlist={appsOn('wishlist')} reviews={appsOn('reviews')}/>)}</div></section>}
  {related.length>0&&<section style={{marginTop:50}}><h2>Ye bhi pasand aa sakta hai</h2>
   <div className="grid grid4">{related.map(p=><ProductCard key={p.id} slug={storeSlug} product={publicProduct(p)} currency={currency} accent={t.accent} wishlist={appsOn('wishlist')} reviews={appsOn('reviews')}/>)}</div></section>}
 </div>
}
