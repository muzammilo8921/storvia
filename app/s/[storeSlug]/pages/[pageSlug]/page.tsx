import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {renderPageBody} from '@/lib/pages-editor';
import {JsonLd} from '@/components/json-ld';
import {buildMetadata,webPageJsonLd,faqJsonLdForBody,breadcrumbJsonLd,storeCanonicalUrl,metaDescription} from '@/lib/seo';
import {liveWhere} from '@/lib/content';
export const dynamic='force-dynamic';
async function load(storeSlug:string,pageSlug:string){
 const store=await getStore(storeSlug);if(!store)return null;
 const page=await prisma.page.findFirst({where:{storeId:store.id,slug:pageSlug,...liveWhere()}});
 return page?{store,page}:null;
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;pageSlug:string}>}){
 const {storeSlug,pageSlug}=await params;const found=await load(storeSlug,pageSlug);
 if(!found)return buildMetadata({title:'Page not found',noindex:true});
 const {store,page}=found;
 return buildMetadata({
  title:page.seoTitle.trim()||`${page.title} · ${store.name}`,
  description:page.seoDescription.trim()||metaDescription(page.body),
  path:storeCanonicalUrl(store as any,`/pages/${page.slug}`),
  image:page.ogImage||undefined,imageAlt:page.title,siteName:store.name,
  noindex:page.noindex,modifiedTime:page.updatedAt?.toISOString()});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;pageSlug:string}>}){
 const {storeSlug,pageSlug}=await params;const found=await load(storeSlug,pageSlug);
 if(!found)notFound();
 const {store,page}=found;
 const faq=faqJsonLdForBody(page.body);
 return <div style={{maxWidth:760,margin:'0 auto',lineHeight:1.8,overflowWrap:'anywhere'}}>
  <JsonLd data={[
   webPageJsonLd({store:store as any,title:page.title,relPath:`/pages/${page.slug}`,
    description:page.seoDescription||metaDescription(page.body),
    createdAt:page.createdAt,updatedAt:page.updatedAt}),
   breadcrumbJsonLd([{name:store.name,path:storeCanonicalUrl(store as any,'/')},
    {name:page.title,path:storeCanonicalUrl(store as any,`/pages/${page.slug}`)}]),
   ...(faq?[faq]:[])]}/>
  <h1>{page.title}</h1>
  <div className="sv-prose" dangerouslySetInnerHTML={{__html:renderPageBody(page.body)}}/>
 </div>;
}
