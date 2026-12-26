'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import styles from './panel-pagination.module.css';
import {PER_PAGE_OPTIONS,parsePerPage} from './panel-pagination-util';

/**
 * The ONE panel pagination row: "Showing 1–20 of 128" (filtered total),
 * per-page select, Prev / Next — always all rendered (disabled at the
 * ends, never hidden) so the row never shifts. One row at 360px.
 * Server lists pass hrefTemplate with {page}/{per} placeholders
 * (filters preserved by the page; changing per-page resets to page 1).
 * Client lists pass onSelect(page, perPage).
 * Callers must order by a stable key (createdAt + id tiebreak) so
 * pages never duplicate or skip rows.
 */
export function PanelPagination({page,perPage,total:rawTotal,hrefTemplate,onSelect,label='Pagination',hidePerPage=false}:{
 page:number;perPage:number;total:number;
 hrefTemplate?:string;onSelect?:(page:number,perPage:number)=>void;label?:string;
 /** Server list with a fixed page size: no dead per-page control. */
 hidePerPage?:boolean;
}){
 const total=Math.max(0,Math.floor(rawTotal)||0);
 const router=useRouter();
 const pages=Math.max(1,Math.ceil(total/perPage));
 const cur=Math.min(Math.max(1,page),pages);
 const from=total===0?0:(cur-1)*perPage+1;
 const to=Math.min(cur*perPage,total);
 const href=(p:number,per:number)=>hrefTemplate
  ?hrefTemplate.replace('{page}',String(p)).replace('{per}',String(per)):'#';
 const go=(p:number,per:number)=>{
  if(onSelect)onSelect(p,per);
  else if(hrefTemplate)router.push(href(p,per),{scroll:false});
 };
 const btn=(p:number,text:string,disabled:boolean,aria:string)=>disabled
  ?<span className={`${styles.btn} ${styles.off}`} aria-disabled="true" aria-label={aria}>{text}</span>
  :onSelect
   ?<button type="button" className={styles.btn} aria-label={aria} onClick={()=>go(p,perPage)}>{text}</button>
   :<Link className={styles.btn} href={href(p,perPage)} scroll={false} aria-label={aria}
      rel={aria.startsWith('Previous')?'prev':'next'}>{text}</Link>;
 return <nav className={styles.row} aria-label={label}>
  <span className={styles.showing} aria-live="polite">
   <span className={styles.word}>Showing </span><b>{from}–{to}</b> of <b>{total}</b>
  </span>
  {!hidePerPage&&<label className={styles.per}>
   <span className={styles.word}>Per page</span>
   <select aria-label="Rows per page" value={perPage}
    onChange={e=>go(1,parsePerPage(e.target.value,perPage))}>
    {(PER_PAGE_OPTIONS.includes(perPage)?PER_PAGE_OPTIONS:[perPage,...PER_PAGE_OPTIONS])
     .map(n=><option key={n} value={n}>{n}</option>)}
   </select>
  </label>}
  {btn(cur-1,'‹ Prev',cur<=1,'Previous page')}
  {btn(cur+1,'Next ›',cur>=pages,'Next page')}
 </nav>;
}
