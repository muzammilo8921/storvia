'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ScrollSpy} from './scroll-spy';
import {Icon} from './ui';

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
  // Shared section link (/#pricing from WhatsApp): land on the section
  // at once. scroll-behavior:smooth otherwise glides the whole 12k px
  // page past still-hidden reveal sections — a blank cream screen.
  /* Anchor landing was unstable: one jump at hydration, then lazy
     theme/step images + fonts expanded sections above the target
     and pushed it away — /#faq on a phone landed on Features,
     /#pricing below the fold, /#features mid-section. Re-align a
     few times while layout settles; any real user scroll cancels.
     scrollTo with the 88px nav offset (scrollIntoView stacked
     scroll-padding + scroll-margin). */
  let hashTimers:number[]=[];
  const cancelHash=()=>{hashTimers.forEach(t=>clearTimeout(t));hashTimers=[];};
  /* Same-document hash change (nav FAQ/Pricing tap) never re-ran
     this effect: the browser smooth-glided 12k px and a screenshot
     / fast tap landed on the wrong section (/#faq showed
     Features). Align on hashchange too, instantly. */
  const alignHash=()=>{
   cancelHash();
   if(location.hash.length<=1)return;
   const align=()=>{
    const target=document.getElementById(location.hash.slice(1));
    if(!target)return;
    const top=target.getBoundingClientRect().top+window.scrollY-88;
    /* behavior:'auto' follows CSS scroll-behavior:smooth — the
       12k px glide restarted on every re-align and never landed.
       Force instant for the jump, then restore. */
    if(Math.abs(window.scrollY-top)>8){
     const de=document.documentElement;const prev=de.style.scrollBehavior;
     de.style.scrollBehavior='auto';window.scrollTo({top,behavior:'auto'});
     de.style.scrollBehavior=prev;
    }
   };
   align();
   hashTimers=[120,400,900,1800].map(ms=>window.setTimeout(align,ms));
   window.addEventListener('wheel',cancelHash,{passive:true,once:true});
   window.addEventListener('touchmove',cancelHash,{passive:true,once:true});
   window.addEventListener('keydown',cancelHash,{once:true});
  };
  alignHash();
  window.addEventListener('load',alignHash,{once:true});
  window.addEventListener('hashchange',alignHash);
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
  return ()=>{cancelHash();window.removeEventListener('hashchange',alignHash);root?.classList.remove('sv-anim');io?.disconnect();ro?.disconnect();cancelAnimationFrame(raf);cancelAnimationFrame(barRaf);window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onResize);window.removeEventListener('mousemove',onMove);document.documentElement.removeEventListener('mouseleave',reset);window.removeEventListener('blur',reset);window.removeEventListener('scroll',reset);};
 },[]);
 return <><div className="sv-progress" aria-hidden="true"/>
  <ScrollSpy/></>;
}

/* Signed-in state for static/ISR public pages: first paint stays
   auth-free (no DB wait), then one shared /api/auth/me check swaps
   Start-free CTAs to Dashboard for a signed-in seller. The prop is
   only the initial paint value. One fetch per page load, shared by
   nav/hero/pricing/themes/footer. */
let signedInPromise:Promise<boolean>|null=null;
export function useSignedIn(initial=false){
 const [signedIn,setSignedIn]=useState(initial);
 useEffect(()=>{
  if(initial)return;
  signedInPromise??=fetch('/api/auth/me',{credentials:'same-origin'})
   .then(r=>r.ok).catch(()=>false);
  let live=true;
  signedInPromise.then(v=>{if(live&&v)setSignedIn(true);});
  return ()=>{live=false;};
 },[initial]);
 return signedIn;
}

/** Primary public CTA: Start free month, or Dashboard when signed in.
    `plan` keeps the pricing choice (signup?plan=…) for guests. */
