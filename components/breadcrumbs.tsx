import Link from 'next/link';
import {JsonLd} from './json-ld';
import {breadcrumbJsonLd} from '@/lib/seo';
import styles from './breadcrumbs.module.css';
export type Crumb={name:string;href?:string};
/** Visible breadcrumb trail + matching BreadcrumbList JSON-LD (one source,
 * so they can never disagree). Last crumb is the current page. */
export function Breadcrumbs({items,jsonLd=true}:{items:Crumb[];jsonLd?:boolean}){
 if(items.length<2)return null;
 return <><nav className={styles.crumbs} aria-label="Page ka rasta"><ol>
  {items.map((c,i)=>{const last=i===items.length-1;
   return <li key={`${c.name}-${i}`}>
    {c.href&&!last?<Link href={c.href}>{c.name}</Link>
     :<span aria-current={last?'page':undefined}>{c.name}</span>}
    {!last&&<span className={styles.sep} aria-hidden="true">›</span>}
   </li>})}
 </ol></nav>
 {jsonLd&&<JsonLd data={breadcrumbJsonLd(items.map(c=>({name:c.name,path:c.href||''})))} />}</>;
}
