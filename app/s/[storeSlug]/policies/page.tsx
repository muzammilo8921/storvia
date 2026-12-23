import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {POLICY_DEFS,findPolicyPage} from '@/lib/policies';
import {PolicyIcon,PolicyChevron} from './policy-icon';
import {buildMetadata,storeCanonicalUrl} from '@/lib/seo';
import {isLive} from '@/lib/content';
import styles from './policies.module.css';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Policies',noindex:true});
 return buildMetadata({title:`Policies · ${store.name}`,siteName:store.name,
  description:`Returns, delivery, privacy, terms and contact information for ${store.name}.`,
  path:storeCanonicalUrl(store as any,'/policies')});
}
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 const pages=await prisma.page.findMany({where:{storeId:store.id}});
 const visible=POLICY_DEFS.filter(def=>{const p=findPolicyPage(pages,def);return !p||isLive(p)});
 return <div className={styles.wrap}>
  <h1>Store policies</h1>
  <p className={`muted ${styles.lede}`}>Everything about ordering from {store.name} — returns, delivery, privacy and how to reach us.</p>
  {visible.length?<div className={styles.grid}>
   {visible.map(def=><Link key={def.key} href={`/s/${storeSlug}/policies/${def.slug}`} className={styles.card}>
    <span className={styles.icon}><PolicyIcon policyKey={def.key}/></span>
    <span className={styles.cardText}>
     <strong className={styles.cardTitle}>{def.title}</strong>
     <span className={styles.cardBlurb}>{def.blurb}</span>
    </span>
    <span className={styles.chev}><PolicyChevron/></span>
   </Link>)}
  </div>:<p className={styles.empty}>This store hasn&apos;t published any policies yet. Please contact the store if you have a question about your order.</p>}
 </div>;
}
