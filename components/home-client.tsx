'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ScrollSpy} from './scroll-spy';

/** Homepage-only client effects: scroll reveal, counters, tilt/glow, progress. */
export function HomeFx(){
 useEffect(()=>{
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root=document.querySelector<HTMLElement>('.sv-home');
  const els=[...document.querySelectorAll<HTMLElement>('.sv-home [data-reveal]')];
  let io:IntersectionObserver|null=null;
  if('IntersectionObserver' in window&&!reduced){
   root?.classList.add('sv-anim');
   io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){
     (e.target as HTMLElement).classList.add('in');
     io?.unobserve(e.target);}}),{threshold:.12,rootMargin:'0px 0px -12% 0px'});
   els.forEach(el=>io?.observe(el));
  }else{els.forEach(el=>el.classList.add('in'));}
  const bar=document.querySelector<HTMLElement>('.sv-progress');
  // Progress bar: coalesce scroll events to one paint per frame and cache
  // the scrollable height, so scrolling never forces a layout read
  // (scrollHeight) per event. Height re-measured on resize / body resize
  // (late images, expanding sections); progress clamped for overscroll.
  let barRaf=0,maxScroll=1;
  const measure=()=>{const h=document.documentElement;
   maxScroll=Math.max(1,h.scrollHeight-h.clientHeight);};
  const paintBar=()=>{barRaf=0;if(bar)bar.style.transform=
   `scaleX(${Math.min(1,Math.max(0,document.documentElement.scrollTop/maxScroll))})`;};
  const onScroll=()=>{if(!barRaf)barRaf=requestAnimationFrame(paintBar);};
  const onResize=()=>{measure();onScroll();};
  measure();paintBar();
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onResize,{passive:true});
  const ro='ResizeObserver' in window?new ResizeObserver(onResize):null;
  if(ro&&document.body)ro.observe(document.body);
  const fine=window.matchMedia('(hover:hover) and (pointer:fine)').matches;
  let tilted:HTMLElement|null=null,raf=0;
  const reset=()=>{if(tilted){tilted.style.transform='';tilted=null;}};
  const onMove=(e:MouseEvent)=>{
   if(!fine||reduced){reset();return;}
   const t=(e.target as HTMLElement).closest<HTMLElement>('.sv-home [data-tilt]');
   if(tilted&&tilted!==t)reset();
   if(!t||(t.hasAttribute('data-reveal')&&!t.classList.contains('in')))return;
   tilted=t;
   cancelAnimationFrame(raf);
   raf=requestAnimationFrame(()=>{if(tilted!==t)return;
    const r=t.getBoundingClientRect();if(!r.width||!r.height)return;
    const x=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y=Math.min(1,Math.max(0,(e.clientY-r.top)/r.height));
    t.style.setProperty('--mx',`${x*100}%`);t.style.setProperty('--my',`${y*100}%`);
    const s=Math.min(1,420/Math.max(r.width,r.height));
    t.style.transform=`perspective(900px) rotateX(${(0.5-y)*5*s}deg) rotateY(${(x-0.5)*7*s}deg) translateY(-4px)`;});
  };
  if(fine&&!reduced)window.addEventListener('mousemove',onMove,{passive:true});
  document.documentElement.addEventListener('mouseleave',reset);
  window.addEventListener('blur',reset);
  window.addEventListener('scroll',reset,{passive:true});
  return ()=>{root?.classList.remove('sv-anim');io?.disconnect();ro?.disconnect();cancelAnimationFrame(raf);cancelAnimationFrame(barRaf);window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onResize);window.removeEventListener('mousemove',onMove);document.documentElement.removeEventListener('mouseleave',reset);window.removeEventListener('blur',reset);window.removeEventListener('scroll',reset);};
 },[]);
 return <><div className="sv-progress" aria-hidden="true"/>
  <ScrollSpy/></>;
}

export function HomeNav({user}:{user:boolean}){
 const [open,setOpen]=useState(false);
 const navRef=useRef<HTMLElement>(null);
 // Mobile menu must not stay open: close on Escape, outside tap, or
 // resize to desktop width where the burger disappears.
 useEffect(()=>{
  if(!open)return;
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
  const onDown=(e:PointerEvent)=>{
   if(navRef.current&&!navRef.current.contains(e.target as Node))setOpen(false);};
  const onResize=()=>{if(window.innerWidth>900)setOpen(false);};
  document.addEventListener('keydown',onKey);
  document.addEventListener('pointerdown',onDown);
  window.addEventListener('resize',onResize);
  return ()=>{document.removeEventListener('keydown',onKey);
   document.removeEventListener('pointerdown',onDown);
   window.removeEventListener('resize',onResize);};
 },[open]);
 const links:[string,string][]=[['Features','#features'],['Themes','#themes'],['Apps','#apps'],['How','#how'],['Pricing','#pricing'],['FAQ','#faq']];
 return <header className="sv-navwrap" ref={navRef}><div className="sv-nav">
  <Link href="/" className="sv-logo" aria-label="Storvia home"><img src="/logo-96.webp" alt="" width={34} height={34} decoding="async"/><span>Storvia</span></Link>
  <nav className="sv-links" aria-label="Main">{links.map(([l,h])=><a key={h} href={h}>{l}</a>)}
   <Link href="/docs">Developers</Link><Link href="/blog">Blog</Link></nav>
  <div className="sv-navcta">
   {user?<Link className="sv-btn" href="/dashboard">Dashboard</Link>
    :<><Link className="sv-btn ghost" href="/login">Login</Link>
      <Link className="sv-btn" href="/signup">Start free month</Link></>}
   <button type="button" className="sv-burger" aria-expanded={open}
    aria-controls="sv-mobile-menu" aria-label={open?'Close menu':'Open menu'}
    onClick={()=>setOpen(!open)}>{open?'✕':'☰'}</button>
  </div>
  {open&&<nav className="sv-mobile" id="sv-mobile-menu" aria-label="Mobile">
   {links.map(([l,h])=><a key={h} href={h} onClick={()=>setOpen(false)}>{l}</a>)}
   <Link href="/docs" onClick={()=>setOpen(false)}>Developers</Link><Link href="/blog" onClick={()=>setOpen(false)}>Blog</Link>
   {!user&&<Link href="/login" onClick={()=>setOpen(false)}>Login</Link>}
   <Link className="sv-btn" href={user?'/dashboard':'/signup'} onClick={()=>setOpen(false)}>{user?'Dashboard':'Start free month'}</Link>
  </nav>}
 </div></header>;
}

export type HomePlan={slug?:string;name:string;price:number;items:string[];hot:boolean};
