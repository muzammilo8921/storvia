import Link from 'next/link';
import styles from './catalog-view.module.css';
import {isSafeInternalPath} from '@/lib/url-guard'; // dec30-next85 /\evil aur user:pass@evil toggle link thay
export {default as catalogViewStyles} from './catalog-view.module.css';
/** Grid/list toggle (B10): plain links carrying ?view= so first tap works
 * before/without JS and the chosen view survives share + back button.
 * `hrefFor(view)` is the page's own URL builder with every filter kept. */
export function ViewToggle({view:rawView,hrefFor,accent:rawAccent}:{view:'grid'|'list';
 hrefFor:(v:'grid'|'list')=>string;accent?:string}){
 const view=rawView==='list'?'list':'grid'; // dec30-next80 garbage view/href
 const accent=typeof rawAccent==='string'&&(/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(rawAccent.trim())||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(rawAccent.trim()))?rawAccent.trim():undefined; // dec30-next85 accent url(evil) pixel tha
 const safeHref=(v:'grid'|'list')=>{try{const h=hrefFor(v);return typeof h==='string'&&isSafeInternalPath(h.trim())?h.trim():'#'}catch{return '#'}}; // toggle sirf store ke andar ka link hai
 const btn=(v:'grid'|'list',label:string,icon:React.ReactNode)=>
  <Link key={v} href={safeHref(v)} scroll={false}
   className={`${styles.btn} ${view===v?styles.btnOn:''}`}
   style={view===v&&accent?{background:accent}:undefined}
   aria-current={view===v?'true':undefined} aria-label={`${label} view`}>{icon}{label}</Link>;
 return <nav className={styles.toggle} aria-label="Product layout">
  {btn('grid','Grid',<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>)}
  {btn('list','List',<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor" stroke="none"/></svg>)}
 </nav>;
}
export const parseView=(v:unknown):'grid'|'list'=>v==='list'?'list':'grid';
