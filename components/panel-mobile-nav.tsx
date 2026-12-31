'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {Icon} from '@/components/ui';

/**
 * The ONE mobile panel nav (seller + owner): fixed bottom bar with
 * exactly 5 slots — 4 primary (seller: Home/Orders/Products/Apps;
 * owner: Home/Stores/Billing/Support) + More.
 * "More" opens a sheet with every remaining panel link (the desktop
 * sidebar is hidden on mobile, so there is never a drawer AND a
 * bottom nav, and never the old sticky 42dvh chip wall).
 * Desktop (>820px): this renders nothing visible; sidebar rules.
 */
export type PanelNavItem={href:string;label:string;icon:string;badge?:number;badgeLabel?:string;exact?:boolean};
export type PanelNavGroup={title:string;items:PanelNavItem[]};

const CSS=`
.pmn,.pmn-sheet,.pmn-scrim{display:none}
@media(max-width:820px){
 /* Sidebar wall off: bottom nav is the only mobile nav. */
 .dash>aside.ssb,.dash>aside.osb{display:none!important}
 .dash:has(>.pmn){grid-template-columns:minmax(0,1fr)!important}
 .dash .main{padding-bottom:calc(92px + env(safe-area-inset-bottom,0px));min-width:0;max-width:100%}
 .dash .main table{max-width:100%;min-width:0}
 .dash .main td,.dash .main th{overflow-wrap:anywhere}
 .dash .main img,.dash .main video{max-width:100%}
 .dash .main pre{max-width:100%;overflow-x:auto}
 .pmn{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));position:fixed;left:0;right:0;bottom:0;z-index:90;
  padding:6px 6px calc(6px + env(safe-area-inset-bottom,0px));
  background:rgba(255,255,255,.96);backdrop-filter:blur(18px) saturate(1.2);-webkit-backdrop-filter:blur(18px) saturate(1.2);
  border-top:1px solid rgba(190,242,100,.95);box-shadow:0 -12px 32px rgba(101,163,13,.16)}
 .pmn a,.pmn button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
  min-height:52px;min-width:44px;padding:6px 2px;border:0;border-radius:14px;background:transparent;cursor:pointer;
  color:#4b5a3c;font:inherit;font-size:11.5px;font-weight:650;line-height:1.1;text-decoration:none;text-align:center}
 .pmn a svg,.pmn button svg{flex:none}
 .pmn a span,.pmn button span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .pmn .pmn-on{background:linear-gradient(180deg,#ecfccb,#d9f99d);color:#1a2e05}
 .pmn .pmn-on svg{color:#365314}
 .pmn a:focus-visible,.pmn button:focus-visible,.pmn-sheet a:focus-visible,.pmn-sheet button:focus-visible{
  outline:2px solid #65a30d;outline-offset:-2px}
 .pmn-badge{position:absolute;top:4px;inset-inline-end:calc(50% - 22px);min-width:19px;height:19px;padding:0 5px;
  display:grid;place-items:center;border-radius:999px;background:#65a30d;color:#fff;
  font-size:10.5px;font-weight:800;line-height:1}
 .pmn-scrim{display:block;position:fixed;inset:0;z-index:91;background:rgba(28,42,18,.38);border:0;padding:0;cursor:pointer}
 .pmn-sheet{display:block;position:fixed;left:0;right:0;bottom:0;z-index:92;max-height:min(78dvh,640px);overflow-y:auto;overscroll-behavior:contain;
  padding:10px 14px calc(18px + env(safe-area-inset-bottom,0px));border-radius:24px 24px 0 0;
  background:rgba(255,255,255,.98);box-shadow:0 -24px 60px rgba(60,90,10,.28);
  animation:pmn-up .28s cubic-bezier(.22,1,.36,1) both}
 @keyframes pmn-up{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}
 .pmn-grab{width:44px;height:5px;border-radius:999px;background:rgba(132,204,22,.5);margin:2px auto 10px}
 .pmn-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
 .pmn-sheet-head b{font-size:16px;color:#16240d;min-width:0;overflow-wrap:anywhere}
 .pmn-close{min-width:44px;min-height:44px;border:1px solid rgba(190,242,100,.95);border-radius:999px;
  background:rgba(255,255,255,.9);color:#33431f;font:inherit;font-weight:700;cursor:pointer;flex:none}
 .pmn-sheet h4{margin:14px 4px 6px;font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#7d8f66}
 .pmn-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
 .pmn-grid a{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:64px;
  padding:10px 4px;border-radius:16px;border:1px solid rgba(217,249,157,.9);background:rgba(247,254,231,.65);
  color:#33431f;font-size:12.5px;font-weight:650;line-height:1.15;text-align:center;text-decoration:none;overflow-wrap:anywhere}
 .pmn-grid a svg{color:#65a30d;flex:none}
 .pmn-grid a.pmn-on{background:linear-gradient(180deg,#bef264,#a3e635);color:#1a2e05;border-color:#84cc16}
 .pmn-grid a.pmn-on svg{color:#365314}
 .pmn-foot{display:grid;gap:6px;margin-top:16px;padding-top:14px;border-top:1px solid rgba(190,242,100,.8)}
 .pmn-foot a,.pmn-foot button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px!important;width:100%;
  padding:10px 14px;border-radius:999px;border:1px solid rgba(190,242,100,.95);background:rgba(255,255,255,.9);
  color:#33431f;font:inherit;font-size:14px;font-weight:650;text-decoration:none;cursor:pointer}
}
@media(max-width:360px){
 .pmn a,.pmn button{font-size:11px}
 .pmn-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
 .pmn-grid a{font-size:12px;min-height:60px}
}
@media(prefers-reduced-motion:reduce){.pmn-sheet{animation:none}}
`;

