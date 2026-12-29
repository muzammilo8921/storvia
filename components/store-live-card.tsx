'use client';
// Dashboard top card (Adaa16A): is the store live, why / why not, the one
// fix, and the store link with Copy + View. One row on desktop, stacked
// thumb-size buttons on mobile, never horizontal scroll.
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import type {StoreLiveView} from '@/lib/seller-human';

export function StoreLiveCard({view,storePath,storeUrl}:{view:StoreLiveView;storePath:string;storeUrl:string}){
 const [copied,setCopied]=useState(false);const [copyErr,setCopyErr]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);const seq=useRef(0);
 // A changed store link must not keep the old link's "Copied ✓".
 useEffect(()=>{seq.current++;setCopied(false);setCopyErr(false);},[storeUrl]);
 async function copy(){
  const my=++seq.current;
  try{await navigator.clipboard.writeText(storeUrl);if(my!==seq.current)return;
   setCopyErr(false);setCopied(true);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>setCopied(false),2000);}
  // A failed re-copy beside a stale "Copied ✓" said both at once.
  catch{if(my===seq.current){setCopied(false);setCopyErr(true);}}
 }
 return <section className={`card so-live${view.live?'':' so-live-off'}`} aria-label="Store status">
  <div className="so-live-main">
   <span className={`so-live-pill${view.live?'':' off'}`}>{view.label}</span>
   <p className="so-live-reason">{view.reason}</p>
   <p className="so-live-link">Your store link: <span style={{overflowWrap:'anywhere',userSelect:'all'}}>{storeUrl.replace(/^https?:\/\//,'')}</span></p>
  </div>
  <div className="so-live-actions">
   {view.fixLabel&&view.fixHref&&<Link className="btn so-live-btn so-live-fix" href={view.fixHref}>{view.fixLabel}</Link>}
   <button type="button" className="btn secondary so-live-btn" onClick={copy} aria-label="Copy store link">
    {copied?'Copied ✓':'Copy link'}</button>
   <a className="btn secondary so-live-btn" href={storePath} target="_blank" rel="noreferrer">View store</a>
   {copyErr&&<p role="alert" style={{flex:'1 1 100%',margin:0,color:'#991b1b',fontWeight:700,fontSize:13.5}}>Copy did not work — select the store link above and copy it.</p>}
  </div>
 </section>;
}
