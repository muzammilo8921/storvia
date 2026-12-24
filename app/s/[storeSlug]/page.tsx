import {notFound} from 'next/navigation';
import './storefront-home.css';
import './full-themes.css';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {hasApp} from '@/lib/apps';import {RecentlyViewed} from '@/components/recently-viewed';
import {SectionRenderer} from '@/components/section-renderer';
import {normalizeSections} from '@/lib/sections';
import {listedProductWhere} from '@/lib/products';
export const dynamic='force-dynamic';
/**
 * Home page = the seller's sections, in stored order, through the shared
 * SectionRenderer (same component as the editor preview). No fixed
 * FullThemeHome, no invented testimonials/fallback products: hiding,
 * reordering, deleting or editing any section — hero, featured,
 * collections, products, newsletter, banner, slideshow included — now
 * changes exactly this page. With a draft-preview cookie the draft's
 * sections render here instead (see lib/store.ts).
 */
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const store=await getStore(storeSlug,{preview:true});if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||store.settingsObj.currency||'Rs';
 const sections=normalizeSections(store.sectionsArr);
 const [products,collections]=await Promise.all([
  prisma.product.findMany({where:{storeId:store.id,...listedProductWhere()},
   orderBy:{createdAt:'desc'},take:48,include:{collection:{select:{slug:true}}}}),
  prisma.collection.findMany({where:{storeId:store.id},orderBy:{createdAt:'asc'},
   include:{_count:{select:{products:{where:listedProductWhere()}}}}}),
 ]);
 const boundSlugs=[...new Set(sections
  .filter(s=>s.type==='featured-collection'&&s.collectionSlug)
  .map(s=>s.collectionSlug as string))];
 const boundProducts=boundSlugs.length?await prisma.product.findMany({
  where:{storeId:store.id,...listedProductWhere(),collection:{slug:{in:boundSlugs}}},
  orderBy:{createdAt:'desc'},include:{collection:true}}):[];
 const productList=products.map(p=>({...p,collectionSlug:p.collection?.slug||''}));
 const collectionList=collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
  description:c.description,image:c.image,count:c._count.products}));
 return <div className="sv-store-home">
  {sections.filter(s=>s.enabled).map(s=>
   <SectionRenderer key={s.id} section={s} storeSlug={storeSlug}
    storeName={store.name} theme={t} currency={currency}
    products={productList} collections={collectionList}
    boundProducts={boundProducts.filter((p:any)=>p.collection?.slug===s.collectionSlug)}
    wishlist={hasApp(store as any,'wishlist')}/>)}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug}
   currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')}/>}
 </div>;
}
