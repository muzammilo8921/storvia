'use client';
import {useEffect,useRef,useState,type KeyboardEvent as ReactKeyboardEvent} from 'react';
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

export type HomeTheme={key:string;name:string;desc:string;img:string;accent:string};
const optSrcSet=(src:string)=>[384,640,828,1080]
 .map(w=>`/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(', ');
export function ThemeShowcase({themes,user}:{themes:HomeTheme[];user:boolean}){
 const [i,setI]=useState(0);const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');const t=themes[i]||themes[0];
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 if(!t)return null;
 const onTabKey=(e:ReactKeyboardEvent,j:number)=>{
  const last=themes.length-1;let n:number|null=null;
  if(e.key==='ArrowRight')n=j===last?0:j+1;
  else if(e.key==='ArrowLeft')n=j===0?last:j-1;
  else if(e.key==='Home')n=0;
  else if(e.key==='End')n=last;
  if(n===null)return;
  e.preventDefault();setI(n);tabRefs.current[n]?.focus();
 };
 return <div className="sv-showcase">
  <div className="sv-showcase-side">
   <p className="sv-showcase-count">{String(i+1).padStart(2,'0')} / {String(themes.length).padStart(2,'0')}</p>
   <h3>{t.name}</h3><p className="sv-showcase-desc">{t.desc}</p>
   <ul className="sv-showcase-feats"><li>Full-page design</li><li>21 sections</li><li>Mobile ready</li><li>Colours &amp; fonts editable</li></ul>
   <div className="sv-theme-tabs" role="tablist" aria-label="Themes">
    {themes.map((x,j)=><button key={x.key} type="button" role="tab" id={`sv-theme-tab-${x.key}`}
     aria-selected={j===i} aria-controls="sv-theme-panel" tabIndex={j===i?0:-1}
     ref={el=>{tabRefs.current[j]=el}}
     className={j===i?'on':''} onClick={()=>setI(j)} onKeyDown={e=>onTabKey(e,j)}>
     <span className="sv-dot" style={{background:x.accent}} aria-hidden="true"/>{x.name}</button>)}
   </div>
   <div className="sv-showcase-actions">
    <Link className="sv-btn" href={user?'/dashboard':`/signup?theme=${encodeURIComponent(t.key)}`}>Use {t.name}</Link>
    <button type="button" className="sv-btn ghost" onClick={()=>setI((i-1+themes.length)%themes.length)} aria-label="Previous theme">←</button>
    <button type="button" className="sv-btn ghost" onClick={()=>setI((i+1)%themes.length)} aria-label="Next theme">→</button>
   </div>
  </div>
  <div className="sv-showcase-main">
   <div className="sv-device" role="group" aria-label="Preview device">
    <button type="button" className={device==='desktop'?'on':''} onClick={()=>setDevice('desktop')}>Desktop</button>
    <button type="button" className={device==='mobile'?'on':''} onClick={()=>setDevice('mobile')}>Mobile</button>
   </div>
   <div className={`sv-browser ${device}`} role="tabpanel" id="sv-theme-panel" aria-labelledby={`sv-theme-tab-${t.key}`}>
    <div className="sv-browser-bar"><span/><span/><span/><em>your-store.storvia</em></div>
    <img key={t.img+device} src={t.img} srcSet={optSrcSet(t.img)} sizes="(max-width:820px) 100vw, 900px"
     alt={`${t.name} theme storefront preview`} width={1280} height={900} loading="lazy" decoding="async"/>
   </div>
   <div className="sv-theme-grid" role="group" aria-label="All themes">
    {themes.map((x,j)=><button key={x.key} type="button"
     className={`sv-theme-card${j===i?' on':''}`} aria-pressed={j===i}
     aria-label={`Preview the ${x.name} theme`} onClick={()=>setI(j)}>
     <img src={x.img} srcSet={optSrcSet(x.img)} sizes="(max-width:640px) 33vw, 300px" alt="" width={1280} height={900} loading="lazy" decoding="async"/>
     <span>{x.name}</span></button>)}
   </div>
  </div>
 </div>;
}

export type HomePlan={slug?:string;name:string;price:number;items:string[];hot:boolean};
