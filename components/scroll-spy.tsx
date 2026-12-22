'use client';
import {useEffect} from 'react';

/**
 * Scrollspy for the homepage glass nav: as the reader scrolls, the nav link
 * for the section currently under the reading line gets `.sv-spy-on` +
 * `aria-current="true"` (desktop `.sv-links` and the mobile menu alike, so
 * opening the menu mid-page shows where you are). Pure DOM class toggling —
 * no React state, no re-render on scroll; work is rAF-throttled and the
 * listener is passive. Sections are discovered from the nav's own hash
 * links, so adding a nav link needs no change here. Above the first section
 * (hero) nothing is highlighted.
 */
export function ScrollSpy(){
 useEffect(()=>{
  const navLinks=()=>[...document.querySelectorAll<HTMLAnchorElement>(
   '.sv-home .sv-links a[href^="#"],.sv-home .sv-mobile a[href^="#"]')];
  // Mobile menu links only exist while the menu is open, so ids come from
  // the always-rendered desktop links and apply() re-queries live nodes.
  const ids=[...new Set(navLinks().map(a=>a.hash.slice(1)).filter(Boolean))];
  const sections=ids
   .map(id=>document.getElementById(id))
   .filter((el):el is HTMLElement=>!!el)
   .sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);
  if(!sections.length)return;
  let current='';
  let raf=0;
  const apply=(id:string)=>{
   if(id===current)return;
   current=id;
   for(const a of navLinks()){
    const on=a.hash===`#${id}`&&id!=='';
    a.classList.toggle('sv-spy-on',on);
    if(on)a.setAttribute('aria-current','true');
    else a.removeAttribute('aria-current');
   }
  };
  const update=()=>{
   raf=0;
   // Reading line a little above mid-viewport, clear of the sticky pill nav.
   const line=window.scrollY+Math.min(window.innerHeight*0.42,window.innerHeight-120);
   let active='';
   for(const s of sections){
    const top=s.getBoundingClientRect().top+window.scrollY;
    if(top<=line)active=s.id;else break;
   }
   // Past the last linked section (stories/guides/newsletter/footer) the
   // highlight would otherwise stick on FAQ forever — clear it once the
   // last section's bottom has scrolled above the reading line.
   const last=sections[sections.length-1];
   if(active===last.id&&last.getBoundingClientRect().bottom<window.innerHeight*0.42)active='';
   apply(active);
  };
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(update);};
  update();
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onScroll,{passive:true});
  // Opening the mobile menu mounts fresh links — repaint the highlight.
  const onClick=()=>requestAnimationFrame(()=>{const id=current;current='\0';apply(id);});
  document.addEventListener('click',onClick,{passive:true});
  return ()=>{
   cancelAnimationFrame(raf);
   window.removeEventListener('scroll',onScroll);
   window.removeEventListener('resize',onScroll);
   document.removeEventListener('click',onClick);
   for(const a of navLinks()){a.classList.remove('sv-spy-on');a.removeAttribute('aria-current');}
  };
 },[]);
 return null;
}
