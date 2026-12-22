'use client';
import {useEffect,useRef} from 'react';

/**
 * Homepage reading-progress bar (improve100 r4-048).
 *
 * Replaces the inline handler that used to live in HomeFx
 * (components/home-client.tsx): it ran on *every* scroll event and read
 * documentElement.scrollHeight each time, forcing a layout calculation
 * dozens of times per second while scrolling.
 *
 * Now: scroll events only schedule one rAF callback (coalesced, cancelled
 * on unmount); the scrollable distance is cached and recomputed only when
 * the viewport resizes or the document body actually changes height
 * (lazy images, accordion/FAQ expansion); the transform is written
 * straight to the node — no React state, no re-render — and skipped when
 * the fraction hasn't visibly changed. Fraction is clamped to 0..1 so
 * overscroll bounce can't push the bar past full/empty.
 * Reuses .sv-progress from app/home.css (lime→gold, origin left).
 */
export function ScrollProgress(){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let raf=0;
  let max=0;      // cached scrollable distance (px)
  let last=-1;    // last fraction written, to skip no-op DOM writes
  const measure=()=>{
   const h=document.documentElement;
   max=Math.max(0,h.scrollHeight-h.clientHeight);
  };
  const update=()=>{
   raf=0;
   const el=ref.current;
   if(!el)return;
   const p=max>0?Math.min(1,Math.max(0,document.documentElement.scrollTop/max)):0;
   if(Math.abs(p-last)<0.0005)return;
   last=p;
   el.style.transform=`scaleX(${p})`;
  };
  const schedule=()=>{if(!raf)raf=requestAnimationFrame(update);};
  const onResize=()=>{measure();schedule();};
  measure();
  update();
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',onResize,{passive:true});
  // Page height grows as lazy images load / sections expand; keep the
  // cached max honest without measuring on scroll.
  let ro:ResizeObserver|null=null;
  if('ResizeObserver' in window){
   ro=new ResizeObserver(onResize);
   ro.observe(document.body);
  }
  return ()=>{
   if(raf)cancelAnimationFrame(raf);
   window.removeEventListener('scroll',schedule);
   window.removeEventListener('resize',onResize);
   ro?.disconnect();
  };
 },[]);
 return <div ref={ref} className="sv-progress" aria-hidden="true"/>;
}
