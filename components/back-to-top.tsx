'use client';
import {useEffect,useRef,useState} from 'react';

/**
 * Homepage back-to-top (improve100 r2-105). Replaces the always-visible
 * button that used to sit in HomeFx: it floated over the hero at scroll
 * position 0, stayed in the tab order there, and smooth-scrolled even
 * for prefers-reduced-motion users.
 *
 * Now: fades/rises in only after ~80% of a viewport (max 600px) of
 * scrolling, is visibility:hidden + tabIndex -1 while hidden, shows a
 * lime scroll-progress ring (same fraction as the .sv-progress bar,
 * written straight to a CSS var so scrolling never re-renders), and
 * jumps instantly when reduced motion is requested. Reuses .sv-top so
 * existing positioning and the home-mobile.css fixed-bar stack apply.
 * Styles: app/back-to-top.css (import after home.css in app/page.tsx).
 */
export function BackToTop(){
 const [show,setShow]=useState(false);
 const ref=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  let raf=0,max=0,threshold=600,shown=false,lastP=-1;
  // Cache scrollable height + show threshold: reading scrollHeight in the
  // scroll path forces layout every frame while the ring animates.
  // Re-measured on resize / body size change (late images, FAQ opens).
  const measure=()=>{
   const h=document.documentElement;
   max=h.scrollHeight-h.clientHeight;
   threshold=Math.min(600,window.innerHeight*0.8);
  };
  const update=()=>{
   raf=0;
   const top=document.documentElement.scrollTop;
   // Clamp: overscroll bounce would push the conic ring past a full turn.
   const p=max>0?Math.min(1,Math.max(0,top/max)):0;
   if(Math.abs(p-lastP)>=.0005){
    lastP=p;
    ref.current?.style.setProperty('--p',String(p));
   }
   // Hysteresis: hide 96px below the show line so hovering around the
   // threshold (trackpad jitter, bounce, slow smooth-scroll tail) does
   // not flicker the button in/out.
   const next=shown?top>threshold-96:top>threshold;
   if(next!==shown){
    shown=next;
    // Never strand focus on a button that is about to become
    // visibility:hidden (mouse click then smooth-scroll home, or tabbing
    // to it then wheeling back up): the browser would drop focus to
    // <body> mid-tab-order. Keyboard activation already moved focus to
    // #top in toTop(), so this only catches the other paths.
    if(!next&&document.activeElement===ref.current)ref.current?.blur();
    setShow(next);
   }
  };
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(update);};
  const onResize=()=>{measure();onScroll();};
  measure();update();
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onResize,{passive:true});
  const ro='ResizeObserver' in window?new ResizeObserver(onResize):null;
  if(ro&&document.body)ro.observe(document.body);
  return ()=>{
   if(raf)cancelAnimationFrame(raf);
   ro?.disconnect();
   window.removeEventListener('scroll',onScroll);
   window.removeEventListener('resize',onResize);
  };
 },[]);
 const toTop=()=>{
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Keyboard activation only (:focus-visible): once we reach the top this
  // button hides itself, so leaving focus on it would drop focus to <body>
  // and restart tabbing/screen-reader position from nowhere. Hand focus to
  // the page top instead (skip-link pattern). Mouse users keep their place.
  const keyboard=ref.current?.matches(':focus-visible')??false;
  window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});
  // A stale #section hash would make reload/share jump back down the page
  // the user just left; clear it without adding a history entry.
  if(window.location.hash)
   window.history.replaceState(null,'',window.location.pathname+window.location.search);
  if(keyboard){
   const top=document.getElementById('top');
   if(top){
    if(!top.hasAttribute('tabindex'))top.setAttribute('tabindex','-1');
    top.focus({preventScroll:true});
   }
  }
 };
 return <button ref={ref} type="button" onClick={toTop} title="Back to top"
  className={`sv-top sv-backtop${show?' show':''}`}
  aria-label="Back to top" aria-hidden={!show} tabIndex={show?0:-1}>
  <span className="sv-backtop-arrow" aria-hidden="true">↑</span>
  <span className="sv-backtop-label" aria-hidden="true">Top</span>
 </button>;
}