export function PanelMobileNav({primary,moreGroups,moreTitle,children}:{
 primary:PanelNavItem[]; // exactly 4 primary slots, then More
 moreGroups:PanelNavGroup[];moreTitle:string;children?:React.ReactNode;
}){
 const pathname=usePathname()||'';
 const [open,setOpen]=useState(false);
 const moreRef=useRef<HTMLButtonElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 const wasOpen=useRef(false);
 const suppressFocusReturn=useRef(false);
 // dec29-next53: a duplicate primary href ate a slot (Apps vanished,
 // Orders twice) and corrupt badges read "Products, -2" / "More, NaN
 // alerts". Dedupe by href before slicing; badges are whole counts > 0.
 const cleanBadge=(n?:number)=>typeof n==='number'&&Number.isFinite(n)&&n>0?Math.floor(n):undefined;
 // dec30-next85: a null/ghost item or group crashed the whole panel
 // nav; only real internal links with a label may take a slot.
 const okItem=(i:any):i is PanelNavItem=>!!i&&typeof i==='object'
  &&typeof i.href==='string'&&/^\/(?!\/)/.test(i.href)
  &&typeof i.label==='string'&&!!i.label.trim();
 const cleanItem=(i:PanelNavItem):PanelNavItem=>({href:i.href,label:i.label.trim().slice(0,40),
  icon:typeof i.icon==='string'&&i.icon?i.icon:'layers',badge:cleanBadge(i.badge),
  badgeLabel:typeof i.badgeLabel==='string'?i.badgeLabel:undefined,exact:i.exact===true});
 const safePrimary=(Array.isArray(primary)?primary:[]).filter(okItem);
 const safeGroups=(Array.isArray(moreGroups)?moreGroups:[])
  .filter((g:any)=>g&&typeof g==='object'&&Array.isArray(g.items))
  .map((g:any)=>({title:typeof g.title==='string'&&g.title.trim()?g.title.trim().slice(0,40):'More',
   items:g.items.filter(okItem)}));
 const seenPrimary=new Set<string>();
 const slots=safePrimary.filter(i=>{if(seenPrimary.has(i.href))return false;
  seenPrimary.add(i.href);return true;}).slice(0,4).map(cleanItem);
 // A duplicate primary href deduped to 3 slots + More = a 4-slot bar
 // (dec30-next81); fill from More so the bar is always exactly 5.
 if(slots.length<4){const have=new Set(slots.map(i=>i.href));
  for(const g of safeGroups)for(const i of g.items){
   if(slots.length>=4)break;
   if(!have.has(i.href)){have.add(i.href);slots.push(cleanItem(i));}}}
 const primaryHrefs=new Set(slots.map((i:any)=>i.href));
 const seen=new Set<string>();
 const more=safeGroups.map(g=>({title:g.title,items:g.items.filter((i:any)=>{
  if(primaryHrefs.has(i.href)||seen.has(i.href))return false;
  seen.add(i.href);return true;}).map(cleanItem)})).filter(g=>g.items.length);
 // Longest-prefix wins (analytics/funnel beats analytics): exactly one
 // tile/slot is ever highlighted, mirroring the desktop sidebars.
 const allItems=[...slots,...more.flatMap(g=>g.items)];
 const activeHref=allItems
  .filter(i=>i.exact?pathname===i.href:pathname===i.href||pathname.startsWith(i.href+'/'))
  .sort((a,b)=>b.href.length-a.href.length)[0]?.href;
 const isActive=(i:PanelNavItem)=>i.href===activeHref;
 const moreActive=more.some(g=>g.items.some(isActive));
 // Alerts hiding in More (low stock, open tickets…) stay visible on the bar.
 const moreBadge=more.flatMap(g=>g.items).reduce((n,i)=>n+(i.badge&&i.badge>0?i.badge:0),0);
 // Close on navigation; lock body scroll while the sheet is open.
 // Suppress focus-return only when navigation actually closes an open
 // sheet: setting it on mount/every pathname ate the FIRST manual
 // Escape/Close focus return (focus fell to body, next70 probe).
 const openRef=useRef(false);openRef.current=open;
 useEffect(()=>{if(openRef.current)suppressFocusReturn.current=true;setOpen(false)},[pathname]);
 // Dialog focus: into the sheet on open, back to More on close.
 useEffect(()=>{
  if(open){wasOpen.current=true;closeRef.current?.focus()}
  else if(wasOpen.current){wasOpen.current=false;
   // After navigation focus belongs to the new page, not the bottom bar.
   if(!suppressFocusReturn.current)moreRef.current?.focus();
   suppressFocusReturn.current=false}
 },[open]);
 // Rotating/resizing past the mobile breakpoint hides the sheet by
 // CSS but left it open: body scroll stayed locked on desktop and
 // focus sat in the invisible sheet. Close it there.
 useEffect(()=>{
  const mq=window.matchMedia('(max-width:820px)');
  const onChange=()=>{
   const ae=document.activeElement as HTMLElement|null;
   if(!mq.matches){ // to desktop: bottom bar + sheet hide by CSS
    if(openRef.current){suppressFocusReturn.current=true;setOpen(false);}
    // Focus inside the now-hidden bar/sheet fell to <body> (next85
    // resize probe); hand it to the sidebar's active page instead.
    if(ae?.closest?.('.pmn,.pmn-sheet')){
     const target=document.querySelector<HTMLElement>('.ssb-active,.osb-active')
      ||document.querySelector<HTMLElement>('.ssb-search,.osb-search')
      ||document.getElementById('main-content');
     requestAnimationFrame(()=>target?.focus({preventScroll:true}));}
   }else if(ae?.closest?.('aside.ssb,aside.osb')){
    // To mobile: the sidebar hides; land on More, the visible nav.
    requestAnimationFrame(()=>moreRef.current?.focus({preventScroll:true}));}
  };
  mq.addEventListener('change',onChange);
  return ()=>mq.removeEventListener('change',onChange);
 },[]);
 useEffect(()=>{
  if(!open)return;
  const prev=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const onKey=(e:KeyboardEvent)=>{
   // A confirm opened from the sheet sits above it: one Escape used
   // to close BOTH (next85 probe). Only the topmost layer closes.
   const above=[...document.querySelectorAll('[aria-modal="true"]')]
    .some(el=>!el.closest('.pmn-sheet'));
   if(e.key==='Escape'&&!above)setOpen(false);
   if(e.key==='Tab'&&!above){
    const sheet=document.querySelector('.pmn-sheet');if(!sheet)return;
    const els=[...sheet.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')]
     .filter(el=>el.offsetParent!==null);
    if(!els.length)return;
    const first=els[0],last=els[els.length-1];
    // Clicking sheet padding dropped focus to body; the next Tab
    // leaked to background links behind the aria-modal sheet.
    if(!sheet.contains(document.activeElement)){
     e.preventDefault();(e.shiftKey?last:first).focus();}
    else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
   }};
  window.addEventListener('keydown',onKey);
  return ()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',onKey)};
 },[open]);
 const badge=(n?:number)=>typeof n==='number'&&n>0
  ?<span className="pmn-badge" aria-hidden="true">{n>99?'99+':n}</span>:null;
 return <>
  <style>{CSS}</style>
  {open&&<>
   <button type="button" tabIndex={-1} className="pmn-scrim" aria-label="Close menu" onClick={()=>setOpen(false)}/>
   <div className="pmn-sheet" id="pmn-more-sheet" role="dialog" aria-modal="true" aria-label="More"
    onKeyDown={e=>{if(e.key!=='Tab')return;
     const els=[...e.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')]
      .filter(el=>el.offsetParent!==null);
     if(!els.length)return;
     const first=els[0],last=els[els.length-1];
     if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
     else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}>
    <div className="pmn-grab" aria-hidden="true"/>
    <div className="pmn-sheet-head"><b>{typeof moreTitle==='string'&&moreTitle?moreTitle:'More'}</b>
     <button type="button" ref={closeRef} className="pmn-close" onClick={()=>setOpen(false)} aria-label="Close">✕</button></div>
    {more.map((g,gi)=><div key={g.title+'-'+gi}>
     <h4>{g.title}</h4>
     <nav className="pmn-grid" aria-label={g.title}>{g.items.map((i:any)=>
      <Link key={i.href} href={i.href} className={isActive(i)?'pmn-on':undefined}
       aria-current={isActive(i)?'page':undefined}
       aria-label={i.badge?`${i.label}, ${i.badge}`:i.label}>
       <Icon name={i.icon} size={20}/><span>{i.label}</span>{badge(i.badge)}
      </Link>)}
     </nav>
    </div>)}
    {children&&<div className="pmn-foot">{children}</div>}
   </div>
  </>}
  <nav className="pmn" aria-label="Panel">
   {slots.map(i=><Link key={i.href} href={i.href} className={isActive(i)?'pmn-on':undefined}
     aria-current={isActive(i)?'page':undefined}
     aria-label={i.badge?`${i.label}, ${i.badge} ${i.badgeLabel||''}`.trim():i.label}>
     <Icon name={i.icon} size={21}/><span>{i.label}</span>{badge(i.badge)}
    </Link>)}
   <button type="button" ref={moreRef} className={moreActive||open?'pmn-on':undefined}
    aria-expanded={open} aria-haspopup="dialog" aria-controls="pmn-more-sheet"
    aria-label={moreBadge?`More, ${moreBadge} alerts`:undefined}
    onClick={()=>setOpen(o=>!o)}>
    <Icon name="layers" size={21}/><span>More</span>{badge(moreBadge||undefined)}
   </button>
  </nav>
 </>;
}
