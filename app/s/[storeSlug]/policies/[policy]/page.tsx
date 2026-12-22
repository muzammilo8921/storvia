import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {renderPageBody} from '@/lib/pages-editor';
import {POLICY_DEFS,defaultPolicyBody,findPolicyPage,policyByKey} from '@/lib/policies';
import {PolicyIcon} from '../policy-icon';
import {JsonLd} from '@/components/json-ld';
import {buildMetadata,breadcrumbJsonLd} from '@/lib/seo';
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
 if(page&&!page.published)return null;
 // Footer nav must not link to policies the merchant unpublished (they 404);
 // same visibility rule as the policies index page.
 const others=POLICY_DEFS.filter(p=>p.key!==def.key)
  .filter(p=>{const q=findPolicyPage(pages,p);return !q||q.published});
 return {store,def,others,title:page?.title||def.title,body:page?.body?.trim()?page.body:defaultPolicyBody(def,store.name)};
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;policy:string}>}){
 const {storeSlug,policy}=await params;const found=await load(storeSlug,policy);
 if(!found)return buildMetadata({title:'Policy not found',noindex:true});
 const description=found.body.replace(/[#>*`\-]|\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\s+/g,' ').trim();
 // Canonical always points at the canonical slug, so alias URLs
 // (/policies/returns, /policies/privacy, …) don't index as duplicates.
 return buildMetadata({title:`${found.title} · ${found.store.name}`,description,
  siteName:found.store.name,path:`/s/${storeSlug}/policies/${found.def.slug}`});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;policy:string}>}){
 const {storeSlug,policy}=await params;const found=await load(storeSlug,policy);
 if(!found)notFound();
 return <div className={styles.wrap}>
  <JsonLd data={breadcrumbJsonLd([
   {name:found.store.name,path:`/s/${storeSlug}`},
   {name:'Policies',path:`/s/${storeSlug}/policies`},
   {name:found.def.title,path:`/s/${storeSlug}/policies/${found.def.slug}`}])}/>
  <nav aria-label="Breadcrumb" className={styles.crumb}>
   <Link href={`/s/${storeSlug}`}>{found.store.name}</Link>
   <span className={styles.crumbSep} aria-hidden="true">/</span>
   <Link href={`/s/${storeSlug}/policies`}>Policies</Link>
   <span className={styles.crumbSep} aria-hidden="true">/</span>
   <span aria-current="page">{found.def.title}</span>
  </nav>
  <div className={styles.head}>
   <span className={styles.icon}><PolicyIcon policyKey={found.def.key}/></span>
   <h1>{found.title}</h1>
  </div>
  <div className="sv-prose" dangerouslySetInnerHTML={{__html:renderPageBody(found.body)}}/>
  <hr className={styles.rule}/>
  <nav aria-label="Store policies" className={styles.nav}>
   <Link className={styles.pill} href={`/s/${storeSlug}/policies`}>All policies</Link>
   <span className={`${styles.pill} ${styles.pillCurrent}`} aria-current="page">{found.def.title}</span>
   {found.others.map(p=>
    <Link key={p.key} className={styles.pill} href={`/s/${storeSlug}/policies/${p.slug}`}>{p.title}</Link>)}
  </nav>
 </div>;
}
