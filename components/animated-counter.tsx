'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import styles from './animated-counter.module.css';

/**
 * Animated stat counter (r2-095) — replaces the homepage
 * `<span data-count={n}>0</span>` + HomeFx querySelector tween.
 *
 * Why: the old markup server-rendered "0", so no-JS visitors, crawlers
 * and anyone whose script failed saw a false "0+ Themes", and screen
 * readers got every intermediate value as textContent churned.
 * This renders the real final value on the server (correct with no JS),
 * then — only if motion is allowed — counts up once when scrolled into
 * view. The tweening digits are aria-hidden; assistive tech reads the
 * settled value once (same pattern as pricing-glass AnimatedPrice).
 * tabular-nums keeps the width steady so neighbouring stats don't shift.
 */
const fmt=(n:number)=>Math.round(n).toLocaleString('en-PK');
// Layout effect on the client (pre-paint), plain effect during SSR so
// React does not warn about useLayoutEffect on the server.
const useIsoLayoutEffect=typeof window==='undefined'?useEffect:useLayoutEffect;

export function AnimatedCounter({value,suffix='',duration=1400,delay=0}:{
 value:number;
 /** e.g. "+" — rendered in the lime accent, included in the SR text. */
 suffix?:string;
 duration?:number;
 /** ms to wait after entering view, to match a parent reveal stagger. */
 delay?:number;
}){
 // Start at the real value: SSR / no-JS / reduced-motion all show truth.
 const [shown,setShown]=useState(value);
 // True only after a real tween finishes (never SSR / reduced-motion /
 // no-IO), so the settle pop in the CSS module can't fire on load.
 const [settled,setSettled]=useState(false);
 const ref=useRef<HTMLSpanElement>(null);
 const done=useRef(false);

 // Reset to 0 BEFORE first paint (r3-049). Previously the server-rendered
 // final value stayed on screen until the counter scrolled into view and
 // only then snapped back to 0 to count up — a visible "6+ -> 0+ -> 6+"
 // flash at the viewport edge. No-JS / reduced-motion / no-IO visitors
 // never run this (or are excluded below) and keep the true final value.
 useIsoLayoutEffect(()=>{
  if(done.current){setShown(value);return;}
  if(value!==0&&duration>0
   &&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
   &&'IntersectionObserver' in window)setShown(0);
 },[value,duration]);

 useEffect(()=>{
  const el=ref.current;
  if(!el||done.current)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches
   ||!('IntersectionObserver' in window)){
   done.current=true;setShown(value);return;
  }
  let raf=0,timer=0;
  const run=()=>{
   if(duration<=0||value===0){done.current=true;setShown(value);return;}
   // Accumulate frame time (capped at 50ms/frame) instead of wall-clock
   // elapsed: rAF pauses in a hidden tab while performance.now() keeps
   // running, so the old tween jumped straight to the final value on
   // return (and duration=0 could yield NaN on the first frame). Now a
   // tab switch / long task just resumes the count smoothly.
   let elapsed=0,last=0;
   const tick=(t:number)=>{
    if(last)elapsed+=Math.min(50,t-last);
    last=t;
    const p=Math.min(1,elapsed/duration),e=1-Math.pow(1-p,3);
    setShown(value*e);
    if(p<1)raf=requestAnimationFrame(tick);
    else{done.current=true;setShown(value);setSettled(true);}
   };
   setShown(0);
   raf=requestAnimationFrame(tick);
  };
  const io=new IntersectionObserver(es=>{
   if(es.some(e=>e.isIntersecting)){
    io.disconnect();
    timer=window.setTimeout(run,delay);
   }
  },{threshold:.12,rootMargin:'0px 0px -6% 0px'});
  io.observe(el);
  return ()=>{io.disconnect();cancelAnimationFrame(raf);clearTimeout(timer);};
 },[value,duration,delay]);

 return <span ref={ref}>
  <span className="sr-only">{fmt(value)}{suffix}</span>
  {/* Reserve the final width (digits + suffix, in ch) from the first
      frame: tabular-nums steadies each digit, but crossing 9 -> 10 or
      99 -> 100 still widened the box and re-centred the number and its
      "+" mid-tween. Inline display/min-width because home.css
      `.sv-stat span{display:block}` outranks the CSS module. */}
  <span className={`${styles.num}${settled?' '+styles.settled:''}`} aria-hidden="true"
   style={{display:'inline-block',minWidth:`${fmt(value).length+suffix.length}ch`,textAlign:'right'}}>
   {fmt(shown)}{suffix&&<i className={styles.suffix}>{suffix}</i>}
  </span>
 </span>;
}