export function HomeCta({plan,className='sv-btn',label}:
 {plan?:string;className?:string;label?:string}){
 const signedIn=useSignedIn();
 if(signedIn)return <Link className={className} href="/dashboard">
  Open dashboard <span aria-hidden="true">→</span></Link>;
 return <Link className={className}
  href={plan?`/signup?plan=${plan}`:'/signup'}>
  {label??'Start free month'} <span aria-hidden="true">→</span></Link>;
}

export function HomeNav({user:initialUser,base='',hideCta=false}:{user:boolean;base?:string;hideCta?:boolean}){
 const user=useSignedIn(initialUser);
 const [open,setOpen]=useState(false);
 const [scrolled,setScrolled]=useState(false);
 // Opaque pill once scrolled: page content must not bleed through.
 useEffect(()=>{
  let raf=0;
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(()=>{
   raf=0;setScrolled(window.scrollY>8);});};
  onScroll();
  window.addEventListener('scroll',onScroll,{passive:true});
  return ()=>{cancelAnimationFrame(raf);
   window.removeEventListener('scroll',onScroll);};
 },[]);
 const navRef=useRef<HTMLElement>(null);
 const burgerRef=useRef<HTMLButtonElement>(null);
 // Mobile menu must not stay open: close on Escape, outside tap, or
 // resize to desktop width where the burger disappears.
 useEffect(()=>{
  if(!open)return;
  // Escape unmounts the focused menu link; return focus to the burger
  // (accessibility page promises "Escape closes, focus returns").
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);burgerRef.current?.focus();}};
  const onDown=(e:PointerEvent)=>{
   if(navRef.current&&!navRef.current.contains(e.target as Node))setOpen(false);};
  const onResize=()=>{if(window.innerWidth>767)setOpen(false);};
  document.addEventListener('keydown',onKey);
  document.addEventListener('pointerdown',onDown);
  window.addEventListener('resize',onResize);
  return ()=>{document.removeEventListener('keydown',onKey);
   document.removeEventListener('pointerdown',onDown);
   window.removeEventListener('resize',onResize);};
 },[open]);
 const links:[string,string][]=[['Features','#features'],['Themes','#themes'],['Apps','#apps'],['How it works','#how'],['Pricing','#pricing'],['FAQ','#faq']]
  .map(([l,h])=>[l,`${base}${h}`] as [string,string]);
 return <header className={`sv-navwrap${scrolled?' is-scrolled':''}${hideCta?' cta-on-scroll':''}`} ref={navRef}><div className="sv-nav">
  <Link href="/" className="sv-logo" aria-label="Storvia home"><img src="/logo-96.webp" alt="" width={34} height={34} decoding="async" fetchPriority="high"/><span className="sv-wordmark">Storvia</span></Link>
  <nav className="sv-links" aria-label="Main">{links.map(([l,h])=><a key={h} href={h}>{l}</a>)}
   </nav>
  <div className="sv-navcta">
   {user?<Link className="sv-btn sv-nav-auth" href="/dashboard">Dashboard</Link>
    :<><Link className="sv-btn ghost sv-nav-auth" href="/login">Login</Link>
      <Link className="sv-btn sv-nav-start" href="/signup">Start free month</Link></>}
   <button type="button" ref={burgerRef} className="sv-burger" aria-expanded={open}
    aria-controls="sv-mobile-menu" aria-label={open?'Close menu':'Open menu'}
    onClick={()=>setOpen(!open)}>{open?'✕':'☰'}</button>
  </div>
  {open&&<nav className="sv-mobile" id="sv-mobile-menu" aria-label="Mobile">
   {links.map(([l,h])=><a key={h} href={h} onClick={()=>setOpen(false)}>{l}</a>)}
   
   {/* Login/Dashboard already sits as a pill in the header row —
       the menu keeps only the links + Start free (guest), no repeat. */}
   {!user&&<Link className="sv-btn" href="/signup" onClick={()=>setOpen(false)}>Start free month</Link>}
  </nav>}
 </div></header>;
}

export type HomeApp={key:string;name:string;desc:string;icon:string;category:string};

