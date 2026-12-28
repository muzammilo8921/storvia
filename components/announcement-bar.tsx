'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import styles from './announcement-bar.module.css';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard';

// Storefront announcement bar. Messages: theme.announcement may hold several
// messages separated by "|" or newlines; they rotate every 4s with prev/next
// arrows + dots, pause on hover/focus/touch-hold and while the tab is hidden,
// and never auto-rotate under prefers-reduced-motion. Optional theme fields:
// announcementOn (default on when text present), announcementLink,
// announcementBg, announcementFg. Dismissal is remembered per
// store+message-set for the browser session. All controls are 44px targets
// and the bar reserves side padding so text never sits under the dismiss ×.
export function AnnouncementBar({slug,theme}:{slug:string;theme:any}){
 const rawAnn=Array.isArray(theme?.announcement)?theme.announcement.filter((x:any)=>typeof x==='string').join(' | '):(typeof theme?.announcement==='string'?theme.announcement:'');
 // Exact platform default announcement reads Roman; seller text untouched.
 const messages:string[]=rawAnn.split(/[|\n]/).map((s:string)=>s.trim()).filter(Boolean).slice(0,5)
  .map((m:string)=>m==='Free delivery on orders over Rs 5,000'?'Rs 5,000 se baray order par delivery muft':m);
 const [i,setI]=useState(0);const [hidden,setHidden]=useState(false);
 const [paused,setPaused]=useState(false);
 const touchX=useRef<number|null>(null);
 const key=`sv-ann-${slug}-${messages.join('~').length}-${messages[0]?.slice(0,24)||''}`;
 useEffect(()=>{try{if(sessionStorage.getItem(key)==='1')setHidden(true)}catch{}},[key]);
 // Depending on `i` restarts the 4s window after a manual arrow/swipe, so a
 // message the shopper just chose isn't yanked away a split-second later.
 useEffect(()=>{
  if(messages.length<2||hidden||paused)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let t:ReturnType<typeof setInterval>|undefined;
  const start=()=>{if(!t&&!document.hidden)t=setInterval(()=>setI(v=>(v+1)%messages.length),4000)};
  const stop=()=>{if(t){clearInterval(t);t=undefined}};
  const onVis=()=>{if(document.hidden)stop();else start()};
  start();document.addEventListener('visibilitychange',onVis);
  return ()=>{stop();document.removeEventListener('visibilitychange',onVis)};
 },[messages.length,hidden,paused,i]);
 if(!messages.length||theme?.announcementOn===false||hidden)return null;
 const minimal=theme.preset==='minimal';
 const style:any=minimal&&!theme.announcementBg
  ?{background:'#fff',color:theme.text,borderBottom:'1px solid #e5e5e5',textTransform:'uppercase',letterSpacing:'.18em',fontSize:11}
  :{background:(typeof theme.announcementBg==='string'&&theme.announcementBg)||theme.primary,color:typeof theme.announcementFg==='string'?theme.announcementFg:undefined};
 const link=String(theme.announcementLink||'').trim();
 const safeLink=isSafeInternalPath(link)?link:(isPublicHttpUrl(link,{httpsOnly:true})?link:''); // dec28-next36: legacy loopback/userinfo dropped to plain text
 const cur=i%messages.length;const text=messages[cur];
 const step=(d:number)=>setI(v=>(v+d+messages.length)%messages.length);
 return <div className={`announce ${styles.bar}`} style={style} role="region" aria-label="Store ki khabar"
  onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)}
  onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)}
  onTouchStart={e=>{touchX.current=e.touches[0].clientX;setPaused(true)}}
  onTouchEnd={e=>{const x=touchX.current;touchX.current=null;setPaused(false);
   if(x!==null&&messages.length>1){const dx=e.changedTouches[0].clientX-x;
    if(Math.abs(dx)>40)step(dx<0?1:-1);}}}>
  {messages.length>1&&<button type="button" className={styles.btn} aria-label="Pichli khabar" onClick={()=>step(-1)}>‹</button>}
  <span key={cur} className={styles.msg}>{safeLink
    ?(safeLink.startsWith('/')?<Link href={safeLink}>{text}</Link>
      :<a href={safeLink} target="_blank" rel="noreferrer">{text}</a>)
    :text}</span>
  {messages.length>1&&<button type="button" className={styles.btn} aria-label="Agli khabar" onClick={()=>step(1)}>›</button>}
  {messages.length>1&&<span className={styles.dots} aria-hidden="true">
   {messages.map((_,d)=><span key={d} className={`${styles.dot} ${d===cur?styles.dotOn:''}`}/>)}</span>}
  <button type="button" className={`${styles.btn} ${styles.dismiss}`} aria-label="Yeh khabar band karein"
   onClick={()=>{setHidden(true);try{sessionStorage.setItem(key,'1')}catch{}}}>×</button>
 </div>;
}
