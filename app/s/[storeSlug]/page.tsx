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
 * SSR-first: there is deliberately no loading.tsx in this segment, at the
 * app root, or on the SEO storefront sub-routes (shop/product/collections/
 * blog/search) — a root/segment boundary streams "Loading…" ahead of the
 * real HTML and fetchers/crawlers snapshot that as loading-only, and an
 * invalid slug looked stuck on it instead of answering 404. First HTML
 * already carries the store name, products and prices. Skeletons remain
 * only where they belong: dashboard, owner, cart/checkout/wishlist.
 * All queries run in one parallel batch to keep that response fast.
 */
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const store=await getStore(storeSlug,{preview:true});if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||store.settingsObj.currency||'Rs';
 const sections=normalizeSections(store.sectionsArr);
 const boundSlugs=[...new Set(sections
  .filter(s=>s.enabled&&s.type==='featured-collection'&&s.collectionSlug)
  .map(s=>s.collectionSlug as string))];
 const [products,collections,boundProducts]=await Promise.all([
  prisma.product.findMany({where:{storeId:store.id,...listedProductWhere()},
   orderBy:{createdAt:'desc'},take:48,include:{collection:{select:{slug:true}}}}),
  prisma.collection.findMany({where:{storeId:store.id},orderBy:{createdAt:'asc'},
   include:{_count:{select:{products:{where:listedProductWhere()}}}}}),
  boundSlugs.length?prisma.product.findMany({
   where:{storeId:store.id,...listedProductWhere(),collection:{slug:{in:boundSlugs}}},
   orderBy:{createdAt:'desc'},include:{collection:{select:{slug:true,title:true}}}}):Promise.resolve([]),
 ]);
 const productList=products.map(p=>publicProduct(p));
 const collectionList=collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
  description:c.description,image:c.image,count:c._count.products}));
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
   <div className="row between"><h2>Products</h2>
    <Link className="btn secondary" href={`/s/${storeSlug}/shop`}>View all</Link></div>
   <div className="grid grid4">{productList.slice(0,8).map(p=>
    <ProductCard key={p.id} slug={storeSlug} product={p} currency={currency}
     accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={hasApp(store as any,'reviews')}/>)}
   </div></section>}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug}
   currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={hasApp(store as any,'reviews')}/>}
 </div>;
}
