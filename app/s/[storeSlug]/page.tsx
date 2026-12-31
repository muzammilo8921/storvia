import Link from 'next/link';
import {notFound} from 'next/navigation';
import './storefront-home.css';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {hasApp} from '@/lib/apps';import {RecentlyViewed} from '@/components/recently-viewed';
import {SectionRenderer} from '@/components/section-renderer';
import {ProductCard} from '@/components/product-card';
import {normalizeSections} from '@/lib/sections';
import {listedProductWhere} from '@/lib/products';
import {publicProduct} from '@/lib/public-product';
import {attachBundleAvailability} from '@/lib/product-types-server';
import {sanitizeColorsFonts} from '@/lib/theme-editor';
export const dynamic='force-dynamic';
/**
 * Home page = the seller's sections, in stored order, through the shared
 * SectionRenderer (same component as the editor preview). No fixed
 * FullThemeHome, no invented testimonials/fallback products: hiding,
 * reordering, deleting or editing any section — hero, featured,
 * collections, products, newsletter, banner, slideshow included — now
 * changes exactly this page. With a draft-preview cookie the draft's
 * sections render here instead (see lib/store.ts).
 *
 * SSR-first: there is deliberately no loading.tsx in this segment, in the
 * parent app/s segment (removed next24 — it streamed a "Store khul rahi
 * hai" shell ahead of the store HTML, so fetchers/crawlers snapshotted
 * loading-only and an invalid slug never answered 404 in first HTML),
 * at the app root, or on the SEO storefront sub-routes (shop/product/collections/
 * blog/search) — a root/segment boundary streams "Loading…" ahead of the
 * real HTML and fetchers/crawlers snapshot that as loading-only, and an
 * invalid slug looked stuck on it instead of answering 404. First HTML
 * already carries the store name, products and prices. Skeletons remain
 * only where they belong: dashboard, owner, cart/checkout/wishlist.
 * All queries run in one parallel batch to keep that response fast.
 */
/** Narrow selects (never full-row): a lagging prod DB missing a newer
 *  Product/Collection column must not 500 the store home. If a query
 *  still fails (schema drift the heal could not fix, transient DB
 *  error), degrade to a minimal-column query, then to empty — the
 *  store renders, sections hide, shoppers never see a 500. */
const PRODUCT_SELECT={id:true,slug:true,title:true,price:true,compareAt:true,
 image:true,stock:true,featured:true,media:true,kind:true,description:true,
 shortDescription:true,tags:true,vendor:true,productType:true,status:true,
 visibility:true,publishAt:true,memberOnly:true,reviewsEnabled:true,
 preorderReleaseAt:true,preorderDepositPercent:true,weightKg:true,requiresShipping:true,options:true, // dec29-next50: product par trackStock/backorder column nahi (variant par hai) — select mein daalna home ko fallback par gira deta tha
 createdAt:true,collection:{select:{slug:true,title:true}},
 // dec28-next25: home/featured cards need variants or variant-only items
 // show base price + false "Sold out" (same trap fixed on search/related).
 variants:{orderBy:{position:'asc'},take:200, // dec29-next50: dead-variant truth (inactive bhi parhein, card active filter karta hai)
  select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,
   optionValues:true,weightKg:true,trackStock:true,backorder:true,
   requiresShipping:true,active:true,isDefault:true,position:true}}} as const;
const PRODUCT_SELECT_MIN={id:true,slug:true,title:true,price:true,
 compareAt:true,image:true,stock:true,featured:true,createdAt:true,
 collection:{select:{slug:true,title:true}}} as const;
