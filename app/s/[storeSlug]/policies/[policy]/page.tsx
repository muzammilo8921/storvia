import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {renderPageBody} from '@/lib/pages-editor';
import {POLICY_DEFS,POLICY_ROMAN,defaultPolicyBody,defaultPolicyBodyRoman,findPolicyPage,policyByKey} from '@/lib/policies';
import {PolicyIcon} from '../policy-icon';
import {JsonLd} from '@/components/json-ld';
import {buildMetadata,breadcrumbJsonLd,storeCanonicalUrl,webPageJsonLd,metaDescription} from '@/lib/seo';
import {isLive} from '@/lib/content';
import styles from '../policies.module.css';
export const dynamic='force-dynamic';

// Canonical policy URL: /s/<store>/policies/refund-policy (aliases like
// "returns" resolve too). Shows the merchant's saved page; until they write
// one, a sensible default for their store is shown so the link always works.
// A policy the merchant explicitly unpublished stays hidden (404).
async function load(storeSlug:string,policy:string){
 const def=policyByKey(policy);if(!def)return null;
 const store=await getStore(storeSlug);if(!store)return null;
 const pages=await prisma.page.findMany({where:{storeId:store.id,
  slug:{in:POLICY_DEFS.flatMap(p=>[p.slug,...p.aliases])}}});
 const page=findPolicyPage(pages,def);
 if(page&&!isLive(page))return null;
 // Footer nav must not link to policies the merchant unpublished (they 404);
 // same visibility rule as the policies index page.
 const others=POLICY_DEFS.filter(p=>p.key!==def.key)
  .filter(p=>{const q=findPolicyPage(pages,p);return !q||isLive(q)});
 const sellerBody=page?.body?.trim()||'';
 const isDefault=!sellerBody||sellerBody===defaultPolicyBody(def,store.name).trim();
 return {store,def,others,page,isDefault,
  title:(page?.title&&page.title!==def.title)?page.title:POLICY_ROMAN[def.key].title,
  body:isDefault?defaultPolicyBodyRoman(def,store.name):sellerBody};
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;policy:string}>}){
 const {storeSlug,policy}=await params;const found=await load(storeSlug,policy);
 if(!found)return buildMetadata({title:'Policy not found',noindex:true});
 const description=found.body.replace(/[#>*`\-]|\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\s+/g,' ').trim();
 // Canonical always points at the canonical slug, so alias URLs
 // (/policies/returns, /policies/privacy, …) don't index as duplicates.
 return buildMetadata({title:found.page?.seoTitle?.trim()||`${found.title} · ${found.store.name}`,
  description:found.page?.seoDescription?.trim()||description,
  siteName:found.store.name,noindex:!!found.page?.noindex,
  image:found.page?.ogImage||undefined,
  path:storeCanonicalUrl(found.store as any,`/policies/${found.def.slug}`)});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;policy:string}>}){
 const {storeSlug,policy}=await params;const found=await load(storeSlug,policy);
 if(!found)notFound();
 const enc=encodeURIComponent(storeSlug);const storeName=typeof found.store.name==='string'?found.store.name.slice(0,80):'Store';const title=typeof found.title==='string'?found.title.slice(0,160):'Policy'; // dec30-next86 slug raw/be-had naam/title
 return <div className={styles.wrap}>
  <JsonLd data={[breadcrumbJsonLd([
   {name:found.store.name,path:storeCanonicalUrl(found.store as any,'/')},
   {name:'Policies',path:storeCanonicalUrl(found.store as any,'/policies')},
   {name:found.def.title,path:storeCanonicalUrl(found.store as any,`/policies/${found.def.slug}`)}]),
   webPageJsonLd({store:found.store as any,title:found.title,
    relPath:`/policies/${found.def.slug}`,description:metaDescription(found.body),
    updatedAt:found.page?.updatedAt})]}/>
  <nav aria-label="Safhay ka rasta" className={styles.crumb}>
   <Link href={`/s/${enc}`}>{storeName}</Link>
   <span className={styles.crumbSep} aria-hidden="true">/</span>
   <Link href={`/s/${enc}/policies`}>Store ki policies</Link>
   <span className={styles.crumbSep} aria-hidden="true">/</span>
   <span aria-current="page">{title}</span>
  </nav>
  <div className={styles.head}>
   <span className={styles.icon}><PolicyIcon policyKey={found.def.key}/></span>
   <h1>{title}</h1>
  </div>
  {found.isDefault&&<p className={styles.defaultNote} role="note">Ye aam rehnumai hai — <b>{storeName}</b> ne apni policy abhi khud nahi likhi. Order se pehle wapsi, delivery aur refund ki sharaait store se confirm kar lein.</p>}
  <div className="sv-prose" dangerouslySetInnerHTML={{__html:renderPageBody(found.body)}}/>
  <hr className={styles.rule}/>
  <nav aria-label="Store ki sab policies" className={styles.nav}>
   <Link className={styles.pill} href={`/s/${enc}/policies`}>Sab policies</Link>
   <span className={`${styles.pill} ${styles.pillCurrent}`} aria-current="page">{title}</span>
   {found.others.map(p=>
    <Link key={p.key} className={styles.pill} href={`/s/${enc}/policies/${p.slug}`}>{POLICY_ROMAN[p.key].title}</Link>)}
  </nav>
 </div>;
}
