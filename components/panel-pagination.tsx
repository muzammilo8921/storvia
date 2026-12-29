'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef} from 'react';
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
 const per=Math.max(1,Math.floor(perPage)||25);
 const router=useRouter();
 const pages=Math.max(1,Math.ceil(total/per));
 const cur=Math.min(Math.max(1,Math.floor(page)||1),pages);
 const from=total===0?0:(cur-1)*per+1;
 const to=Math.min(cur*per,total);
 /* Client lists: Prev/Next becomes a disabled span on the first/last
    page, so the tapped button unmounted and keyboard focus fell to
    <body> (next Tab restarted at the page top). Land on the
    "Showing…" line, which also announces the new range. */
 const showingRef=useRef<HTMLSpanElement>(null);
 const prevCur=useRef(cur);
 useEffect(()=>{const changed=prevCur.current!==cur;prevCur.current=cur;
  if(changed&&document.activeElement===document.body)
   setTimeout(()=>showingRef.current?.focus(),50);},[cur]);
 const href=(p:number,per:number)=>hrefTemplate
  ?hrefTemplate.replaceAll('{page}',String(p)).replaceAll('{per}',String(per)):'#';
 const go=(p:number,per:number)=>{
  if(onSelect)onSelect(p,per);
  else if(hrefTemplate)router.push(href(p,per),{scroll:false});
 };
 const btn=(p:number,text:string,disabled:boolean,aria:string)=>disabled
  ?<span className={`${styles.btn} ${styles.off}`} aria-disabled="true" aria-label={aria}>{text}</span>
  :onSelect
   ?<button type="button" className={styles.btn} aria-label={aria} onClick={()=>go(p,per)}>{text}</button>
   :<Link className={styles.btn} href={href(p,per)} scroll={false} aria-label={aria}
      rel={aria.startsWith('Previous')?'prev':'next'}>{text}</Link>;
 return <nav className={styles.row} aria-label={`${label}, page ${cur} of ${pages}`}>
  <span ref={showingRef} tabIndex={-1} className={styles.showing} aria-live="polite">
   {total===0?<><span className={styles.word}>Showing </span><b>0</b> of <b>0</b></>
    :<><span className={styles.word}>Showing </span><b>{from}–{to}</b> of <b>{total}</b></>}
  </span>
  {!hidePerPage&&<label className={styles.per}>
   <span className={styles.word}>Per page</span>
   <select aria-label="Rows per page" value={per}
    onChange={e=>go(1,parsePerPage(e.target.value,per))}>
    {(PER_PAGE_OPTIONS.includes(per)?PER_PAGE_OPTIONS:[per,...PER_PAGE_OPTIONS])
     .map(n=><option key={n} value={n}>{n}</option>)}
   </select>
  </label>}
  {btn(cur-1,'‹ Prev',cur<=1,'Previous page')}
  {btn(cur+1,'Next ›',cur>=pages,'Next page')}
 </nav>;
}
