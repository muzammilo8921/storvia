import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {POLICY_DEFS,POLICY_ROMAN,findPolicyPage} from '@/lib/policies';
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
 const enc=encodeURIComponent(storeSlug);const storeName=typeof store.name==='string'?store.name.slice(0,80):'Store'; // dec30-next86 slug raw/be-had naam
 const visible=POLICY_DEFS.filter(def=>{const p=findPolicyPage(pages,def);return !p||isLive(p)});
 return <div className={styles.wrap}>
  <h1>Store ki policies</h1>
  <p className={`muted ${styles.lede}`}>{storeName} se order ki sab baatein — wapsi, delivery, privacy aur rabta.</p>
  {visible.length?<div className={styles.grid}>
   {visible.map(def=><Link key={def.key} href={`/s/${enc}/policies/${def.slug}`} className={styles.card}>
    <span className={styles.icon}><PolicyIcon policyKey={def.key}/></span>
    <span className={styles.cardText}>
     <strong className={styles.cardTitle}>{POLICY_ROMAN[def.key].title}</strong>
     <span className={styles.cardBlurb}>{POLICY_ROMAN[def.key].blurb}</span>
    </span>
    <span className={styles.chev}><PolicyChevron/></span>
   </Link>)}
  </div>:<div className={styles.empty}><p style={{margin:'0 0 14px'}}>Is store ne abhi koi policy nahi lagayi. Order ke baray mein sawal ho to pehle store se confirm kar lein — wapsi aur delivery ki sharaait order se pehle poochna sab se behtar hai.</p>
   <p style={{display:'flex',gap:10,flexWrap:'wrap',justifyContent:'center',margin:0}}>
    <Link className="btn" href={`/s/${enc}/shop`} style={{minHeight:52,alignItems:'center'}}>Dukan dekhein</Link>
    <Link className="btn secondary" href={`/s/${enc}/track`} style={{minHeight:52,alignItems:'center'}}>Order track karein</Link>
   </p></div>}
 </div>;
}
