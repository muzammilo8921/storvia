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
 // Infinity total/per-page printed "Showing Infinity of Infinity".
 const fin=(v:number,fb:number)=>typeof v==='number'&&Number.isFinite(v)?Math.floor(v):fb;
 const total=Math.max(0,fin(rawTotal,0));
 const per=Math.min(500,Math.max(1,fin(perPage,25)));
 const router=useRouter();
 const pages=Math.max(1,Math.ceil(total/per));
 const cur=Math.min(Math.max(1,fin(page,1)||1),pages);
 const from=total===0?0:(cur-1)*per+1;
 const to=Math.min(cur*per,total);
 /* Client lists: Prev/Next becomes a disabled span on the first/last
    page, so the tapped button unmounted and keyboard focus fell to
    <body> (next Tab restarted at the page top). Land on the
    "Showing…" line, which also announces the new range. */
 const showingRef=useRef<HTMLSpanElement>(null);
 const prevCur=useRef(cur);
 useEffect(()=>{const changed=prevCur.current!==cur;prevCur.current=cur;
  if(!changed||document.activeElement!==document.body)return;
  // dec30-next85: the 50ms timer yanked focus back even when the
  // seller had already tapped into a search box (typing eaten).
  // Only land on Showing if focus is STILL nowhere when it fires.
  const t=setTimeout(()=>{if(document.activeElement===document.body)
   showingRef.current?.focus({preventScroll:true});},50);
  return ()=>clearTimeout(t);},[cur]);
 const href=(p:number,per:number)=>hrefTemplate
  ?hrefTemplate.replaceAll('{page}',String(p)).replaceAll('{per}',String(per)):'#';
 // dec30-next80: a double-tap on Next/Prev fired the same page change
 // twice (double history push on server lists). Same target within
 // 500ms is one tap; paging on to a different page stays instant.
 const lastGo=useRef<{key:string;ts:number}>({key:'',ts:0});
 // dec30-next85 race: a slow list (page prop not yet updated) let a
 // second Next tap after 500ms fire the SAME target again — double
 // load / double history. Hold the target until the page catches
 // up; release after 4s so a rejected change never dead-locks.
 const pendingGo=useRef<{key:string;ts:number}>({key:'',ts:0});
 useEffect(()=>{if(pendingGo.current.key===cur+'/'+per)pendingGo.current={key:'',ts:0};},[cur,per]);
 const go=(p:number,per:number)=>{
  const key=p+'/'+per,now=Date.now();
  if(lastGo.current.key===key&&now-lastGo.current.ts<500)return;
  if(pendingGo.current.key===key&&now-pendingGo.current.ts<4000)return;
  lastGo.current={key,ts:now};pendingGo.current={key,ts:now};
  if(onSelect)onSelect(p,per);
  else if(hrefTemplate)router.push(href(p,per),{scroll:false});
 };
 const btn=(p:number,text:string,disabled:boolean,aria:string)=>disabled
  ?<span className={`${styles.btn} ${styles.off}`} aria-disabled="true" aria-label={aria}>{text}</span>
  :onSelect
   ?<button type="button" className={styles.btn} aria-label={aria} onClick={()=>go(p,per)}>{text}</button>
   :<Link className={styles.btn} href={href(p,per)} scroll={false} aria-label={aria}
      onClick={e=>{const key=p+'/'+per,now=Date.now();
       if((lastGo.current.key===key&&now-lastGo.current.ts<500)
        ||(pendingGo.current.key===key&&now-pendingGo.current.ts<4000))e.preventDefault();
       else{lastGo.current={key,ts:now};pendingGo.current={key,ts:now};}}}
      rel={aria.startsWith('Previous')?'prev':'next'}>{text}</Link>;
 return <nav className={styles.row} aria-label={`${typeof label==='string'&&label?label:'Pagination'}, page ${cur} of ${pages}`}>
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