/** Public apps: real catalog only (10 apps, name + one line each). */
/** Search + category filter in ONE row (even at 10 apps a first-time
    visitor should find e.g. WhatsApp without scanning every card).
    Word-wise match on name/desc/category; count announced politely. */
export function HomeApps({apps}:{apps:HomeApp[]}){
 const [q,setQ]=useState('');const [cat,setCat]=useState('All');
 const cats=['All',...new Set(apps.map(a=>a.category))];
 const words=q.trim().toLowerCase().split(/\s+/).filter(w=>w&&!['ho','gaya','ki','ka','ke','se','hai','hain','kar','karo','wala','wali','walo','walay','ko','mein','me','par','bhi','karna','lagana','lagani','lagao','order','dena','ek','kya','kaise','mujhe','chahiye','aur','ya','banda','hone','to','nahi','nahin','sirf','abhi','phir','lo','le','do','app','apps'].includes(w));
 const searchRef=useRef<HTMLInputElement>(null);
 // Typed before hydration (slow phone): keep the query, like support
 // search — a controlled input otherwise resets it to '' and shows
 // all 10 apps as if the search matched everything.
 useEffect(()=>{const v=searchRef.current?.value;if(v)setQ(v);},[]);
 // Roman Urdu words a first-time seller types (bachat, pasand, muft…)
 // expand to the app words that really exist; no match stays honest
 // (tohfa/kapray have no app here, so they still show the empty line).
 const alias:Record<string,string[]>={bachat:['countdown'],saste:['countdown'],
  sasta:['countdown'],pasand:['favourite','wishlist'],pasandeeda:['favourite','wishlist'],
  muft:['free'],sitara:['star','rating'],khatam:['stock','countdown'],jaldi:['sticky','buy'],
  waqt:['countdown'],chat:['whatsapp'],points:['loyalty'],
  raaye:['reviews'],tara:['star'],dil:['favourite','wishlist'],inaam:['loyalty','points'],
  yaad:['recently','recover'],paigham:['whatsapp','message'],wafadar:['loyalty'],
  gahak:['reviews','favourite','points'],delivery:['shipping'],
  sale:['countdown'],timer:['countdown'],ghanti:['notify','stock'],chor:['recover','abandoned'],
  adhura:['abandoned','recover'],rabta:['whatsapp'],pasandida:['favourite','wishlist'],
  khareedo:['buy','quick'],khareedna:['buy','quick'],number:['whatsapp'],
  sitare:['star','rating'],pehle:['recently'],dekha:['recently','viewed'],
  batao:['notify'],neeche:['sticky'],button:['sticky','buy'],
  message:['whatsapp'],bhejo:['whatsapp','email'],
  // next26: offer/bhejna/khabar/bharosa/upar/chipka/raye/click were 0 of 10
  offer:['countdown'],bhejna:['email','whatsapp'],
  khabar:['notify','announcement'],khbar:['notify','announcement'],
  bharosa:['star','ratings'],upar:['bar','banner'],chipka:['sticky'],
  raye:['ratings'],click:['cart'],
  // next27: dobara/haale dekha, ginti timer, cart yaad dilao were 0 of 10
  dobara:['recently','viewed'],haale:['recently','viewed'],
  ginti:['countdown'],dilao:['recover','notify'],
  // next28: aur/ya/wali/walo/banda/hone glue + list/adhoora/kehta/aye were 0 of 10
  adhoora:['abandoned','recover'],kehta:['reviews','ratings'],kehte:['reviews','ratings'],
  aye:['notify','stock'],list:['wishlist','favourite'],mail:['email'],
  // next30: tabsara (review) was 0 of 10
  tabsara:['reviews','ratings'],tabsaray:['reviews','ratings'],
  wafadari:['loyalty'],khareed:['buy','quick'],tez:['quick','sticky'],
  // next39: baat = talk on WhatsApp (gahak alone pulled 4 apps)
  baat:['whatsapp','message'],
  // next40: dekhi (seen) = recently viewed
  dekhi:['recently','viewed']};
 const inCat=apps.filter(a=>cat==='All'||a.category===cat);
 const scored=inCat.map(a=>{const t=`${a.name} ${a.desc} ${a.category}`.toLowerCase();
  // next39: "khatam cheez ki khabar do" tied Countdown (khatam+khabar)
  // with Back in Stock — sold-out + tell-me is the stock alert.
  const boost=(a.key==='backinstock'&&words.includes('khatam')&&words.includes('khabar')?2:0)
   // next40: inaam (reward) names Loyalty; number/khareed pulled WhatsApp/Sticky
   +(a.key==='loyalty'&&words.includes('inaam')?2:0)
   // next41: "points har khareed" also pulled Sticky via khareed->buy
   +(a.key==='loyalty'&&words.includes('points')?2:0)
   // next42: "whatsapp par sawal jawab gahak" tied 4 apps via gahak
   +(a.key==='whatsapp'&&words.includes('whatsapp')?2:0);
  return {a,n:boost+words.filter(w=>(w!=='sale'&&t.includes(w))||(alias[w]??[]).some(x=>t.includes(x))).length}});
 // All-word hits win; otherwise best partial ("email ya whatsapp",
 // "chat button neeche" name two features — was 0 of 10). No word
 // matching at all stays an honest empty line.
 // next32: a word naming a thing no app does (excel/csv/barcode/qr/
 // warranty; next33 sort/filter/compare/guest/wholesale) must not
 // partial-match an unrelated app ("excel list"
 // showed Wishlist via the list alias) — honest empty instead.
 const noApp=words.some(w=>['excel','csv','spreadsheet','barcode','warranty','qr','sort','filter','compare','guest','mehman','wholesale','thok',
  // next34: no discount app (dashboard feature) — "purana gahak
  // discount" showed Reviews/Wishlist/Loyalty; khabar bhejna is the
  // newsletter, no app — showed Announcement + Back in Stock.
  // next41: qarz (credit) / call have no app — gahak alias showed 3
  'discount','video','chart','chhoot','zoom','udhar','qarz','call',
  // next42: sms/location/gift-card via gahak, stock-ginne, invoice-email
  'sms','location','invoice','ginne','gift'].includes(w))
  ||(words.includes('khabar')&&words.some(w=>['bhejne','bhejna','bhejo'].includes(w))
   // next40: "stock aate hi khabar bhejo" is the stock alert, not newsletter
   &&!words.some(w=>['stock','khatam'].includes(w)));
 const best=scored.reduce((m,x)=>Math.max(m,x.n),0);
 const visible=(!words.length?inCat:!noApp&&best?scored.filter(x=>x.n===best).map(x=>x.a):[]);
 return <>
  <div className="sv-apps-tools">
   <input ref={searchRef} type="search" value={q} onChange={e=>setQ(e.target.value)}
    placeholder="Search apps…" aria-label="Search apps" autoComplete="off"/>
   <select value={cat} onChange={e=>setCat(e.target.value)} aria-label="Filter apps by category">
    {cats.map(c=><option key={c} value={c}>{c}</option>)}
   </select>
  </div>
  <p className="sv-apps-count" role="status">
   {/* Section sub already says "Included in every plan" — count only. */}
   {visible.length===apps.length?`${apps.length} apps`:`${visible.length} of ${apps.length} apps`}</p>
  {visible.length?<div className="sv-appgrid">
   {visible.map(a=><article className="sv-appcard" key={a.key}>
    <span className="sv-appico" aria-hidden="true"><Icon name={a.icon} size={20}/></span>
    <span className="sv-apptext"><b>{a.name}</b><small>{a.desc}</small></span>
   </article>)}
  </div>:<p className="sv-apps-empty">No app matches. <button type="button"
    className="sv-apps-clear" onClick={()=>{setQ('');setCat('All');searchRef.current?.focus()}}>Show all apps</button></p>}
 </>;
}

export type HomePlan={slug?:string;name:string;price:number;items:string[];hot:boolean};
