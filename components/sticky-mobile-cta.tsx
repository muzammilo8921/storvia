'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import styles from './sticky-mobile-cta.module.css';

/**
 * Homepage sticky mobile CTA (improve100 r3-097) — drop-in replacement
 * for the always-visible `.sv-sticky` div in app/page.tsx.
 *
 * Before: the bar rendered fixed from first paint on <=1080px, so it
 * duplicated the hero CTA at the top of the page and the FinalCta /
 * footer CTA at the bottom, with no way to dismiss it.
 *
 * Now (same light white-glass pill, same lime .sv-btn, same href/label,
 * same bottom stack position above the pill nav):
 * - slides in only after the hero (and its own CTA) scrolls away;
 * - slides back out while the newsletter form, final CTA section or
 *   footer is on screen, so it never duplicates a visible call to
 *   action or covers the newsletter input (r4-097);
 * - hides while any form field is focused, so the on-screen keyboard
 *   plus this fixed bar never bury the field being typed in (r4-097);
 * - dismiss (x) hides it for the rest of the session, handing keyboard
 *   focus to back-to-top instead of stranding it on <body> (r4-097);
 * - hidden state is inert + aria-hidden + visibility:hidden, so its
 *   controls never sit in the tab order off-screen (r2-104 pattern);
 * - sets data-sv-sticky-cta="off" on <html> while hidden/dismissed so
 *   back-to-top can drop into the freed slot (see module CSS).
 * Desktop >1080px: display:none, exactly as .sv-sticky was.
 */
const KEY='sv-sticky-cta-dismissed';

export function StickyMobileCta({user}:{user:boolean}){
 const [pastHero,setPastHero]=useState(false);
 const [endVisible,setEndVisible]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const [typing,setTyping]=useState(false);
 const visible=pastHero&&!endVisible&&!dismissed&&!typing;

 useEffect(()=>{
  try{if(sessionStorage.getItem(KEY))setDismissed(true);}catch{}
  const hero=document.querySelector('.sv-home .sv-hero');
  const end=[document.getElementById('newsletter'),
   document.getElementById('sv-final-title')?.closest('section'),
   document.querySelector('.sv-home footer')].filter(Boolean) as Element[];
  if(!hero||typeof IntersectionObserver==='undefined'){
   // No hero/IO to observe: fall back to the old always-visible bar.
   setPastHero(true);return;
  }
  const heroIo=new IntersectionObserver(([e])=>{
   // Only "past" when the hero left through the top, not on load.
   setPastHero(!e.isIntersecting&&e.boundingClientRect.top<0);
  },{threshold:0});
  heroIo.observe(hero);
  const seen=new Set<Element>();
  const endIo=new IntersectionObserver(entries=>{
   for(const e of entries){
    if(e.isIntersecting)seen.add(e.target);else seen.delete(e.target);
   }
   setEndVisible(seen.size>0);
  },{threshold:0.12});
  end.forEach(el=>endIo.observe(el));
  return()=>{heroIo.disconnect();endIo.disconnect();};
 },[]);

 // While a field is focused the software keyboard is (usually) up and
 // fixed bars ride on top of it — get out of the way until blur.
 useEffect(()=>{
  const field=(t:EventTarget|null)=>t instanceof HTMLElement&&
   !!t.closest('input,textarea,select,[contenteditable="true"]');
  const onIn=(e:FocusEvent)=>{if(field(e.target))setTyping(true);};
  const onOut=(e:FocusEvent)=>{if(!field(e.relatedTarget))setTyping(false);};
  document.addEventListener('focusin',onIn);
  document.addEventListener('focusout',onOut);
  return()=>{document.removeEventListener('focusin',onIn);
   document.removeEventListener('focusout',onOut);};
 },[]);

 // Let back-to-top reclaim the slot while the bar is away.
 useEffect(()=>{
  const root=document.documentElement;
  if(visible)delete root.dataset.svStickyCta;
  else root.dataset.svStickyCta='off';
  return()=>{delete root.dataset.svStickyCta;};
 },[visible]);

 function dismiss(e:React.MouseEvent<HTMLButtonElement>){
  // Keyboard dismiss (detail 0): the button is about to go inert, which
  // would drop focus to <body> and restart tabbing from the top. Hand
  // focus to back-to-top (visible whenever this bar is) first.
  if(e.detail===0)
   document.querySelector<HTMLElement>('.sv-home .sv-top.show')
    ?.focus({preventScroll:true});
  setDismissed(true);
  try{sessionStorage.setItem(KEY,'1');}catch{}
 }

 return <div className={`${styles.bar} ${visible?styles.show:''}`}
   role="region" aria-label="Get started"
   inert={!visible} aria-hidden={!visible}>
  <Link className={`sv-btn ${styles.btn}`} href={user?'/dashboard':'/signup'}>
   {user?'Open dashboard':'Start free — create my store'}
  </Link>
  <button type="button" className={styles.dismiss} aria-label="Dismiss"
   onClick={dismiss}>×</button>
 </div>;
}
