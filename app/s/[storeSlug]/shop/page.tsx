import '../storefront-polish.css';
import {notFound,permanentRedirect} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {CatalogPage} from '@/components/catalog-page';
import {buildMetadata,storeCanonicalUrl} from '@/lib/seo';
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Store not found',noindex:true});
 const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
 const q=firstParam(sp.q).slice(0,80);
 const filtered=!!(q||sp.collection||sp.sale||sp.stock||sp.tag||sp.vendor||sp.type||sp.rating||sp.min||sp.max||sp.page||(sp.sort&&sp.sort!=='new'));
 return buildMetadata({title:q?`Search “${q}” — ${store.name}`:`Shop — ${store.name}`,
  description:store.description||`Browse all products at ${store.name}.`,
  path:storeCanonicalUrl(store as any,'/shop'),image:store.themeObj.heroImage,
  siteName:store.name,noindex:filtered});
}
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;
 const store=await getStore(storeSlug);if(!store)notFound();
 // Legacy collection URL → canonical /collections/[slug], filters preserved.
 const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
 const colSlug=firstParam(sp.collection).slice(0,120);
 if(colSlug){
  const col=await prisma.collection.findFirst({where:{storeId:store.id,slug:colSlug},
   select:{slug:true}}).catch(()=>null);
  if(col){
   const n=new URLSearchParams();
   for(const [k,v] of Object.entries(sp))if(k!=='collection'&&v!==undefined)
    n.set(k,Array.isArray(v)?String(v[0]):String(v));
   const qs=n.toString();
   permanentRedirect(`/s/${storeSlug}/collections/${encodeURIComponent(col.slug)}${qs?'?'+qs:''}`);
  }
 }
 return <CatalogPage storeSlug={storeSlug} sp={sp}/>;
}
