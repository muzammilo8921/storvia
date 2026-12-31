import '../../storefront-polish.css';
import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {renderPageBody} from '@/lib/pages-editor';
import {JsonLd} from '@/components/json-ld';
import {buildMetadata,webPageJsonLd,faqJsonLdForBody,breadcrumbJsonLd,storeCanonicalUrl,metaDescription} from '@/lib/seo';
import {liveWhere} from '@/lib/content';
import Link from 'next/link';
import {Breadcrumbs} from '@/components/breadcrumbs';
import {ShopperHelp} from '../../shopper-help';
import {hasApp} from '@/lib/apps';import {whatsappConfig} from '@/lib/whatsapp';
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
 const enc=encodeURIComponent(storeSlug); // dec30-next75b: raw slug href tootta tha
 return <div style={{maxWidth:760,margin:'0 auto',lineHeight:1.8,overflowWrap:'anywhere'}}>
  <JsonLd data={[
   webPageJsonLd({store:store as any,title:page.title,relPath:`/pages/${page.slug}`,
    description:page.seoDescription||metaDescription(page.body),
    createdAt:page.createdAt,updatedAt:page.updatedAt}),
   breadcrumbJsonLd([{name:store.name,path:storeCanonicalUrl(store as any,'/')},
    {name:page.title,path:storeCanonicalUrl(store as any,`/pages/${page.slug}`)}]),
   ...(faq?[faq]:[])]}/>
  <Breadcrumbs items={[{name:store.name,href:`/s/${enc}`},{name:page.title,href:`/s/${enc}/pages/${encodeURIComponent(page.slug)}`}]}/>
  <h1 style={{overflowWrap:'anywhere'}}>{page.title}</h1>
  <div className="sv-prose" dangerouslySetInnerHTML={{__html:renderPageBody(page.body)}}/>
  {/* A custom page (About / size guide / …) must not dead-end a phone
   * shopper: clear 52px ways back to shopping and to order help. */}
  <nav aria-label="Aagay kahan jayein" style={{display:'flex',flexWrap:'wrap',gap:10,marginTop:28}}>
   <Link href={`/s/${enc}/shop`} className="btn" style={{minHeight:52,display:'inline-flex',alignItems:'center',flex:'1 1 180px',justifyContent:'center'}}>Products dekhein</Link>
   <Link href={`/s/${enc}`} className="btn secondary" style={{minHeight:52,display:'inline-flex',alignItems:'center',flex:'1 1 180px',justifyContent:'center'}}>Store par wapas</Link>
  </nav>
  <ShopperHelp slug={storeSlug} context="order" whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig((store as any).settingsObj).number:''}/>
 </div>;
}
