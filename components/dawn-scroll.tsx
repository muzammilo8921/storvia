'use client';
/* Reel item 6 (next147, Zohaib): GSAP ScrollTrigger dawn, adapted to
   light white glass. Scrolling the homepage scrubs a fixed ambient
   layer: soft indigo dawn (top) -> rose/gold (mid) -> warm lime
   morning (bottom). Never dark: layers are pale tints over the
   existing #fffdf6 ground, text contrast untouched. gsap is
   dynamic-imported client-only; prefers-reduced-motion = OFF
   entirely (no import, layers stay opacity:0 / display:none in CSS).
   Opacity/transform only, so mobile stays cheap; no CLS (fixed
   layer), no hscroll (inset:0, pointer-events:none). */
import {useEffect,useRef} from 'react';

export function DawnScroll(){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=root.current;if(!el)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let ctx:{revert:()=>void}|undefined;let dead=false;
  (async()=>{
   const [{default:gsap},{ScrollTrigger}]=await Promise.all([
    import('gsap'),import('gsap/ScrollTrigger')]);
   if(dead)return;
   gsap.registerPlugin(ScrollTrigger);
   const home=el.closest('.sv-home')??document.body;
   ctx=gsap.context(()=>{
    const tl=gsap.timeline({defaults:{ease:'none'},
     scrollTrigger:{trigger:home,start:'top top',end:'bottom bottom',
      scrub:.55,invalidateOnRefresh:true}});
    tl.fromTo('.sv-dawn-a',{opacity:.95},{opacity:0,duration:.45},0)
      .fromTo('.sv-dawn-b',{opacity:0},{opacity:.95,duration:.3},.18)
      .to('.sv-dawn-b',{opacity:0,duration:.32},.55)
      .fromTo('.sv-dawn-c',{opacity:0},{opacity:.95,duration:.4},.6)
      .fromTo('.sv-dawn-sun',{yPercent:26,opacity:.25},
       {yPercent:-34,opacity:.85,duration:1},0);
   },el);
   el.dataset.dawn='on';
  })().catch(()=>{/* ambient only: page is complete without it */});
  return ()=>{dead=true;ctx?.revert();delete el.dataset.dawn;};
 },[]);
 return <div ref={root} className="sv-dawn" aria-hidden="true">
  <i className="sv-dawn-a"/><i className="sv-dawn-b"/>
  <i className="sv-dawn-c"/><i className="sv-dawn-sun"/>
 </div>;
}
