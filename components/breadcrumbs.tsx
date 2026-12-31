import Link from 'next/link';
import {JsonLd} from './json-ld';
import {breadcrumbJsonLd} from '@/lib/seo';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard'; // dec30-next83: backslash-evil aur user-pass href tappable thay
import styles from './breadcrumbs.module.css';
export type Crumb={name:string;href?:string};
/** Visible breadcrumb trail + matching BreadcrumbList JSON-LD (one source,
 * so they can never disagree). Last crumb is the current page. */
export function Breadcrumbs({items,jsonLd=true}:{items:Crumb[];jsonLd?:boolean}){
 // dec29-next71: a null/empty-name crumb crashed the page and a
 // javascript: href rendered as a tappable link.
 const clean=(Array.isArray(items)?items:[])
  .filter(c=>c&&typeof c.name==='string'&&c.name.trim())
  .map(c=>({name:c.name.trim().slice(0,120),
   href:typeof c.href==='string'&&(isSafeInternalPath(c.href.trim())||isPublicHttpUrl(c.href.trim(),{httpsOnly:true}))
    ?c.href.trim():undefined}));
 if(clean.length<2)return null;
 return <><nav className={styles.crumbs} aria-label="Page ka rasta"><ol>
  {clean.map((c,i)=>{const last=i===clean.length-1;
   return <li key={`${c.name}-${i}`}>
    {c.href&&!last?<Link href={c.href}>{c.name}</Link>
     :<span aria-current={last?'page':undefined}>{c.name}</span>}
    {!last&&<span className={styles.sep} aria-hidden="true">›</span>}
   </li>})}
 </ol></nav>
 {jsonLd===true&&<JsonLd data={breadcrumbJsonLd(clean.map(c=>({name:c.name,path:c.href||''})))} />}</>;
}
