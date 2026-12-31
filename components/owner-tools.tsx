'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {matchPanelSearch} from './panel-search'; // dec31-next119

type Result={kind:string;label:string;sub:string;href:string};
type Note={label:string;href:string;tone:string};
const PAGES:Result[]=[
 ['Overview','/owner'],['Analytics','/owner/analytics'],['Revenue','/owner/revenue'],
 ['Users','/owner/users'],['Stores','/owner/stores'],['Orders','/owner/orders'],['Products','/owner/products'],['Plans','/owner/plans'],['Billing','/owner/billing'],['Apps catalogue','/owner/apps'],
 ['Themes catalogue','/owner/themes'],['Announcements','/owner/announcements'],
 ['Blog','/owner/blog'],['Newsletter','/owner/subscribers'],['Campaigns','/owner/campaigns'],['Support','/owner/support'],
 ['Activity','/owner/activity'],['Settings','/owner/settings'],
].map(([label,href])=>({kind:'Page',label,sub:'Owner panel',href}));

// Platform-owner topbar: Cmd-K search everywhere + notifications bell.
export function OwnerTools(){
 const router=useRouter();
 const [open,setOpen]=useState(false);const [q,setQ]=useState('');
 const [results,setResults]=useState<Result[]>(PAGES);const [hi,setHi]=useState(0);
 const [notes,setNotes]=useState<Note[]>([]);const [notesOpen,setNotesOpen]=useState(false);
 const [notesErr,setNotesErr]=useState(false);const [searchErr,setSearchErr]=useState(false);const searchSeq=useRef(0);
 const notesSeq=useRef(0);
 const inputRef=useRef<HTMLInputElement>(null);const rootRef=useRef<HTMLDivElement>(null);const bellRef=useRef<HTMLButtonElement>(null);const notesOpenRef=useRef(false);notesOpenRef.current=notesOpen;
 const searchBtnRef=useRef<HTMLButtonElement>(null);const openRef=useRef(false);openRef.current=open;
 // Closing search unmounted the focused input and focus fell to BODY.
 const closeSearch=()=>{setOpen(false);requestAnimationFrame(()=>searchBtnRef.current?.focus({preventScroll:true}));};
 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();
     if(openRef.current)closeSearch();else setOpen(true);}
   if(e.key==='Escape'){if(openRef.current)closeSearch();
     if(notesOpenRef.current){setNotesOpen(false);bellRef.current?.focus();}}
  };
  window.addEventListener('keydown',onKey);return ()=>window.removeEventListener('keydown',onKey);
 },[]);
 useEffect(()=>{if(open)setTimeout(()=>inputRef.current?.focus(),30);},[open]);
 useEffect(()=>{if(!notesOpen)return;const onDown=(e:PointerEvent)=>{if(rootRef.current&&!rootRef.current.contains(e.target as Node))setNotesOpen(false);};
  document.addEventListener('pointerdown',onDown);return ()=>document.removeEventListener('pointerdown',onDown);},[notesOpen]);
 const loadNotes=()=>{const seq=++notesSeq.current;
  fetch('/api/owner/notifications').then(async r=>{const d=await r.json().catch(()=>null);
   if(!r.ok||(d?.ok!==undefined&&d.ok!==true)||!Array.isArray(d?.items))throw new Error('bad');return d;})
  .then(d=>{if(seq!==notesSeq.current)return;
   // Duplicate alerts + a javascript: href rendered as real notes.
   const seen=new Set<string>();
   setNotes(d.items.filter((n:any)=>n&&typeof n.label==='string'&&n.label.trim()
     &&typeof n.href==='string'&&/^\/owner(\/|\?|$)/.test(n.href)
     &&!/[\u0000-\u0020\\]/.test(n.href)
     &&!seen.has(n.label+'|'+n.href)&&seen.add(n.label+'|'+n.href))
     .map((n:any)=>({label:n.label,href:n.href,
       tone:['alert','warn','ok'].includes(n.tone)?n.tone:'ok'})));setNotesErr(false);})
  .catch(()=>{if(seq===notesSeq.current)setNotesErr(true);});};
 useEffect(()=>{loadNotes();},[]);
 useEffect(()=>{
  const query=q.trim();const seq=++searchSeq.current;
  // Drop the previous query's server results at once — Enter during the
  // debounce must not open a ghost result for what was typed before.
  setResults(PAGES.filter(p=>matchPanelSearch(p.label,query)));setHi(0);
  if(query.length<2){setSearchErr(false);return;}
  const t=setTimeout(()=>{
   fetch(`/api/owner/search?q=${encodeURIComponent(query)}`).then(async r=>{const d=await r.json().catch(()=>null);
     if(!r.ok||(d?.ok!==undefined&&d.ok!==true)||!Array.isArray(d?.results))throw new Error('bad');return d;})
    .then(d=>{if(seq!==searchSeq.current)return; // a slow earlier reply must not overwrite newer typing
     setSearchErr(false);
     const pages=PAGES.filter(p=>matchPanelSearch(p.label,query));
     const seen=new Set(pages.map(p=>p.href));
     // Real API kinds/hrefs only (next79): a ghost result pointing
     // at /dashboard/… rendered as a store and Enter opened it.
     const extra=d.results.filter((r:any)=>r&&typeof r.label==='string'&&r.label.trim()
       &&['Store','User','Order','Product'].includes(r.kind)
       &&typeof r.href==='string'&&/^\/owner(\/|\?|$)/.test(r.href)
       &&!/[\u0000-\u0020\\]/.test(r.href)&&!seen.has(r.href)&&seen.add(r.href))
       .map((r:any)=>({kind:typeof r.kind==='string'&&r.kind?r.kind:'Result',label:r.label,
         sub:typeof r.sub==='string'?r.sub:'',href:r.href}));
     setResults([...pages,...extra]);setHi(0);})
    .catch(()=>{if(seq!==searchSeq.current)return;setSearchErr(true);
     setResults(PAGES.filter(p=>matchPanelSearch(p.label,query)));setHi(0);});
  },220);
  return ()=>clearTimeout(t);
 },[q]);
 const go=(r?:Result)=>{if(!r)return;setOpen(false);setQ('');router.push(r.href);};
 return <div className="owner-tools" ref={rootRef}>
  <style>{`
   .owner-tools{display:flex;justify-content:flex-end;gap:10px;margin-bottom:16px;position:relative;z-index:30}
   .ot-btn{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:9px 16px;border-radius:999px;cursor:pointer;
    font:inherit;font-size:14px;font-weight:600;color:#33431f;background:rgba(255,255,255,.85);
    border:1px solid rgba(190,242,100,.95);box-shadow:inset 0 1px 0 #fff,0 8px 20px rgba(101,163,13,.10);transition:transform .16s,background .16s}
   .ot-btn:hover{background:#fff;transform:translateY(-1px)}
   .ot-btn kbd{font:inherit;font-size:11px;background:#f7fee7;border:1px solid rgba(190,242,100,.95);border-bottom-width:2px;border-radius:6px;padding:1px 6px;color:#3f6212}
   .ot-bell{position:relative;padding:9px 13px}
   .ot-count{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;
    background:#dc2626;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;border:2px solid #fff}
   .ot-panel{position:absolute;top:54px;right:0;width:min(360px,calc(100vw - 32px));padding:8px;border-radius:20px;
    background:rgba(255,255,255,.97);backdrop-filter:blur(20px);border:1px solid rgba(190,242,100,.95);
    box-shadow:0 28px 60px rgba(60,90,10,.24);animation:svMenuIn .18s cubic-bezier(.22,1,.36,1) both}
   .ot-note{display:flex;align-items:center;gap:10px;min-height:44px;padding:12px;border-radius:13px;font-size:14px;font-weight:600;color:#26351a}
   .ot-note:hover{background:#f7fee7}
   .ot-dot{width:9px;height:9px;border-radius:50%;flex:none}
   .ot-empty{padding:16px;color:#7d8f66;font-size:14px;text-align:center}
   .ot-overlay{position:fixed;inset:0;z-index:9998;background:rgba(28,42,18,.34);backdrop-filter:blur(6px);
    display:grid;justify-items:center;align-items:start;padding:9vh 16px 16px}
   .ot-cmd{width:min(620px,100%);border-radius:24px;overflow:hidden;background:rgba(255,255,255,.97);
    border:1px solid rgba(190,242,100,.95);box-shadow:0 36px 90px rgba(40,60,5,.35);animation:svMenuIn .2s cubic-bezier(.22,1,.36,1) both}
   .ot-cmd input{width:100%;border:0;outline:none;padding:19px 22px;font:inherit;font-size:17px;color:#1c2a12;background:transparent}
   .ot-list{max-height:52vh;overflow-y:auto;padding:8px;border-top:1px solid rgba(190,242,100,.7)}
   .ot-item{display:flex;align-items:center;gap:12px;min-height:44px;width:100%;text-align:left;border:0;background:transparent;cursor:pointer;
    padding:11px 13px;border-radius:14px;font:inherit;color:#26351a}
   .ot-item.hi{background:linear-gradient(90deg,#ecfccb,#f7fee7)}
   .ot-kind{flex:none;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#3f6212;
    background:#ecfccb;border:1px solid #bef264;border-radius:999px;padding:3px 9px}
   .ot-item b{display:block;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
   .ot-item span.sub{display:block;font-size:12.5px;color:#7d8f66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  `}</style>
  <button type="button" ref={searchBtnRef} className="ot-btn" onClick={()=>{setNotesOpen(false);setOpen(true);}} aria-label="Search stores">
   Search stores <kbd>Ctrl K</kbd>
  </button>
  <button type="button" ref={bellRef} className="ot-btn ot-bell" aria-haspopup="menu" onClick={()=>{if(!notesOpen){loadNotes();setOpen(false);}setNotesOpen(o=>!o)}} aria-label={`Notifications${notes.length?`, ${notes.length}`:''}`} aria-expanded={notesOpen}>
   <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><path d="M10 20a2.2 2.2 0 0 0 4 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
   {notes.length>0&&<span className="ot-count">{notes.length}</span>}
  </button>
  {notesOpen&&<div className="ot-panel" role="menu">
   {notesErr?<div className="ot-empty" role="alert">Notifications could not load — not necessarily all clear.
      <br/><button type="button" className="ot-btn" style={{marginTop:10}} onClick={loadNotes}>Try again</button></div>
    :notes.length===0?<div className="ot-empty">All clear</div>
    :notes.map((n,i)=><Link key={i} href={n.href} className="ot-note" onClick={()=>setNotesOpen(false)}>
      <span className="ot-dot" style={{background:n.tone==='alert'?'#dc2626':n.tone==='warn'?'#d97706':'#65a30d'}}/>{n.label}</Link>)}
  </div>}
  {open&&<div className="ot-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)closeSearch()}}>
   <div className="ot-cmd" role="dialog" aria-modal="true" aria-label="Search stores">
    <input dir="auto" ref={inputRef} value={q} onChange={e=>setQ(e.target.value)} placeholder="Search stores, users, pages…"
     aria-label="Search stores"
     onKeyDown={e=>{
      if(e.nativeEvent.isComposing||e.keyCode===229)return; // IME candidate key (next107, cf. next85)
      if(e.key==='ArrowDown'){e.preventDefault();setHi(h=>Math.min(results.length-1,h+1));}
      else if(e.key==='ArrowUp'){e.preventDefault();setHi(h=>Math.max(0,h-1));}
      else if(e.key==='Enter'){e.preventDefault();go(results[Math.min(hi,results.length-1)]);}
     }}/>
    <div className="ot-list">
     {searchErr&&<div className="ot-empty" role="alert">Store/user search could not load — showing pages only.</div>}
     {results.length===0&&!searchErr?<div className="ot-empty">No results for “{q.trim()}”</div>
      :results.map((r,i)=><button type="button" key={`${r.href}-${r.label}-${i}`} className={`ot-item${i===hi?' hi':''}`}
        onMouseEnter={()=>setHi(i)} onClick={()=>go(r)}>
        <span className="ot-kind">{r.kind}</span>
        <span style={{minWidth:0}}><b>{r.label}</b><span className="sub">{r.sub}</span></span>
       </button>)}
    </div>
   </div>
  </div>}
 </div>;
}
