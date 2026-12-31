'use client';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Icon} from '@/components/ui';
import {LogoutButton} from '@/components/forms';
import LanguageToggle,{useLocale} from '@/components/language-toggle';
import {translateChromeLabel,type Locale} from '@/lib/i18n';
import {PanelMobileNav,type PanelNavItem} from '@/components/panel-mobile-nav';
import {matchesSettingsQuery} from '@/lib/settings-search';
import {sellerPlanPill,storeStatusLabel} from '@/components/panel-entry-labels'; // dec31-next133
import {panelLabel} from '@/components/panel-label';

/**
 * Agent 89 — Glass sidebar (seller / store dashboard).
 * Light-panel look per LIGHT-BACKGROUND-INSTRUCTION.md (22 Dec 2026):
 * light warm blurred background, frosted WHITE glass sidebar, lime-green
 * accent, dark text, pill items. Mirrors components/owner-sidebar.tsx
 * (collapse persisted, mobile pill scroll) but for the seller dashboard,
 * and covers every dashboard subpage (incl. inventory, analytics/funnel,
 * analytics/cohorts, settings/checkout — previously missing from nav).
 */
type Item={path:string;label:string;icon:string};
type Group={title:string;items:Item[]};

const GROUPS:Group[]=[
 {title:'Home',items:[
  {path:'',label:'Home',icon:'chart'},
 ]},
 {title:'Sell',items:[
  {path:'products',label:'Products',icon:'box'},
  {path:'collections',label:'Collections',icon:'layers'},
  {path:'inventory',label:'Inventory',icon:'box'},
  {path:'orders',label:'Orders',icon:'cart'},
  {path:'returns',label:'Returns',icon:'cart'},
  {path:'pos',label:'POS',icon:'cart'},
  {path:'customers',label:'Customers',icon:'users'},
  {path:'b2b',label:'B2B',icon:'users'},
 ]},
 {title:'Marketing',items:[
  {path:'discounts',label:'Discounts',icon:'tag'},
  {path:'giftcards',label:'Gift cards',icon:'gift'},
  {path:'product-types',label:'Digital & subscriptions',icon:'zap'},
  {path:'newsletter',label:'Newsletter',icon:'mail'},
  {path:'email-templates',label:'Email templates',icon:'mail'},
  {path:'apps',label:'Apps',icon:'zap'},
 ]},
 {title:'Storefront',items:[
  {path:'theme',label:'Theme',icon:'palette'},
  {path:'header-footer',label:'Header & Footer',icon:'layers'},
  {path:'menus',label:'Menus',icon:'layers'},
  {path:'pages',label:'Pages',icon:'file'},
  {path:'blog',label:'Blog',icon:'file'},
  {path:'content',label:'Reviews',icon:'file'},
  {path:'policies',label:'Policies',icon:'shield'},
 ]},
 {title:'Reports',items:[
  {path:'analytics',label:'Analytics',icon:'chart'},
  {path:'analytics/funnel',label:'Funnel',icon:'chart'},
  {path:'analytics/cohorts',label:'Cohorts',icon:'users'},
 ]},
 {title:'Manage',items:[
  // Staff + Shipping live in Settings left tabs — not duplicated here.
  // Activity is staff-only here (admins reach it via Settings → Activity);
  // staff have no Settings tab, so without this their log is unreachable.
  {path:'settings',label:'Settings',icon:'gear'},
  {path:'settings/activity',label:'Activity',icon:'file'},
 ]},
];

// dec29-next53: page filter only matched the English label substring, so
// "saman" / "order ki halat" / "grahak" found nothing. Roman + job words
// per page, matched token-wise like Settings search.
const KEYWORDS:Record<string,string>={
 '':'home dashboard overview dukaan',
 products:'saman cheezein item stock price rate list tasveer',
 collections:'saman group category jama',
 inventory:'stock godam quantity bacha hua',
 orders:'order halat parcel delivery bhejna cod',
 returns:'wapsi return refund ulta',
 customers:'grahak customer log kharidar',
 b2b:'wholesale thok company',
 discounts:'discount offer rate kam sale code',
 giftcards:'gift card tohfa',
 'product-types':'digital subscription mahina wala',
 newsletter:'email list khabar bhejna',
 'email-templates':'email design message',
 apps:'apps tools integration jorna',
 theme:'design rang look dukaan sajana',
 'header-footer':'upar neeche header footer',
 menus:'menu list links',
 pages:'page safha likhna',
 blog:'blog mazmoon likhna',
 content:'reviews raye sitare',
 policies:'policy qanoon wapsi shartein',
 analytics:'report bikri sales hisab graph',
 'analytics/funnel':'report funnel log kahan rukte',
 'analytics/cohorts':'report purane grahak dobara',
 settings:'settings bank paisa payment delivery charges tax staff otp code',
 'settings/activity':'activity log kis ne kya kiya',
};
// dec30-next85: a corrupt 1e21 count printed a 16-char badge wall.
const fmt=(n:number)=>n>=999500?`${Math.min(999,Math.max(1,Math.round(n/1000000)))}M`
 :n>=1000?`${(n/1000).toFixed(n>=10000?0:1).replace(/\.0$/,'')}k`:String(n);

