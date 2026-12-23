import Link from 'next/link';
import styles from './pagination.module.css';
/** Numbered catalog pagination: plain links (first tap, shareable, back
 * button) preserving every filter via the page's own hrefFor(page). */
export function Pagination({page,totalPages,hrefFor,accent,from,to,total}:
 {page:number;totalPages:number;hrefFor:(p:number)=>string;accent?:string;
  from?:number;to?:number;total?:number}){
 if(totalPages<2)return null;
 const nums:number[]=[];
 for(let p=1;p<=totalPages;p++)
  if(p===1||p===totalPages||Math.abs(p-page)<=2)nums.push(p);
 const btn=(p:number,label:React.ReactNode,opts:{current?:boolean;disabled?:boolean;aria?:string}={})=>
  opts.disabled
   ?<span key={opts.aria||String(p)} className={`${styles.btn} ${styles.off}`} aria-disabled="true">{label}</span>
   :<Link key={opts.aria||String(p)} href={hrefFor(p)} scroll={false}
     className={`${styles.btn} ${opts.current?styles.on:''}`}
     style={opts.current&&accent?{background:accent}:undefined}
     aria-current={opts.current?'page':undefined} aria-label={opts.aria}>{label}</Link>;
 return <nav className={styles.wrap} aria-label="Pagination">
  {total!==undefined&&<p className={styles.showing} aria-live="polite">
   Showing <b>{from}–{to}</b> of <b>{total}</b></p>}
  <div className={styles.row}>
   {btn(page-1,'‹ Prev',{disabled:page<=1,aria:'Previous page'})}
   {nums.map((p,i)=><span key={p} className={styles.slot}>
     {i>0&&nums[i-1]<p-1&&<span className={styles.gap} aria-hidden="true">…</span>}
     {btn(p,p,{current:p===page,aria:p===page?`Page ${p}, current`:`Page ${p}`})}
    </span>)}
   {btn(page+1,'Next ›',{disabled:page>=totalPages,aria:'Next page'})}
  </div>
 </nav>;
}
