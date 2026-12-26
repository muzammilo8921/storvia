'use client';
// Dashboard top card (Adaa16A): is the store live, why / why not, the one
// fix, and the store link with Copy + View. One row on desktop, stacked
// thumb-size buttons on mobile, never horizontal scroll.
import {useState} from 'react';
import Link from 'next/link';
import type {StoreLiveView} from '@/lib/seller-human';

export function StoreLiveCard({view,storePath,storeUrl}:{view:StoreLiveView;storePath:string;storeUrl:string}){
 const [copied,setCopied]=useState(false);const [copyErr,setCopyErr]=useState(false);
 async function copy(){
  try{await navigator.clipboard.writeText(storeUrl);setCopyErr(false);setCopied(true);
   setTimeout(()=>setCopied(false),2000);}
  catch{setCopyErr(true)}
 }
 return <section className={`card so-live${view.live?'':' so-live-off'}`} aria-label="Store status">
  <div className="so-live-main">
   <span className={`so-live-pill${view.live?'':' off'}`}>{view.label}</span>
   <p className="so-live-reason">{view.reason}</p>
   <p className="so-live-link">Your store link: <a href={storePath} target="_blank" rel="noreferrer">{storeUrl.replace(/^https?:\/\//,'')}</a></p>
  </div>
  <div className="so-live-actions">
   {view.fixLabel&&view.fixHref&&<Link className="btn so-live-btn" href={view.fixHref}>{view.fixLabel}</Link>}
   <button type="button" className="btn secondary so-live-btn" onClick={copy}>
    {copied?'Copied ✓':copyErr?'Copy failed — long-press the link':'Copy store link'}</button>
   <a className="btn secondary so-live-btn" href={storePath} target="_blank" rel="noreferrer">View store</a>
  </div>
 </section>;
}
