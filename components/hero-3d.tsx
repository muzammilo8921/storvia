'use client';
/* Reel item 5 (next147, Zohaib): hero 3D gate + static fallback.
   The stage reserves its height in SSR (no CLS) and always renders
   CSS glass cards first. Three.js is dynamic-imported (ssr:false)
   only on wide, fine-pointer, motion-OK, non-data-saver clients;
   mobile / reduced-motion / no-WebGL keep the static cards and
   never download the three chunk. Decorative: aria-hidden, the
   dashboard preview below carries the labelled example data. */
import dynamic from 'next/dynamic';
import {useEffect,useState} from 'react';

const Scene=dynamic(()=>import('./hero-3d-scene'),{ssr:false});

const FALLBACK:[string,string,string,string][]=[
 ['Your store','Live today','COD on','indigo'],
 ['New order','Lahore · COD','Rs 4,999','lime'],
 ['Product','In stock','Rs 2,450','gold'],
 ['Discount','Code ready','-15%','pink'],
 ['Sales','This month','Rs 84,250','cyan'],
];

export function Hero3D(){
 const [eligible,setEligible]=useState(false);
 const [live,setLive]=useState(false);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const mq=window.matchMedia(
   '(min-width:821px) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  const conn=(navigator as any).connection;
  const check=()=>setEligible(mq.matches&&!conn?.saveData);
  check();mq.addEventListener('change',check);
  return ()=>mq.removeEventListener('change',check);
 },[]);
 const showScene=eligible&&!failed;
 return <div className={`sv-hero3d${live?' is-live':''}`} aria-hidden="true"
   data-hero3d={live?'webgl':showScene?'loading':'fallback'}>
  <div className="sv-hero3d-fallback">
   {FALLBACK.map(([title,sub,price,tone],i)=>
    <div key={title} className={`sv-hero3d-card tone-${tone} pos-${i}`}>
     <i/><b>{title}</b><small>{sub}</small><span>{price}</span>
    </div>)}
  </div>
  {showScene&&<Scene onReady={()=>setLive(true)}
    onFail={()=>{setFailed(true);setLive(false);}}/>}
 </div>;
}