export function SellerSidebar({storeSlug,storeName,role,plan,status,counts,locale:initialLocale='en'}:{
 storeSlug:string;storeName:string;role:string;plan?:string;status?:string;
 // Alert badges (parity with owner sidebar r3-008): shown only when >0.
 counts?:{pendingOrders?:number;lowStock?:number};locale?:Locale;
}){
 const {locale,t}=useLocale(initialLocale);
 const tr=(label:string)=>translateChromeLabel(label,locale);
 const badgeFor=(path:string):{n:number;label:string}|null=>{
  // Corrupt counts (NaN / negative / fractional) must not render as badges.
  const clean=(n?:number)=>typeof n==='number'&&Number.isFinite(n)&&n>0?Math.floor(n):0;
  if(path==='orders'&&clean(counts?.pendingOrders))return{n:clean(counts?.pendingOrders),label:'unfulfilled orders'};
  if(path==='inventory'&&clean(counts?.lowStock))return{n:clean(counts?.lowStock),label:'items low or out of stock'};
  return null;
 };
 const base=`/dashboard/${storeSlug}`;
 const pathname=usePathname()||base;
 const router=useRouter();
 const [collapsed,setCollapsed]=useState(false);
 const [query,setQuery]=useState('');
 const searchRef=useRef<HTMLInputElement>(null);
 const asideRef=useRef<HTMLElement>(null);
 const wantFocus=useRef(false);
 // A filter left on after navigating hides the new page's own pill; clear it.
 useEffect(()=>{setQuery('')},[pathname]);
 // Press "/" anywhere (outside a field) to jump to the page filter; Esc clears
 // it. When collapsed the input is not rendered, so expand first, then focus.
 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   const t=e.target as HTMLElement|null;
   const typing=!!t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);
   // A dialog owns the keyboard: '/' must not steal focus to the
   // sidebar search behind it.
   // Mobile: the sidebar is hidden, '/' only ate the keystroke (and
   // flipped the persisted collapse). A select menu owns '/' too:
   // stealing focus left its menu orphaned over the page (next85).
   if(e.key==='/'&&!typing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing
    &&!window.matchMedia('(max-width:820px)').matches
    &&!document.querySelector('[aria-modal="true"],.sv-select-menu')){
    e.preventDefault();
    if(collapsed){wantFocus.current=true;setCollapsed(false);
     try{localStorage.setItem('storvia-seller-sidebar','open')}catch{}}
    else searchRef.current?.focus();
   }
   if(e.key==='Escape'&&document.activeElement===searchRef.current){setQuery('');searchRef.current?.blur()}
  };
  window.addEventListener('keydown',onKey);return ()=>window.removeEventListener('keydown',onKey);
 },[collapsed]);
 useEffect(()=>{
  if(!collapsed&&wantFocus.current){wantFocus.current=false;searchRef.current?.focus()}
 },[collapsed]);
 // Keep the active pill in view (mobile horizontal nav + long desktop list).
 // Scroll ONLY the sidebar containers: scrollIntoView also scrolls the
 // window, which made the main column jump on deep pages (e.g. Settings).
 useEffect(()=>{
  if(query.trim())return; // filtered list: don't yank scroll while typing
  const aside=asideRef.current;
  const el=aside?.querySelector<HTMLElement>('.ssb-active');
  if(!aside||!el)return;
  const behavior:ScrollBehavior=
   window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  const nav=el.closest('nav');
  if(nav&&nav.scrollWidth>nav.clientWidth){ // mobile: horizontal pill row
   const delta=el.getBoundingClientRect().left-nav.getBoundingClientRect().left;
   nav.scrollTo({left:nav.scrollLeft+delta-(nav.clientWidth-el.clientWidth)/2,behavior});
  }
  if(aside.scrollHeight>aside.clientHeight){ // desktop: long vertical list
   const a=aside.getBoundingClientRect(),r=el.getBoundingClientRect();
   if(r.top<a.top||r.bottom>a.bottom) // only when actually out of view
    aside.scrollTo({top:aside.scrollTop+(r.top-a.top)-(aside.clientHeight-el.clientHeight)/2,behavior});
  }
 },[pathname,query]); // query dep: re-runs once the filter clears on navigation
 useEffect(()=>{try{setCollapsed(localStorage.getItem('storvia-seller-sidebar')==='collapsed')}catch{}},[]);
 // Collapsing hides the search box; a filter left on kept the rail
 // filtered with no visible way to clear it (owner rail already clears).
 const toggle=()=>{setQuery('');setCollapsed(c=>{try{localStorage.setItem('storvia-seller-sidebar',c?'open':'collapsed')}catch{};return !c})};

 // Longest-prefix match wins so analytics/funnel beats analytics,
 // and settings/checkout beats settings.
 const activePath=useMemo(()=>{
  let best:string|null=null;
  for(const g of GROUPS)for(const i of g.items){
   const href=i.path?`${base}/${i.path}`:base;
   const hit=i.path?(pathname===href||pathname.startsWith(href+'/')):pathname===base;
   if(hit&&(best===null||i.path.length>best.length))best=i.path;
  }
  return best;
 },[pathname,base]);

 const q=query.trim().toLowerCase();
 // Plain staff never see owner/admin pages (codes, money, analytics,
 // settings/payments/billing/theme/apps, staff list) — those routes 403.
 const STAFF_HIDDEN=['discounts','giftcards','staff','analytics','analytics/funnel','analytics/cohorts',
  'newsletter','email-templates','apps','theme','header-footer','menus','settings/shipping','settings',
  // dec31-next121: product-types page redirects staff home silently —
  // it was the one owner/admin page still in the staff sidebar.
  'b2b','product-types'];
 const visible=GROUPS.map(g=>({...g,items:g.items.filter(i=>role==='staff'
   ?!STAFF_HIDDEN.includes(i.path)
   :i.path!=='settings/activity')})).filter(g=>g.items.length);
 const groups=q
  ?visible.map(g=>({...g,items:g.items.filter(i=>matchesSettingsQuery(g.title+' '+i.label+' '+tr(i.label)+' '+(KEYWORDS[i.path]||''),q))})).filter(g=>g.items.length)
  :visible;
 // Enter in the filter opens the first match (outlined below while filtering).
 const firstMatch=q?groups[0]?.items[0]:undefined;
 const firstKey=firstMatch?(firstMatch.path||'overview'):null;
 const matchCount=q?groups.reduce((n,g)=>n+g.items.length,0):0;

 const navItem=(path:string,label:string,icon:string):PanelNavItem=>({
  href:path?`${base}/${path}`:base,label:tr(label),icon,exact:path==='',
  badge:badgeFor(path)?.n,badgeLabel:badgeFor(path)?.label});
 const primaryPaths=['','orders','products',role==='staff'?'customers':'apps'];
 const primary=[navItem('','Home','chart'),navItem('orders','Orders','cart'),
  navItem('products','Products','box'),
  role==='staff'?navItem('customers','Customers','users'):navItem('apps','Apps','zap')];
 const moreGroups=visible.map(g=>({title:tr(g.title),
  items:g.items.filter(i=>!primaryPaths.includes(i.path)).map(i=>navItem(i.path,i.label,i.icon))}))
  .filter(g=>g.items.length);
 return <><PanelMobileNav primary={primary} moreGroups={moreGroups} moreTitle={storeName}>
   <Link href={`/s/${storeSlug}`} target="_blank" rel="noopener"><Icon name="globe" size={18}/>{t('viewStore')}</Link>
   <Link href="/dashboard"><Icon name="layers" size={18}/>{t('allStores')}</Link>
   <Link href="/docs"><Icon name="file" size={18}/>{t('developerDocs')}</Link>
   <LanguageToggle initialLocale={initialLocale}/>
   <LogoutButton/>
  </PanelMobileNav>
  <aside ref={asideRef} className={`ssb${collapsed?' ssb-collapsed':''}`} aria-label="Store dashboard">
  <style>{`
   .dash:has(.ssb){grid-template-columns:264px 1fr;
    background:radial-gradient(900px 520px at 8% -10%,rgba(190,242,100,.38),transparent 60%),
     radial-gradient(820px 520px at 100% 0%,rgba(254,215,170,.42),transparent 58%),
     linear-gradient(160deg,#fffdf5,#f7fbef 55%,#fdf6ec)}
   .dash:has(.ssb-collapsed){grid-template-columns:82px 1fr}
   .ssb{position:sticky;top:14px;height:calc(100vh - 28px);margin:14px;margin-inline-end:0;overflow-y:auto;overflow-x:hidden;
    padding:20px 14px;color:#1c2a12;border-radius:26px;
    background:linear-gradient(165deg,rgba(255,255,255,.86),rgba(255,255,255,.62));
    backdrop-filter:blur(20px) saturate(1.25);-webkit-backdrop-filter:blur(20px) saturate(1.25);
    border:1px solid rgba(255,255,255,.92);
    box-shadow:0 24px 55px rgba(101,163,13,.16),inset 0 1px 0 rgba(255,255,255,.95);z-index:20;
    scrollbar-width:thin;scrollbar-color:rgba(132,204,22,.45) transparent}
   .ssb .ssb-logo{display:flex;align-items:center;gap:10px;min-height:44px;color:#16240d;font-weight:800;font-size:20px;padding:2px 8px}
   .ssb .ssb-logo img{width:34px;height:34px;border-radius:10px;flex:none;object-fit:cover}
   .ssb-store{margin:14px 2px 4px;padding:12px 14px;border-radius:18px;
    background:rgba(255,255,255,.68);border:1px solid rgba(217,249,157,.95);
    box-shadow:inset 0 1px 0 #fff,0 8px 20px rgba(101,163,13,.08)}
   .ssb-store b{display:block;color:#16240d;font-size:15px;line-height:1.25;word-break:break-word}
   .ssb-store span{display:block;color:#5b6b4a;font-size:12.5px;margin-top:3px;word-break:break-all}
   .ssb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
   .ssb-chip{background:#ecfccb;color:#3f6212;border:1px solid #bef264;font-size:11px;font-weight:750;
    padding:2px 9px;border-radius:999px}
   .ssb-chip.ssb-chip-plain{background:rgba(255,255,255,.85);color:#4b5a3c;border-color:rgba(190,242,100,.7)}
   .ssb-search{width:100%;margin:12px 0 2px;padding:10px 14px;border-radius:999px;font:inherit;font-size:13.5px;
    color:#1c2a12;background:rgba(255,255,255,.78);border:1px solid rgba(190,242,100,.85);outline:none}
   .ssb-search::placeholder{color:#8a9a76}
   .ssb-search:focus{border-color:#84cc16;box-shadow:0 0 0 3px rgba(163,230,53,.35)}
   .ssb-search-hint{margin:7px 12px 0;font-size:12px;color:#5b6b4a}
   .ssb-search-hint b{color:#365314}
   .ssb-search-hint kbd{font:inherit;font-size:11px;background:rgba(255,255,255,.9);
    border:1px solid rgba(190,242,100,.95);border-bottom-width:2px;border-radius:5px;padding:0 5px}
   .ssb nav a.ssb-first{outline:1.5px dashed #84cc16;outline-offset:-1.5px}
   .ssb h4{margin:17px 12px 6px;font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#7d8f66;font-weight:750}
   .ssb nav{display:grid;gap:3px}
   .ssb nav a,.ssb .ssb-foot a{position:relative;display:flex;align-items:center;gap:11px;min-height:44px;padding:10px 13px;border-radius:999px;
    color:#33431f;font-weight:550;font-size:14.5px;border:1px solid transparent;
    transition:background .18s,color .18s,border-color .18s,transform .18s;white-space:nowrap}
   .ssb nav a svg,.ssb .ssb-foot a svg{flex:none;color:#65a30d}
   .ssb nav a:hover,.ssb .ssb-foot a:hover{background:rgba(255,255,255,.92);color:#16240d;transform:translateX(2px)}
   .ssb nav a.ssb-active{background:linear-gradient(90deg,#bef264,#a3e635);border-color:#84cc16;color:#1a2e05;
    font-weight:750;box-shadow:0 10px 22px rgba(132,204,22,.34),inset 0 1px 0 rgba(255,255,255,.75)}
   .ssb nav a.ssb-active svg{color:#365314}
   .ssb .ssb-count{margin-inline-start:auto;background:#65a30d;color:#fff;border:1px solid #4d7c0f;
    font-size:11.5px;font-weight:750;line-height:1;padding:3px 8px;border-radius:999px;
    animation:ssb-pulse 2.2s ease-in-out infinite}
   .ssb nav a.ssb-active .ssb-count{background:#365314;color:#ecfccb;border-color:#365314}
   @keyframes ssb-pulse{0%,100%{box-shadow:0 0 0 0 rgba(132,204,22,.45)}50%{box-shadow:0 0 0 5px rgba(132,204,22,0)}}
   .ssb-collapsed .ssb-count{display:block;position:absolute;top:6px;inset-inline-end:10px;width:9px;height:9px;
    padding:0;margin:0;font-size:0;border-radius:50%}
   .ssb-empty{margin:10px 12px;color:#7d8f66;font-size:13px}
   .ssb-foot{margin-top:22px;padding-top:16px;border-top:1px solid rgba(190,242,100,.75);display:grid;gap:3px}
   .ssb .ssb-view{background:#1a2e05;color:#ecfccb;justify-content:center;font-weight:700;
    box-shadow:0 12px 24px rgba(26,46,5,.22)}
   .ssb .ssb-view svg{color:#bef264}
   .ssb .ssb-view:hover{background:#365314;color:#fff;transform:none}
   .ssb .ssb-foot button{width:100%;min-height:44px;justify-content:center;border-radius:999px;margin-top:4px;
    background:rgba(255,255,255,.8);color:#33431f;border:1px solid rgba(190,242,100,.9)}
   .ssb-foot button:hover{background:#fff;border-color:#84cc16;color:#16240d}
   .ssb-toggle{width:100%;min-height:44px;margin-top:10px;background:rgba(255,255,255,.62);color:#4b5a3c;
    border:1px solid rgba(190,242,100,.85);border-radius:999px;padding:9px;cursor:pointer;font-weight:650;font:inherit;font-size:13.5px}
   .ssb-toggle:hover{background:#fff;color:#16240d}
   .ssb-collapsed .ssb-label,.ssb-collapsed h4,.ssb-collapsed .ssb-store,.ssb-collapsed .ssb-search,.ssb-collapsed .ssb-search-hint{display:none}
   .ssb-collapsed nav a,.ssb-collapsed .ssb-foot a{justify-content:center;padding:11px 0}
   .ssb-collapsed nav a:hover,.ssb-collapsed .ssb-foot a:hover{transform:none}
   .ssb-collapsed .ssb-logo{justify-content:center}.ssb-collapsed .ssb-logo span{display:none}

   .ssb{animation:ssb-in .45s cubic-bezier(.22,1,.36,1) both;scroll-behavior:smooth}
   @keyframes ssb-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
   .ssb nav a svg,.ssb .ssb-foot a svg{transition:transform .18s}
   .ssb nav a:hover svg,.ssb .ssb-foot a:hover svg{transform:scale(1.12)}
   .ssb nav a:active,.ssb .ssb-foot a:active{transform:scale(.98)}
   .ssb nav a:focus-visible,.ssb .ssb-foot a:focus-visible,.ssb-toggle:focus-visible{
    outline:2px solid #65a30d;outline-offset:2px}
   .ssb::-webkit-scrollbar{width:6px}
   .ssb::-webkit-scrollbar-thumb{background:rgba(132,204,22,.45);border-radius:999px}
   .ssb::-webkit-scrollbar-track{background:transparent}
   @media(prefers-reduced-motion:reduce){
    .ssb{animation:none;scroll-behavior:auto}
    .ssb nav a,.ssb .ssb-foot a,.ssb nav a svg,.ssb .ssb-foot a svg{transition:none}
    .ssb .ssb-count{animation:none}
   }
   
   /* Collapsed glass rail: slim icon tiles, hover/focus expands as floating glass */
   .dash:has(.ssb){transition:grid-template-columns .38s cubic-bezier(.22,1,.36,1)}
   .dash:has(.ssb-collapsed){grid-template-columns:88px 1fr}
   .ssb{transition:width .38s cubic-bezier(.22,1,.36,1),padding .38s cubic-bezier(.22,1,.36,1),box-shadow .3s}
   .ssb .ssb-label{overflow:hidden;white-space:nowrap;transition:opacity .25s,max-width .38s cubic-bezier(.22,1,.36,1)}
   .ssb-collapsed{padding:16px 12px;justify-self:start;width:64px}
   .ssb-collapsed .ssb-logo{justify-content:center;padding:0}
   .ssb-collapsed .ssb-logo img{width:42px;height:42px;border-radius:14px;box-shadow:0 10px 22px rgba(101,163,13,.28)}
   .ssb-collapsed .ssb-logo span{display:none}
   .ssb-collapsed h4{font-size:0;height:1px;margin:14px 8px 10px;background:linear-gradient(90deg,transparent,rgba(132,204,22,.55),transparent)}
   .ssb-collapsed nav{gap:6px}
   .ssb-collapsed nav a,.ssb-collapsed .ssb-foot a{justify-content:center;gap:0;height:48px;padding:0;border-radius:16px;
    background:rgba(255,255,255,.5);border-color:rgba(217,249,157,.8);box-shadow:inset 0 1px 0 #fff}
   .ssb-collapsed nav a svg,.ssb-collapsed .ssb-foot a svg{width:20px;height:20px}
   .ssb-collapsed nav a:hover,.ssb-collapsed .ssb-foot a:hover{background:#fff;transform:translateY(-1px);box-shadow:0 10px 20px rgba(101,163,13,.18)}
   .ssb-collapsed .ssb-label{display:inline-block;opacity:0;max-width:0}
   .ssb-collapsed .ssb-foot{gap:6px}
   .ssb-collapsed .ssb-toggle{height:44px;padding:0;border-radius:16px;font-size:20px;line-height:1;background:linear-gradient(135deg,#ecfccb,#d9f99d)}
   @media(hover:hover) and (min-width:821px){
    .dash:has(.ssb-collapsed:hover),.dash:has(.ssb-collapsed:focus-within){grid-template-columns:264px minmax(0,1fr)}
    .ssb-collapsed:hover,.ssb-collapsed:focus-within{width:236px;padding:20px 14px;z-index:40;
     box-shadow:0 34px 70px rgba(101,163,13,.3),inset 0 1px 0 #fff}
    .ssb-collapsed:hover .ssb-label,.ssb-collapsed:focus-within .ssb-label{opacity:1;max-width:180px}
    .ssb-collapsed:hover nav a,.ssb-collapsed:focus-within nav a,
    .ssb-collapsed:hover .ssb-foot a,.ssb-collapsed:focus-within .ssb-foot a{justify-content:flex-start;gap:11px;height:auto;padding:10px 13px;border-radius:999px}
    .ssb-collapsed:hover h4,.ssb-collapsed:focus-within h4{font-size:10.5px;height:auto;margin:17px 12px 6px;background:none}
    .ssb-collapsed:hover .ssb-logo,.ssb-collapsed:focus-within .ssb-logo{justify-content:flex-start;padding:2px 8px}
    .ssb-collapsed:hover .ssb-logo span,.ssb-collapsed:focus-within .ssb-logo span{display:inline}
    .ssb-collapsed:hover .ssb-logo img,.ssb-collapsed:focus-within .ssb-logo img{width:34px;height:34px;border-radius:10px}
   }
   .ssb-collapsed .ssb-foot button:not(.ssb-toggle){height:44px;padding:0 2px;border-radius:16px;font-size:10px;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
   @media(hover:hover) and (min-width:821px){
    .ssb-collapsed:hover .ssb-count,.ssb-collapsed:focus-within .ssb-count{position:static;width:auto;height:auto;padding:3px 8px;margin-inline-start:auto;font-size:11.5px;border-radius:999px}
    .ssb-collapsed:hover .ssb-store,.ssb-collapsed:focus-within .ssb-store{display:block}
    .ssb-collapsed:hover .ssb-search,.ssb-collapsed:focus-within .ssb-search{display:block}
    .ssb-collapsed:hover .ssb-search-hint,.ssb-collapsed:focus-within .ssb-search-hint{display:block}
    .ssb-collapsed:hover .ssb-foot button:not(.ssb-toggle),.ssb-collapsed:focus-within .ssb-foot button:not(.ssb-toggle){height:auto;padding:8px 14px;border-radius:999px;font-size:13.5px}
    .ssb-collapsed:hover .ssb-toggle,.ssb-collapsed:focus-within .ssb-toggle{height:auto;padding:9px;font-size:13.5px}
   }
   @media(max-width:820px){.dash:has(.ssb),.dash:has(.ssb-collapsed){grid-template-columns:minmax(0,1fr)}.dash>aside.ssb{display:none!important}}
  `}</style>
  <Link href="/" className="ssb-logo"><img src="/logo-96.webp" alt="Storvia" width={34} height={34} decoding="async"/><span>Storvia</span></Link>
  <div className="ssb-store">
   <b>{typeof storeName==='string'&&storeName?storeName:'Store'}</b>
   <span>/{typeof storeSlug==='string'?storeSlug:''}{panelLabel(role)?` · ${panelLabel(role)}`:''}</span>
   <div className="ssb-chips">
    {typeof plan==='string'&&plan.trim()&&<span className="ssb-chip">{sellerPlanPill(plan)}</span>}
    {typeof status==='string'&&status.trim()&&<span className="ssb-chip ssb-chip-plain">{storeStatusLabel(status)}</span>}
   </div>
  </div>
  <input dir="auto" ref={searchRef} className="ssb-search" type="search" value={query} placeholder={t('findPage')}
    aria-label={t('filterPages')} aria-describedby={q?'ssb-search-hint':undefined}
    onChange={e=>setQuery(e.target.value)}
    onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;
     if(e.key==='Enter'&&firstMatch){e.preventDefault();
     if(firstMatch.path===activePath)return; // already here: no guard prompt
     // Click the real nav link so the unsaved-changes guard runs;
     // router.push jumped straight past it and discarded edits.
     const href=firstMatch.path?`${base}/${firstMatch.path}`:base;
     const link=asideRef.current?.querySelector<HTMLAnchorElement>(`a[href="${href}"]`);
     if(link)link.click();else router.push(href);}}}/>
  {q&&<p className="ssb-search-hint" id="ssb-search-hint" role="status">
   {firstMatch?<><kbd>Enter</kbd> opens <b>{tr(firstMatch.label)}</b> · {matchCount} match{matchCount===1?'':'es'}</>
    :<>No matches — <kbd>Esc</kbd> clears</>}</p>}
  {groups.length===0&&<p className="ssb-empty" role="status" style={{overflowWrap:'anywhere'}}>No page matches “{query.trim().slice(0,60)}{query.trim().length>60?'…':''}”.</p>}
  {groups.map(g=><div key={g.title}>
   <h4>{tr(g.title)}</h4>
   <nav aria-label={tr(g.title)}>{g.items.map(i=>{
    const active=activePath===i.path;
    const badge=badgeFor(i.path);
    return <Link key={i.path||'overview'} href={i.path?`${base}/${i.path}`:base}
      className={[active?'ssb-active':'',(i.path||'overview')===firstKey?'ssb-first':''].filter(Boolean).join(' ')||undefined}
      aria-current={active?'page':undefined}
      aria-label={badge?`${tr(i.label)}, ${badge.n} ${badge.label}`:tr(i.label)}
      title={collapsed?(badge?`${tr(i.label)} (${badge.n})`:tr(i.label)):undefined}>
     <Icon name={i.icon} size={18}/><span className="ssb-label">{tr(i.label)}</span>
     {badge&&<span className="ssb-count" aria-hidden="true">{fmt(badge.n)}</span>}
    </Link>})}
   </nav>
  </div>)}
  <div className="ssb-foot">
   <Link href={`/s/${storeSlug}`} target="_blank" rel="noopener" className="ssb-view" aria-label={`${t('viewStore')} (opens in a new tab)`} title={collapsed?t('viewStore'):undefined}>
    <Icon name="globe" size={18}/><span className="ssb-label">{t('viewStore')}</span></Link>
   <Link href="/dashboard" aria-label={t('allStores')} title={collapsed?t('allStores'):undefined}><Icon name="layers" size={18}/><span className="ssb-label">{t('allStores')}</span></Link>
   <Link href="/docs" aria-label={t('developerDocs')} title={collapsed?t('developerDocs'):undefined}><Icon name="file" size={18}/><span className="ssb-label">{t('developerDocs')}</span></Link>
   <LanguageToggle initialLocale={initialLocale}/>
   <LogoutButton/>
   <button type="button" className="ssb-toggle" onClick={toggle} aria-expanded={!collapsed}
     aria-label={collapsed?t('expandSidebar'):t('collapseSidebar')}>{collapsed?'›':'‹ Collapse'}</button>
  </div>
 </aside></>;
}
