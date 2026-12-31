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
const safeColor=(v:any)=>typeof v==='string'&&/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(v.trim())?v.trim():undefined; // dec30-next83: announcementBg url(evil pixel) / object rang page par lagta tha
export function AnnouncementBar({slug:rawSlug,theme:rawTheme}:{slug:string;theme:any}){
 const slug=typeof rawSlug==='string'?rawSlug:'';
 const theme=(rawTheme&&typeof rawTheme==='object'&&!Array.isArray(rawTheme))?rawTheme:{};
 const rawAnn=Array.isArray(theme?.announcement)?theme.announcement.filter((x:any)=>typeof x==='string').join(' | '):(typeof theme?.announcement==='string'?theme.announcement:'');
 // Exact platform default announcement reads Roman; seller text untouched.
 const messages:string[]=rawAnn.split(/[|\n]/).map((s:string)=>s.trim()).filter(Boolean).slice(0,5)
  .map((m:string)=>m==='Free delivery on orders over Rs 5,000'?'Rs 5,000 se baray order par delivery muft':m.slice(0,300));
 const [i,setI]=useState(0);const [hidden,setHidden]=useState(false);
 const [paused,setPaused]=useState(false);
 const touchX=useRef<{x:number;y:number}|null>(null);const swipeAt=useRef(0); // dec30-next95
 // dec29-next71: length+first-24 key collided — a dismissed "COD
 // available" hid the new "COD band hai" (same length/prefix) all
 // session. Hash the WHOLE message set instead.
 const joined=messages.join('~');let hash=5381;
 for(let k=0;k<joined.length;k++)hash=((hash<<5)+hash+joined.charCodeAt(k))>>>0;
 const key=`sv-ann-${slug}-${joined.length}-${hash.toString(36)}`;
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
 // dec29-next71: announcementOn "FALSE"/0/'0' showed the bar the seller
 // had turned off (themes-home fixed this in next49, real bar had not).
 const annOff=theme?.announcementOn===false||theme?.announcementOn===0
  ||(typeof theme?.announcementOn==='string'&&['false','0','off','no'].includes(theme.announcementOn.trim().toLowerCase()));
 if(!messages.length||annOff||hidden)return null;
 const minimal=theme.preset==='minimal';
 /* next149 jan: preset announce colours are !important in
    themes-distinct, so Bar background / Bar text changed
    nothing on 8 of 9 presets; on Pulse (no preset rule) a
    pale seller background kept near-white inherited text
    (1.11:1) and the default bar was dark-on-dark (1.05:1).
    Seller colours now pass as --sv-ann-* vars (preset =
    fallback, blank = designed bar unchanged); with no seller
    text colour the text is luminance-picked from the
    effective background. */
 const annBg=safeColor(theme.announcementBg),annFg=safeColor(theme.announcementFg);
 const lumPick=(bg:any)=>{const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(bg||'');
  if(!m)return undefined;let h=m[1];if(h.length===3)h=h.split('').map(c=>c+c).join('');
  const n=parseInt(h,16);
  return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255>0.6?'#111827':'#f9fafb';};
 const effBg=annBg||safeColor(theme.primary);
 const effFg=annFg||(annBg?lumPick(annBg):undefined);
 const style:any=minimal&&!theme.announcementBg
  ?{background:'#fff',color:safeColor(theme.text),borderBottom:'1px solid #e5e5e5',textTransform:'uppercase',letterSpacing:'.18em',fontSize:11,
    ...(annFg?{['--sv-ann-fg']:annFg}:{})}
  :{background:effBg,color:effFg||lumPick(effBg),
    ...(annBg?{['--sv-ann-bg']:annBg}:{}),
    ...(effFg?{['--sv-ann-fg']:effFg}:{})};
 const link=typeof theme.announcementLink==='string'?theme.announcementLink.trim():'';
 const safeLink=isSafeInternalPath(link)?link:(isPublicHttpUrl(link,{httpsOnly:true})?link:''); // dec28-next36: legacy loopback/userinfo dropped to plain text
 const cur=i%messages.length;const text=messages[cur];
 const step=(d:number)=>setI(v=>(v+d+messages.length)%messages.length);
 return <div className={`announce ${styles.bar}`} style={style} role="region" aria-label="Store ki khabar"
  onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)}
  onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)}
  onClickCapture={e=>{if(Date.now()-swipeAt.current<400){e.preventDefault();e.stopPropagation();}}}
  onTouchStart={e=>{touchX.current={x:e.touches[0].clientX,y:e.touches[0].clientY};setPaused(true)}}
  onTouchEnd={e=>{const t0=touchX.current;touchX.current=null;setPaused(false);
   if(t0!==null&&messages.length>1){const dx=e.changedTouches[0].clientX-t0.x;
    const dy=e.changedTouches[0].clientY-t0.y;
    // dec30-next95: page scroll ki terchhi ungli khabar badal deti thi,
    // aur swipe ke baad wala click link khol sakta tha.
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5){swipeAt.current=Date.now();step(dx<0?1:-1);}}}}>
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