async function homeProducts(storeId:string,extraWhere:any,take?:number){
 try{
  return await prisma.product.findMany({
   where:{storeId,...listedProductWhere(),...extraWhere},
   orderBy:{createdAt:'desc'},...(take?{take}:{}),select:PRODUCT_SELECT});
 }catch(e:any){
  console.error('[storefront] products query failed, minimal fallback:',e?.message||e);
  try{
   return await prisma.product.findMany({
    where:{storeId,status:'active',...extraWhere},
    orderBy:{createdAt:'desc'},...(take?{take}:{}),select:PRODUCT_SELECT_MIN});
  }catch(e2:any){
   console.error('[storefront] products fallback failed:',e2?.message||e2);
   return [] as any[];
  }
 }
}
async function homeCollections(storeId:string){
 try{
  return await prisma.collection.findMany({where:{storeId},orderBy:{createdAt:'asc'},
   select:{id:true,title:true,slug:true,description:true,image:true,
    _count:{select:{products:{where:listedProductWhere()}}}}});
 }catch(e:any){
  console.error('[storefront] collections query failed, minimal fallback:',e?.message||e);
  try{
   const rows=await prisma.collection.findMany({where:{storeId},
    select:{id:true,title:true,slug:true,description:true,image:true}});
   return rows.map((c:any)=>({...c,_count:{products:0}}));
  }catch(e2:any){
   console.error('[storefront] collections fallback failed:',e2?.message||e2);
   return [] as any[];
  }
 }
}
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const store=await getStore(storeSlug,{preview:true});if(!store)notFound();
 const t=sanitizeColorsFonts(store.themeObj);
 const currency=(typeof t.currency==='string'&&t.currency)
  ||(typeof store.settingsObj.currency==='string'&&store.settingsObj.currency)||'Rs';
 const sections=normalizeSections(store.sectionsArr);
 const boundSlugs=[...new Set(sections
  .filter(s=>s.enabled&&s.type==='featured-collection'&&s.collectionSlug)
  .map(s=>s.collectionSlug as string))];
 const [products,collections,boundProducts]=await Promise.all([
  homeProducts(store.id,{},48),
  homeCollections(store.id),
  boundSlugs.length?homeProducts(store.id,{collection:{slug:{in:boundSlugs}}})
   :Promise.resolve([] as any[]),
 ]);
 await attachBundleAvailability(store.id,[...products,...boundProducts] as any[]);
 /* Approved-review stars on home cards: reviews={hasApp(...)} was
    passed below but the home query fed no rating data, so stars
    shoppers see on shop/product pages never showed on the home
    sections (next126). Same DB aggregate as lib/search.ts;
    degrades to no stars, never an error page. */
 const ratingIds=[...new Set([...products,...boundProducts].map((p:any)=>p.id))];
 const ratingRows=ratingIds.length?await prisma.review.groupBy({by:['productId'],
   where:{storeId:store.id,productId:{in:ratingIds},status:'approved'},
   _count:{_all:true},_avg:{rating:true}}).catch(()=>[] as any[]):[];
 const ratingBy=new Map(ratingRows.map((r:any)=>[r.productId,
   {count:r._count._all,avg:r._avg.rating||0}]));
 for(const p of [...products,...boundProducts] as any[]){const agg=ratingBy.get(p.id);
   p.ratingAverage=agg?agg.avg:0;p.reviewCount=agg?agg.count:0;}
 const productList=products.map(p=>publicProduct(p));
 const collectionList=collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
  description:c.description,image:c.image,count:c._count?.products??0}));
 // Guarantee real products + prices in the server HTML even when the
 // seller hid/disabled every product section (or bound a featured
 // collection that is currently empty): fall back to a plain grid of
 // their own listed products — never invented/demo items.
 const sectionsShowProducts=productList.length>0&&sections.some(s=>s.enabled&&(
  s.type==='featured'||s.type==='products'||s.type==='featured-product'
  ||(s.type==='featured-collection'
   &&(!s.collectionSlug||boundProducts.some((p:any)=>p.collection?.slug===s.collectionSlug)))));
 return <div className="sv-store-home">
  <h1 className="sr-only">{store.name}</h1>
  {sections.filter(s=>s.enabled).map(s=>
   <SectionRenderer key={s.id} section={s} storeSlug={storeSlug}
    storeName={store.name} theme={t} currency={currency}
    products={productList} collections={collectionList}
    boundProducts={boundProducts.filter((p:any)=>p.collection?.slug===s.collectionSlug).map((p:any)=>publicProduct(p))}
    wishlist={hasApp(store as any,'wishlist')} reviews={hasApp(store as any,'reviews')}/>)}
  {!sectionsShowProducts&&productList.length>0&&<section style={{marginBottom:44}}>
   <div className="row between" style={{flexWrap:'wrap',gap:10}}><h2>Cheezein</h2>
    <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${storeSlug}/shop`}>Sab dekhein</Link></div>
   <div className="grid grid4">{productList.slice(0,8).map(p=>
    <ProductCard key={p.id} slug={storeSlug} product={p} currency={currency}
     accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={hasApp(store as any,'reviews')}/>)}
   </div></section>}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug}
   currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={hasApp(store as any,'reviews')}/>}
 </div>;
}
