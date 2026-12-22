'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ScrollSpy} from './scroll-spy';

/** Homepage-only client effects: scroll reveal, counters, tilt/glow, progress. */
export function HomeFx(){
 useEffect(()=>{
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const els=[...document.querySelectorAll<HTMLElement>('.sv-home [data-reveal]')];
  let io:IntersectionObserver|null=null;
  if('IntersectionObserver' in window&&!reduced){
   io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){
     (e.target as HTMLElement).classList.add('in');
     io?.unobserve(e.target);}}),{threshold:.12,rootMargin:'0px 0px -6% 0px'});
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
  window.addEventListener('mousemove',onMove,{passive:true});
  document.documentElement.addEventListener('mouseleave',reset);
  window.addEventListener('blur',reset);
  window.addEventListener('scroll',reset,{passive:true});
  return ()=>{io?.disconnect();ro?.disconnect();cancelAnimationFrame(raf);cancelAnimationFrame(barRaf);window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onResize);window.removeEventListener('mousemove',onMove);document.documentElement.removeEventListener('mouseleave',reset);window.removeEventListener('blur',reset);window.removeEventListener('scroll',reset);};
 },[]);
 return <><div className="sv-progress" aria-hidden="true"/>
  <ScrollSpy/></>;
}

export function HomeNav({user}:{user:boolean}){
 const [open,setOpen]=useState(false);
 const links:[string,string][]=[['Features','#features'],['Themes','#themes'],['Apps','#apps'],['How','#how'],['Pricing','#pricing'],['FAQ','#faq']];
 return <header className="sv-navwrap"><div className="sv-nav">
  <Link href="/" className="sv-logo" aria-label="Storvia home"><img src="/logo.webp" alt=""/><span>Storvia</span></Link>
  <nav className="sv-links" aria-label="Main">{links.map(([l,h])=><a key={h} href={h}>{l}</a>)}
   <Link href="/docs">Developers</Link><Link href="/blog">Blog</Link></nav>
  <div className="sv-navcta">
   {user?<Link className="sv-btn" href="/dashboard">Dashboard</Link>
    :<><Link className="sv-btn ghost" href="/login">Login</Link>
      <Link className="sv-btn" href="/signup">Start free</Link></>}
   <button type="button" className="sv-burger" aria-expanded={open} aria-label="Menu"
    onClick={()=>setOpen(!open)}>{open?'✕':'☰'}</button>
  </div>
  {open&&<nav className="sv-mobile" aria-label="Mobile">
   {links.map(([l,h])=><a key={h} href={h} onClick={()=>setOpen(false)}>{l}</a>)}
   <Link href="/docs" onClick={()=>setOpen(false)}>Developers</Link><Link href="/blog" onClick={()=>setOpen(false)}>Blog</Link>
   {!user&&<Link href="/login" onClick={()=>setOpen(false)}>Login</Link>}
   <Link className="sv-btn" href={user?'/dashboard':'/signup'} onClick={()=>setOpen(false)}>{user?'Dashboard':'Start free'}</Link>
  </nav>}
 </div></header>;
}

export type HomeTheme={key:string;name:string;desc:string;img:string;accent:string};
export function ThemeShowcase({themes,user}:{themes:HomeTheme[];user:boolean}){
 const [i,setI]=useState(0);const t=themes[i]||themes[0];
 if(!t)return null;
 return <div className="sv-themebox">
  <div className="sv-theme-tabs" role="tablist" aria-label="Themes">
   {themes.map((x,j)=><button key={x.key} type="button" role="tab" aria-selected={j===i}
    className={j===i?'on':''} onClick={()=>setI(j)}>
    <span className="sv-dot" style={{background:x.accent}} aria-hidden="true"/>{x.name}</button>)}
  </div>
  <div className="sv-theme-preview" data-tilt>
   <img key={t.img} src={t.img} alt={`${t.name} theme storefront preview`} loading="lazy"/>
   <div className="sv-theme-cap"><div><b>{t.name}</b><p>{t.desc}</p></div>
    <Link className="sv-btn small" href={user?'/dashboard':'/signup'}>Use {t.name}</Link></div>
  </div>
 </div>;
}

export type HomePlan={name:string;price:number;items:string[];hot:boolean};
export function Pricing({plans,user}:{plans:HomePlan[];user:boolean}){
 const [yearly,setYearly]=useState(false);
 const fmt=(n:number)=>`Rs ${n.toLocaleString()}`;
 return <>
  <div className="sv-toggle" role="group" aria-label="Billing period">
   <button type="button" className={!yearly?'on':''} aria-pressed={!yearly} onClick={()=>setYearly(false)}>Monthly</button>
   <button type="button" className={yearly?'on':''} aria-pressed={yearly} onClick={()=>setYearly(true)}>Yearly</button>
  </div>
  <div className="sv-plans">{plans.map(p=>{
   const amount=p.price===0?0:(yearly?p.price*12:p.price);
   return <article key={p.name} className={`sv-plan${p.hot?' hot':''}`} data-reveal data-tilt>
    {p.hot&&<span className="sv-pop">Most loved</span>}
    <h3>{p.name}</h3>
    <div className="sv-price">{p.price===0?'Free':fmt(amount)}
     {p.price>0&&<small>/{yearly?'year':'month'}</small>}</div>
    <p className="sv-plan-note">{p.price===0?'Free forever. Start selling today.':yearly?`${fmt(p.price)}/month, billed yearly.`:'Per month. Upgrade when you grow.'}</p>
    <ul>{p.items.map(x=><li key={x}><span aria-hidden="true">✓</span>{x}</li>)}</ul>
    <Link className={`sv-btn${p.hot?'':' ghost'}`} href={user?'/dashboard':'/signup'}>
     {p.price===0?'Start free':`Choose ${p.name}`}</Link>
   </article>;})}
  </div>
  <div className="sv-compare" data-reveal>
   <table><thead><tr><th>Compare</th>{plans.map(p=><th key={p.name}>{p.name}</th>)}</tr></thead>
   <tbody>{[...new Set(plans.flatMap(p=>p.items))].map(f=><tr key={f}><td>{f}</td>
    {plans.map(p=><td key={p.name} aria-label={p.items.includes(f)?'Included':'Not included'}>
     {p.items.includes(f)?<span className="sv-yes">✓</span>:<span className="sv-no">—</span>}</td>)}</tr>)}
   </tbody></table>
  </div>
  <p className="sv-micro">Prices in PKR, from our live plans. Questions about a plan? <Link href="/support">Talk to us</Link>.</p>
 </>;
}
