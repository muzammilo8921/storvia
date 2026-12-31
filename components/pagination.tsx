import Link from 'next/link';
import styles from './pagination.module.css';
/** Numbered catalog pagination: plain links (first tap, shareable, back
 * button) preserving every filter via the page's own hrefFor(page). */
export function Pagination({page,totalPages,hrefFor,accent,from,to,total}:
 {page:number;totalPages:number;hrefFor:(p:number)=>string;accent?:string;
  from?:number;to?:number;total?:number}){
 // dec29-next71: a stale ?page=99 (products removed since the link was
 // shared) rendered "961-970 / kul 25" and a Pichla link to page 98,
 // looping forever. Clamp to the real last page; hide a showing-range
 // that cannot be true.
 const tp=Math.floor(Number(totalPages));
 if(!Number.isFinite(tp)||tp<2)return null;
 const pg=Math.min(tp,Math.max(1,Math.floor(Number(page))||1));
 const showRange=total!==undefined&&Number.isFinite(Number(total))
  &&Number.isFinite(Number(from))&&Number.isFinite(Number(to))
  &&Number(from)>=1&&Number(from)<=Number(to)&&Number(to)<=Number(total);
 const nums:number[]=[];
 for(let p=1;p<=tp;p++)
  if(p===1||p===tp||Math.abs(p-pg)<=2)nums.push(p);
 // dec30-next80: hrefFor javascript:/data: link ban jata tha.
 const safeHref=(p:number)=>{try{const h=hrefFor(p);return typeof h==='string'&&(/^(\/(?!\/))/.test(h.trim())||/^https:\/\//i.test(h.trim()))?h.trim():'#'}catch{return '#'}};
 const btn=(p:number,label:React.ReactNode,opts:{current?:boolean;disabled?:boolean;aria?:string}={})=>
  opts.disabled
   ?<span key={opts.aria||String(p)} className={`${styles.btn} ${styles.off}`} aria-disabled="true">{label}</span>
   :<Link key={opts.aria||String(p)} href={safeHref(p)} scroll={false}
     className={`${styles.btn} ${opts.current?styles.on:''}`}
     style={opts.current&&accent?{background:accent}:undefined}
     aria-current={opts.current?'page':undefined} aria-label={opts.aria}>{label}</Link>;
 return <nav className={styles.wrap} aria-label="Safhay (pages)">
  {showRange&&<p className={styles.showing} aria-live="polite">
   <b>{from}–{to}</b> / kul <b>{total}</b> cheezein dikh rahi hain</p>}
  <div className={styles.row}>
   {btn(pg-1,'‹ Pichla',{disabled:pg<=1,aria:'Pichla page'})}
   {nums.map((p,i)=><span key={p} className={styles.slot}>
     {i>0&&nums[i-1]<p-1&&<span className={styles.gap} aria-hidden="true">…</span>}
     {btn(p,p,{current:p===pg,aria:p===pg?`Page ${p}, yehi page khula hai`:`Page ${p} par jayein`})}
    </span>)}
   {btn(pg+1,'Agla ›',{disabled:pg>=tp,aria:'Agla page'})}
  </div>
 </nav>;
}
