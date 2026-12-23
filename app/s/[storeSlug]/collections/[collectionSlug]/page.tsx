import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {CatalogPage} from '@/components/catalog-page';
import {buildMetadata,storeCanonicalUrl} from '@/lib/seo';
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:
 {params:Promise<{storeSlug:string;collectionSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug,collectionSlug}=await params;const sp=await searchParams;
 const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Store not found',noindex:true});
 const col=await prisma.collection.findFirst(
  {where:{storeId:store.id,slug:collectionSlug}}).catch(()=>null);
 if(!col)return buildMetadata({title:`Collection not found — ${store.name}`,noindex:true});
 const filtered=!!(sp.q||sp.sale||sp.stock||sp.tag||sp.vendor||sp.type||sp.rating
  ||sp.min||sp.max||sp.page||(sp.sort&&sp.sort!=='new'));
 return buildMetadata({
  title:col.seoTitle.trim()||`${col.title} — ${store.name}`,
  description:col.seoDescription.trim()||col.description||`Shop ${col.title} at ${store.name}.`,
  path:storeCanonicalUrl(store as any,`/collections/${encodeURIComponent(col.slug)}`),
  image:col.ogImage||col.image||store.themeObj.heroImage,imageAlt:col.title,
  siteName:store.name,noindex:col.noindex||filtered});
}
/** Canonical collection URL (Shopify /collections/[handle] parity).
 * Unknown slug 404s in CatalogPage; filters/sort/pagination shared with /shop. */
export default async function Page({params,searchParams}:
 {params:Promise<{storeSlug:string;collectionSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug,collectionSlug}=await params;const sp=await searchParams;
 const store=await getStore(storeSlug);if(!store)notFound();
 return <CatalogPage storeSlug={storeSlug} sp={sp} fixedCollectionSlug={collectionSlug}/>;
}
