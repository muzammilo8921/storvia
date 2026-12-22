'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';

// Storefront announcement bar (agent 51). Messages: theme.announcement may
// hold several messages separated by "|" or newlines; they rotate every 4s
// with prev/next arrows. Optional theme fields: announcementOn (default on
// when text present), announcementLink, announcementBg, announcementFg.
// Dismissal is remembered per store+message-set for the browser session.
export function AnnouncementBar({slug,theme}:{slug:string;theme:any}){
 const messages=String(theme?.announcement||'').split(/[|\n]/).map((s:string)=>s.trim()).filter(Boolean).slice(0,5);
 const [i,setI]=useState(0);const [hidden,setHidden]=useState(false);
 const key=`sv-ann-${slug}-${messages.join('~').length}-${messages[0]?.slice(0,24)||''}`;
 useEffect(()=>{try{if(sessionStorage.getItem(key)==='1')setHidden(true)}catch{}},[key]);
 // Rotate every 4s, but never burn timer/render cycles nobody can see:
 // pause while the tab is hidden, and don't auto-rotate at all under
 // prefers-reduced-motion (arrows still work). Depending on `i` also
 // restarts the 4s window after a manual arrow tap, so a message the
 // shopper just chose isn't yanked away a split-second later.
 useEffect(()=>{
  if(messages.length<2||hidden)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let t:ReturnType<typeof setInterval>|undefined;
  const start=()=>{if(!t&&!document.hidden)t=setInterval(()=>setI(v=>(v+1)%messages.length),4000)};
  const stop=()=>{if(t){clearInterval(t);t=undefined}};
  const onVis=()=>{if(document.hidden)stop();else start()};
  start();document.addEventListener('visibilitychange',onVis);
  return ()=>{stop();document.removeEventListener('visibilitychange',onVis)};
 },[messages.length,hidden,i]);
 if(!messages.length||theme?.announcementOn===false||hidden)return null;
 const minimal=theme.preset==='minimal';
 const style:any=minimal&&!theme.announcementBg
  ?{background:'#fff',color:theme.text,borderBottom:'1px solid #e5e5e5',textTransform:'uppercase',letterSpacing:'.18em',fontSize:11}
  :{background:theme.announcementBg||theme.primary,color:theme.announcementFg||undefined};
 const link=String(theme.announcementLink||'').trim();
 const safeLink=link.startsWith('/')&&!link.startsWith('//')?link:(/^https:\/\//i.test(link)?link:'');
 const text=messages[i%messages.length];
 const arrow={background:'none',border:0,color:'inherit',cursor:'pointer',fontSize:15,padding:'0 8px',lineHeight:1} as const;
 return <div className="announce" style={{...style,position:'relative',display:'flex',alignItems:'center',justifyContent:'center',gap:4}} role="region" aria-label="Announcement">
  {messages.length>1&&<button type="button" aria-label="Previous announcement" style={arrow} onClick={()=>setI(v=>(v-1+messages.length)%messages.length)}>‹</button>}
  <span key={i} style={{flex:'0 1 auto'}}>{safeLink
    ?(safeLink.startsWith('/')?<Link href={safeLink} style={{color:'inherit',textDecoration:'underline'}}>{text}</Link>
      :<a href={safeLink} target="_blank" rel="noreferrer" style={{color:'inherit',textDecoration:'underline'}}>{text}</a>)
    :text}</span>
  {messages.length>1&&<button type="button" aria-label="Next announcement" style={arrow} onClick={()=>setI(v=>(v+1)%messages.length)}>›</button>}
  <button type="button" aria-label="Dismiss announcement" style={{...arrow,position:'absolute',right:10,opacity:.75}}
   onClick={()=>{setHidden(true);try{sessionStorage.setItem(key,'1')}catch{}}}>×</button>
 </div>;
}
