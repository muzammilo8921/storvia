'use client';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {Icon} from '@/components/ui';
import {LogoutButton} from '@/components/forms';
import {PanelMobileNav,type PanelNavItem} from '@/components/panel-mobile-nav';
import {matchesSettingsQuery} from '@/lib/settings-search';

type Item={href:string;label:string;icon:string;badge?:number;badgeLabel?:string;alert?:boolean;exact?:boolean};
type Group={title:string;items:Item[]};

export function OwnerSidebar({email:rawEmail,counts:rawCounts}:{email:string;counts:{users:number;stores:number;subscribers:number;pendingOrders?:number;openTickets?:number;pendingPayments?:number}}){
 const email=typeof rawEmail==='string'?rawEmail:'';
 const counts=(rawCounts&&typeof rawCounts==='object'?rawCounts:{}) as typeof rawCounts; // counts:null crashed the rail (next85)
 const pathname=usePathname()||'/owner';
 const router=useRouter();
 const [collapsed,setCollapsed]=useState(false);
 const [query,setQuery]=useState('');
 const searchRef=useRef<HTMLInputElement>(null);
 const wantFocus=useRef(false);
 const [scrolled,setScrolled]=useState(false);
 const asideRef=useRef<HTMLElement|null>(null);
 // dec29-next53: Roman/job words + token match (was English substring
 // only: "paisa" found nothing); corrupt counts never render as badges.
 const KEYWORDS:Record<string,string>={
  '/owner':'home dashboard overview',
  '/owner/analytics':'report bikri sales graph',
  '/owner/revenue':'paisa kamai revenue hisab',
  '/owner/users':'log users seller grahak account',
  '/owner/stores':'dukaan stores shops',
  '/owner/orders':'order parcel halat',
  '/owner/products':'saman products cheezein',
  '/owner/plans':'plan price rate mahina package',
  '/owner/billing':'paisa billing payment card invoice plan',
  '/owner/apps':'apps catalogue tools',
  '/owner/themes':'themes design rang',
  '/owner/announcements':'announcement elaan khabar banner',
  '/owner/blog':'blog mazmoon likhna',
  '/owner/subscribers':'newsletter email list log',
  '/owner/campaigns':'campaign email bhejna marketing',
  '/owner/support':'support madad ticket masla help',
  '/owner/activity':'activity log kis ne kya kiya',
  '/owner/settings':'settings otp code password email stripe',
 };
 const cleanCount=(n?:number)=>typeof n==='number'&&Number.isFinite(n)&&n>0?Math.floor(n):0;
 const fmt=(n:number)=>n>=999500?`${Math.min(999,Math.max(1,Math.round(n/1000000)))}M`
  :n>=1000?`${(n/1000).toFixed(n>=10000?0:1).replace(/\.0$/,'')}k`:String(n); // 1e21 badge wall (next85)
 useEffect(()=>{try{setCollapsed(localStorage.getItem('storvia-owner-sidebar')==='collapsed')}catch{}},[]);
 const toggle=()=>{setQuery('');setCollapsed(c=>{try{localStorage.setItem('storvia-owner-sidebar',c?'open':'collapsed')}catch{};return !c})};
 useEffect(()=>{setQuery('')},[pathname]); // a stale filter would hide the new page's own pill
 // '/' jumps to the page filter (expanding the rail first); Esc clears it.
 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   const t=e.target as HTMLElement|null;
   const typing=!!t&&(/INPUT|TEXTAREA|SELECT/.test(t.tagName)||t.isContentEditable);
   if(e.key==='/'&&!typing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing
    &&!window.matchMedia('(max-width:820px)').matches // hidden sidebar: '/' only ate the key
    &&!document.querySelector('[aria-modal="true"],.sv-select-menu')){ // dialog/menu owns keyboard
    e.preventDefault();
    if(collapsed){wantFocus.current=true;setCollapsed(false);
     try{localStorage.setItem('storvia-owner-sidebar','open')}catch{}}
    else searchRef.current?.focus();
   }
   if(e.key==='Escape'&&document.activeElement===searchRef.current){setQuery('');searchRef.current?.blur()}
  };
  window.addEventListener('keydown',onKey);return ()=>window.removeEventListener('keydown',onKey);
 },[collapsed]);
 useEffect(()=>{if(!collapsed&&wantFocus.current){wantFocus.current=false;searchRef.current?.focus()}},[collapsed]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;
   if(e.key==='['&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing&&t&&!/INPUT|TEXTAREA|SELECT/.test(t.tagName)&&!t.isContentEditable
    &&!window.matchMedia('(max-width:820px)').matches
    &&!document.querySelector('[aria-modal="true"],.sv-select-menu'))toggle()};
  window.addEventListener('keydown',onKey);return ()=>window.removeEventListener('keydown',onKey)},[]);
 useEffect(()=>{if(window.innerWidth<=820)asideRef.current?.querySelector('.osb-active')
   ?.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'})},[pathname]);
 const allGroups:Group[]=[
  {title:'Platform',items:[
   {href:'/owner',label:'Home',icon:'layers',exact:true},
   {href:'/owner/analytics',label:'Analytics',icon:'chart'},
   {href:'/owner/revenue',label:'Revenue',icon:'gift'},
   {href:'/owner/users',label:'Users',icon:'users',badge:counts.users},
   {href:'/owner/stores',label:'Stores',icon:'box',badge:counts.stores},
   {href:'/owner/orders',label:'Orders',icon:'cart',badge:counts.pendingOrders,alert:true,badgeLabel:'unfulfilled orders'},
   {href:'/owner/products',label:'Products',icon:'box'},
  ]},
  {title:'Business',items:[
   {href:'/owner/plans',label:'Plans',icon:'tag'},
   {href:'/owner/billing',label:'Billing',icon:'gift',badge:counts.pendingPayments,alert:true,badgeLabel:'pending plan payments'},
   {href:'/owner/apps',label:'Apps catalogue',icon:'zap'},
   {href:'/owner/themes',label:'Themes catalogue',icon:'palette'},
   {href:'/owner/announcements',label:'Announcements',icon:'star'},
   {href:'/owner/blog',label:'Blog',icon:'file'},
   {href:'/owner/subscribers',label:'Newsletter',icon:'mail',badge:counts.subscribers},
   {href:'/owner/campaigns',label:'Campaigns',icon:'zap'},
   {href:'/owner/support',label:'Support',icon:'shield',badge:counts.openTickets,alert:true,badgeLabel:'open support tickets'},
  ]},
  {title:'System',items:[
   {href:'/owner/activity',label:'Activity',icon:'file'},
   {href:'/owner/settings',label:'Settings',icon:'gear'},
  ]},
 ];
 const q=query.trim().toLowerCase();
 const groups=q?allGroups.map(g=>({...g,items:g.items.filter(i=>
   matchesSettingsQuery(g.title+' '+i.label+' '+(KEYWORDS[i.href]||''),q))})).filter(g=>g.items.length):allGroups;
 const firstMatch=q?groups[0]?.items[0]:undefined;
 const matchCount=q?groups.reduce((n,g)=>n+g.items.length,0):0;
 const isActive=(i:Item)=>i.exact?pathname===i.href:pathname===i.href||pathname.startsWith(i.href+'/');
 // Owner daily jobs on mobile: stores, plan money, tickets — not the
 // seller-like Orders/Products/Apps (those stay in More, badges kept).
 const primary:PanelNavItem[]=[
  {href:'/owner',label:'Home',icon:'layers',exact:true},
  {href:'/owner/stores',label:'Stores',icon:'box'},
  {href:'/owner/billing',label:'Billing',icon:'gift',badge:counts.pendingPayments,badgeLabel:'pending plan payments'},
  {href:'/owner/support',label:'Support',icon:'shield',badge:counts.openTickets,badgeLabel:'open support tickets'}];
 const primaryHrefs=new Set(primary.map(i=>i.href));
 const moreGroups=allGroups.map(g=>({title:g.title,
  items:g.items.filter(i=>!primaryHrefs.has(i.href)).map(i=>({href:i.href,
   label:i.label.replace(' catalogue',''),icon:i.icon,
   badge:i.alert&&i.badge?i.badge:undefined,badgeLabel:i.badgeLabel}))}))
  .filter(g=>g.items.length);
 return <><PanelMobileNav primary={primary} moreGroups={moreGroups} moreTitle="Owner panel">
   <Link href="/"><Icon name="globe" size={18}/>View site</Link>
   <LogoutButton/>
  </PanelMobileNav>
  <aside ref={asideRef} onScroll={e=>setScrolled(e.currentTarget.scrollTop>8)}
   className={`osb${collapsed?' osb-collapsed':''}${scrolled?' osb-scrolled':''}`} aria-label="Owner portal">
  <style>{`
   .dash:has(.osb){transition:grid-template-columns .38s cubic-bezier(.22,1,.36,1);grid-template-columns:264px 1fr;background:radial-gradient(900px 520px at 8% -10%,rgba(190,242,100,.38),transparent 60%),radial-gradient(820px 520px at 100% 0%,rgba(254,215,170,.42),transparent 58%),linear-gradient(160deg,#fffdf5,#f7fbef 55%,#fdf6ec)}
   .dash:has(.osb-collapsed){grid-template-columns:82px 1fr}
   .osb{position:sticky;top:14px;height:calc(100vh - 28px);margin:14px 0 14px 14px;overflow-y:auto;overflow-x:hidden;padding:20px 14px;color:#1c2a12;border-radius:26px;
    background:linear-gradient(165deg,rgba(255,255,255,.86),rgba(255,255,255,.62));
    backdrop-filter:blur(20px) saturate(1.25);-webkit-backdrop-filter:blur(20px) saturate(1.25);
    border:1px solid rgba(255,255,255,.92);box-shadow:0 24px 55px rgba(101,163,13,.16),inset 0 1px 0 rgba(255,255,255,.95);z-index:20;transition:padding .38s cubic-bezier(.22,1,.36,1),box-shadow .3s;scrollbar-width:thin;scrollbar-color:rgba(132,204,22,.45) transparent}
   .osb .osb-logo{display:flex;align-items:center;min-height:44px;gap:10px;color:#16240d;font-weight:800;font-size:20px;padding:4px 8px}
   .osb .osb-logo img{width:34px;height:34px;border-radius:9px;flex:none}
   .osb-badge-owner{margin:14px 2px 4px;padding:12px 14px;border-radius:18px;background:linear-gradient(135deg,#ede9fe,#f5f3ff);
    border:1px solid #c4b5fd;box-shadow:inset 0 1px 0 #fff,0 8px 20px rgba(124,58,237,.14)}
   .osb-badge-owner b{color:#5b21b6;font-size:11px;letter-spacing:.14em}
   .osb-badge-owner span{display:block;color:#5b6b4a;font-size:12.5px;margin-top:3px;word-break:break-all}
   .osb-search{width:100%;margin:12px 0 2px;padding:10px 14px;border-radius:999px;font:inherit;font-size:13.5px;
    color:#1c2a12;background:rgba(255,255,255,.78);border:1px solid rgba(190,242,100,.85);outline:none;box-sizing:border-box}
   .osb-search::placeholder{color:#8a9a76}
   .osb-search:focus{border-color:#84cc16;box-shadow:0 0 0 3px rgba(163,230,53,.35)}
   .osb-search-hint{margin:7px 12px 0;font-size:12px;color:#5b6b4a}
   .osb-search-hint b{color:#365314}
   .osb-search-hint kbd{font:inherit;font-size:11px;background:rgba(255,255,255,.9);
    border:1px solid rgba(190,242,100,.95);border-bottom-width:2px;border-radius:5px;padding:0 5px}
   .osb nav a.osb-first{outline:1.5px dashed #84cc16;outline-offset:-1.5px}
   .osb-empty{margin:14px 12px;color:#7d8f66;font-size:13px}
   .osb h4{margin:18px 12px 6px;font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#7d8f66;font-weight:750}
   .osb nav{display:grid;gap:3px}
   @keyframes osb-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
   .osb nav a,.osb .osb-foot a{position:relative;overflow:hidden;animation:osb-in .5s cubic-bezier(.22,1,.36,1) both;display:flex;align-items:center;gap:11px;min-height:44px;padding:10px 13px;border-radius:999px;
    color:#33431f;font-weight:550;font-size:14.5px;border:1px solid transparent;transition:background .18s,color .18s,border-color .18s,transform .18s;white-space:nowrap}
   .osb nav a svg,.osb .osb-foot a svg{flex:none;color:#65a30d}
   .osb nav a::before,.osb .osb-foot a::before{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 30%,rgba(255,255,255,.75) 50%,transparent 70%);transform:translateX(-120%);transition:transform .55s ease;pointer-events:none}
   .osb nav a:hover::before,.osb .osb-foot a:hover::before{transform:translateX(120%)}
   .osb nav a svg,.osb .osb-foot a svg{transition:transform .25s cubic-bezier(.34,1.56,.64,1)}
   .osb nav a:hover svg,.osb .osb-foot a:hover svg{transform:scale(1.18) rotate(-4deg)}
   .osb nav a:hover,.osb .osb-foot a:hover{background:rgba(255,255,255,.92);color:#16240d;transform:translateX(3px);box-shadow:0 6px 16px rgba(101,163,13,.14)}
   .osb nav a:active,.osb .osb-foot a:active{transform:translateX(3px) scale(.98)}
   .osb a:focus-visible,.osb button:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
   .osb-scrolled{box-shadow:0 24px 55px rgba(101,163,13,.16),inset 0 14px 18px -12px rgba(101,163,13,.35),inset 0 1px 0 rgba(255,255,255,.95)}
   .osb:not(.osb-collapsed) .osb-label,.osb:not(.osb-collapsed) .osb-badge-owner{animation:osb-in .4s ease both}
   .osb nav a.osb-active{background:linear-gradient(90deg,#c4b5fd,#a78bfa);border-color:#8b5cf6;color:#2e1065;box-shadow:0 8px 20px rgba(124,58,237,.35),inset 0 1px 0 rgba(255,255,255,.8)}
   .osb nav a.osb-active svg{color:#5b21b6}
   .osb .osb-count{margin-left:auto;background:#ecfccb;color:#3f6212;border:1px solid #bef264;
    font-size:11.5px;font-weight:700;padding:1px 8px;border-radius:999px}
   .osb nav a.osb-active .osb-count{background:#fff;color:#365314;border-color:#fff}
   @keyframes osb-pulse{0%,100%{box-shadow:0 0 0 0 rgba(101,163,13,.45)}50%{box-shadow:0 0 0 5px rgba(101,163,13,0)}}
   .osb .osb-count-alert{background:#65a30d;color:#fff;border-color:#4d7c0f;animation:osb-pulse 2.2s ease-in-out infinite}
   .osb nav a.osb-active .osb-count-alert{background:#365314;color:#ecfccb;border-color:#365314}
   .osb.osb-collapsed .osb-count-alert{display:block;position:absolute;top:6px;right:10px;width:9px;height:9px;padding:0;margin:0;font-size:0;border-radius:50%}
   .osb-foot{margin-top:22px;padding-top:16px;border-top:1px solid rgba(190,242,100,.6);display:grid;gap:3px}
   .osb-toggle{width:100%;margin-top:12px;background:rgba(255,255,255,.78);color:#3f6212;border:1px solid rgba(190,242,100,.85);
    border-radius:999px;padding:9px;min-height:44px;cursor:pointer;font-weight:600}
   .osb-toggle:hover{background:#ecfccb;color:#16240d}
   .osb .osb-foot>button:not(.osb-toggle){width:100%;min-height:44px;display:flex;align-items:center;justify-content:flex-start;gap:11px;
    padding:10px 13px;border-radius:999px;background:transparent;color:#33431f;font-weight:550;font-size:14.5px;
    border:1px solid transparent;cursor:pointer;white-space:nowrap;overflow:hidden;
    transition:background .18s,color .18s,transform .18s,box-shadow .18s}
   .osb .osb-foot>button:not(.osb-toggle):hover{background:rgba(255,255,255,.92);color:#16240d;transform:translateX(3px);box-shadow:0 6px 16px rgba(101,163,13,.14)}
   .osb .osb-foot>button:not(.osb-toggle):active{transform:translateX(3px) scale(.98)}
   .osb-collapsed .osb-foot>button:not(.osb-toggle){justify-content:center;padding:9px 2px;font-size:11px}
   .osb-collapsed .osb-foot>button:not(.osb-toggle):hover,.osb-collapsed .osb-foot>button:not(.osb-toggle):active{transform:none}
   .osb-collapsed .osb-label,.osb-collapsed h4,.osb-collapsed .osb-badge-owner,.osb-collapsed .osb-count,.osb-collapsed .osb-search,.osb-collapsed .osb-search-hint{display:none}
   .osb-collapsed nav a,.osb-collapsed .osb-foot a{justify-content:center;padding:11px 0}
   .osb-collapsed .osb-logo{justify-content:center}.osb-collapsed .osb-logo span{display:none}
   
   /* Collapsed glass rail: slim icon tiles, hover/focus expands as floating glass */
   .dash:has(.osb){transition:grid-template-columns .38s cubic-bezier(.22,1,.36,1)}
   .dash:has(.osb-collapsed){grid-template-columns:88px 1fr}
   .osb{transition:width .38s cubic-bezier(.22,1,.36,1),padding .38s cubic-bezier(.22,1,.36,1),box-shadow .3s}
   .osb .osb-label{overflow:hidden;white-space:nowrap;transition:opacity .25s,max-width .38s cubic-bezier(.22,1,.36,1)}
   .osb-collapsed{padding:16px 12px;justify-self:start;width:64px}
   .osb-collapsed .osb-logo{justify-content:center;padding:0}
   .osb-collapsed .osb-logo img{width:42px;height:42px;border-radius:14px;box-shadow:0 10px 22px rgba(101,163,13,.28)}
   .osb-collapsed .osb-logo span{display:none}
   .osb-collapsed h4{font-size:0;height:1px;margin:14px 8px 10px;background:linear-gradient(90deg,transparent,rgba(132,204,22,.55),transparent)}
   .osb-collapsed nav{gap:6px}
   .osb-collapsed nav a,.osb-collapsed .osb-foot a{justify-content:center;gap:0;height:48px;padding:0;border-radius:16px;
    background:rgba(255,255,255,.5);border-color:rgba(217,249,157,.8);box-shadow:inset 0 1px 0 #fff}
   .osb-collapsed nav a svg,.osb-collapsed .osb-foot a svg{width:20px;height:20px}
   .osb-collapsed nav a:hover,.osb-collapsed .osb-foot a:hover{background:#fff;transform:translateY(-1px);box-shadow:0 10px 20px rgba(101,163,13,.18)}
   .osb-collapsed .osb-label{display:inline-block;opacity:0;max-width:0}
   .osb-collapsed .osb-foot{gap:6px}
   .osb-collapsed .osb-toggle{height:44px;padding:0;border-radius:16px;font-size:20px;line-height:1;background:linear-gradient(135deg,#ecfccb,#d9f99d)}
   @media(hover:hover) and (min-width:821px){
    .dash:has(.osb-collapsed:hover),.dash:has(.osb-collapsed:focus-within){grid-template-columns:264px minmax(0,1fr)}
    .osb-collapsed:hover,.osb-collapsed:focus-within{width:236px;padding:20px 14px;z-index:40;
     box-shadow:0 34px 70px rgba(101,163,13,.3),inset 0 1px 0 #fff}
    .osb-collapsed:hover .osb-label,.osb-collapsed:focus-within .osb-label{opacity:1;max-width:180px}
    .osb-collapsed:hover nav a,.osb-collapsed:focus-within nav a,
    .osb-collapsed:hover .osb-foot a,.osb-collapsed:focus-within .osb-foot a{justify-content:flex-start;gap:11px;height:auto;padding:10px 13px;border-radius:999px}
    .osb-collapsed:hover h4,.osb-collapsed:focus-within h4{font-size:10.5px;height:auto;margin:17px 12px 6px;background:none}
    .osb-collapsed:hover .osb-logo,.osb-collapsed:focus-within .osb-logo{justify-content:flex-start;padding:2px 8px}
    .osb-collapsed:hover .osb-logo span,.osb-collapsed:focus-within .osb-logo span{display:inline}
    .osb-collapsed:hover .osb-logo img,.osb-collapsed:focus-within .osb-logo img{width:34px;height:34px;border-radius:10px}
   }
   .osb-collapsed .osb-foot>button:not(.osb-toggle){height:44px;padding:0 4px;border-radius:16px;font-size:11px;justify-content:center}
   @media(hover:hover) and (min-width:821px){
    .osb-collapsed:hover .osb-badge-owner,.osb-collapsed:focus-within .osb-badge-owner{display:block}
    .osb-collapsed:hover .osb-count,.osb-collapsed:focus-within .osb-count{display:inline-block}
    .osb-collapsed:hover .osb-foot>button:not(.osb-toggle),.osb-collapsed:focus-within .osb-foot>button:not(.osb-toggle){height:auto;padding:10px 13px;border-radius:999px;font-size:14.5px;justify-content:flex-start}
    .osb-collapsed:hover .osb-toggle,.osb-collapsed:focus-within .osb-toggle{height:auto;padding:9px;font-size:14px}
   }
   @media(max-width:820px){.dash:has(.osb),.dash:has(.osb-collapsed){grid-template-columns:minmax(0,1fr)}.dash>aside.osb{display:none!important}}
   @media(prefers-reduced-motion:reduce){.osb *,.dash:has(.osb){animation:none!important;transition:none!important}}
  `}</style>
  <Link href="/" className="osb-logo"><img src="/logo-96.webp" alt="Storvia" width={34} height={34} decoding="async"/><span>Storvia</span></Link>
  <div className="osb-badge-owner"><b>OWNER PANEL · WHOLE PLATFORM</b><span>{email}</span></div>
  {!collapsed&&<input dir="auto" ref={searchRef} className="osb-search" type="search" value={query} placeholder="Find a page…  ( / )"
    aria-label="Filter owner pages" aria-describedby={q?'osb-search-hint':undefined}
    onChange={e=>setQuery(e.target.value)}
    onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;
     if(e.key==='Enter'&&firstMatch){e.preventDefault();
     if(isActive(firstMatch))return; // already here: no guard prompt
     // Click the real nav link so the unsaved-changes guard runs;
     // router.push jumped straight past it and discarded edits.
     const link=asideRef.current?.querySelector<HTMLAnchorElement>(`a[href="${firstMatch.href}"]`);
     if(link)link.click();else router.push(firstMatch.href);}}}/>}
  {!collapsed&&q&&<p className="osb-search-hint" id="osb-search-hint" role="status">
   {firstMatch?<><kbd>Enter</kbd> opens <b>{firstMatch.label}</b> · {matchCount} match{matchCount===1?'':'es'}</>
    :<>No matches — <kbd>Esc</kbd> clears</>}</p>}
  {groups.length===0&&<p className="osb-empty" role="status" style={{overflowWrap:'anywhere'}}>No page matches “{query.trim().slice(0,60)}{query.trim().length>60?'…':''}”.</p>}
  {groups.map((g,gi)=><div key={g.title}>
   <h4>{g.title}</h4>
   <nav aria-label={g.title}>{g.items.map((i,ii)=>{
    const active=isActive(i);
    return <Link key={i.href} href={i.href} style={{animationDelay:`${(gi*7+ii)*35}ms`}}
      className={[active?'osb-active':'',firstMatch?.href===i.href?'osb-first':''].filter(Boolean).join(' ')||undefined}
      aria-current={active?'page':undefined}
      aria-label={cleanCount(i.badge)&&(!i.alert||cleanCount(i.badge)>0)?`${i.label}, ${cleanCount(i.badge)} ${i.badgeLabel||'total'}`:i.label}
      title={collapsed?i.label:undefined}>
     <Icon name={i.icon} size={18}/><span className="osb-label">{i.label}</span>
     {cleanCount(i.badge)>0&&<span className={`osb-count${i.alert?' osb-count-alert':''}`} aria-hidden="true">{fmt(cleanCount(i.badge))}</span>}
    </Link>})}
   </nav>
  </div>)}
  <div className="osb-foot">
   {/* No second "View site" door: the logo above already opens "/"
       (mobile More sheet keeps its own, logo is hidden there). */}
   <LogoutButton/>
   <button type="button" className="osb-toggle" onClick={toggle} aria-expanded={!collapsed}
     aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} title="Toggle sidebar ( [ )">{collapsed?'›':'‹ Collapse'}</button>
  </div>
 </aside></>;
}
