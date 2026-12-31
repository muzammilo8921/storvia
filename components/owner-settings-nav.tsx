'use client';
// Owner Settings tabs: desktop left rail; <=1180px collapsed to the active
// tab + one toggle, so content is first — not an 8-tab wall (mirrors the
// seller SettingsNav collapse).
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';

import {matchesSettingsQuery,settingsQueryScore} from '@/lib/settings-search';
import {useTabPill} from './tab-pill';
// Same search the seller Settings has: owner tabs were the only panel
// settings with no way to find e.g. OTP/password except reading all 8.
const KEYWORDS:Record<string,string>={
 general:'site name signups maintenance pause band chutti holiday live',
 payments:'stripe subscription money paisa card pay plan price billing',
 email:'email otp code sender smtp app password mail bhejna whatsapp gateway meta twilio template',
 owners:'owners who panel access admin team',
 password:'password change reset my login forgot reset bhool',
 integrations:'vercel storage blob domain site connect integration backup download export health data copy mehfooz',
 cron:'cron scheduled jobs run now schedule timing',
 features:'features index all tools shortcuts',
};

export type OwnerTab={id:string;label:string;icon:string;hint:string};
export function OwnerSettingsNav({tabs:rawTabs,tab,status:rawStatus}:{tabs:OwnerTab[];tab:string;status:Record<string,string>}){
  const [open,setOpen]=useState(false);
  // dec30-next85: a null/duplicate tab or status:null crashed the
  // rail or listed a ghost OTP tab beside the real one.
  const tabs=(()=>{const seen=new Set<string>();
    return (Array.isArray(rawTabs)?rawTabs:[])
     .filter((t:any)=>t&&typeof t==='object'&&typeof t.id==='string'&&t.id
       &&typeof t.label==='string'&&t.label&&!seen.has(t.id)&&!!seen.add(t.id))
     .map((t:any)=>({id:t.id,label:t.label,
       icon:typeof t.icon==='string'?t.icon:'•',
       hint:typeof t.hint==='string'?t.hint:''}));})();
  const status:Record<string,string>={};
  if(rawStatus&&typeof rawStatus==='object')
    for(const[k,v]of Object.entries(rawStatus as any))
      if(typeof v==='string'&&v)status[k]=v;
  const [q,setQ]=useState('');const searchRef=useRef<HTMLInputElement>(null);
  const navRef=useRef<HTMLElement>(null);const toggleRef=useRef<HTMLButtonElement>(null);
  // Same-page tab switch keeps this nav mounted: a search typed on
  // one tab must not hide the tabs on the next (ghost filter).
  useEffect(()=>{setQ('')},[tab]);
  const query=q.trim().toLowerCase();
  const shown=tabs.filter(t=>matchesSettingsQuery(t.label+' '+t.hint+' '+(KEYWORDS[t.id]||''),query))
    .sort((a,b)=>settingsQueryScore(b.label,b.hint+' '+(KEYWORDS[b.id]||''),query)
      -settingsQueryScore(a.label,a.hint+' '+(KEYWORDS[a.id]||''),query));
  const first=shown[0];const expanded=open||!!query;
  const {pill,activeStyle,linkStyle}=useTabPill(navRef,[tab,expanded,query]);
  const expandedRef=useRef(expanded);expandedRef.current=expanded;
  // Resize past 1180 hid the focused search/toggle (focus to body).
  useEffect(()=>{
    const mq=window.matchMedia('(max-width:1180px)');
    // The browser may blur the hidden toggle BEFORE the mq event
    // fires, so remember which rail control last held focus.
    let lastRail:HTMLElement|null=null;
    const onFocus=(e:FocusEvent)=>{
      if(e.target===searchRef.current||e.target===toggleRef.current)
        lastRail=e.target as HTMLElement;};
    document.addEventListener('focusin',onFocus);
    const onChange=()=>{
      const ae=document.activeElement;
      const rail=ae===searchRef.current||ae===toggleRef.current?ae:lastRail;
      if(mq.matches&&rail===searchRef.current&&!expandedRef.current)
        setOpen(true);
      else if(!mq.matches&&rail===toggleRef.current)
        requestAnimationFrame(()=>searchRef.current?.focus({preventScroll:true}));
    };
    mq.addEventListener('change',onChange);
    return ()=>{mq.removeEventListener('change',onChange);
      document.removeEventListener('focusin',onFocus);};
  },[]);
  return <aside className={`set-side${expanded?' set-open':' set-closed'}`}>
    <style>{`
     .set-toggle{display:none}
     @media(max-width:1180px){
      .set-toggle{display:inline-flex;align-items:center;min-height:48px;padding:8px 16px;
       border-radius:999px;border:1px solid rgba(101,163,13,.45);background:#fff;
       font:inherit;font-weight:800;cursor:pointer;margin:0 0 8px}
      .set-closed .set-nav .set-link:not(.on){display:none}
      .set-closed .set-search{display:none}
     }
    `}</style>
    <h2>Settings</h2>
    {/* Hide must clear a search too (expanded=open||query), like seller
        Settings — the old toggle flipped `open` and Hide did nothing. */}
    <button ref={toggleRef} type="button" className="set-toggle" aria-expanded={expanded}
      onClick={()=>{if(expanded){setOpen(false);setQ('');}else setOpen(true);}}>{expanded?'Hide settings tabs':'All settings tabs'} {expanded?'▴':'▾'}</button>
    <input dir="auto" ref={searchRef} className="input set-search" type="search" enterKeyHint="search" aria-label="Search settings tabs" placeholder="Search settings — e.g. otp, stripe, password…"
      value={q} onChange={e=>setQ(e.target.value)}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||e.keyCode===229)return; // IME candidate key
        if(e.key==='Escape'){setQ('');
          if(window.matchMedia('(max-width:1180px)').matches)
            requestAnimationFrame(()=>toggleRef.current?.focus());}
        if(e.key==='Enter'&&first){e.preventDefault();
          if(tab===first.id)return; // already here: no guard prompt for staying
          // Click the real tab link so the unsaved-changes guard runs;
          // router.push jumped straight past it and discarded edits.
          navRef.current?.querySelector<HTMLAnchorElement>(
            `a[href="/owner/settings?tab=${first.id}"]`)?.click();}}}/>
    {query&&first&&<p className="muted" role="status" style={{fontSize:13,margin:'8px 8px',overflowWrap:'anywhere'}}>
      “{q.trim().slice(0,60)}{q.trim().length>60?'…':''}” → <b>{first.label}</b> tab{shown.length>1?` (${shown.length} matches below)`:''}. Press Enter to open.</p>}
    <nav ref={navRef} className="set-nav" aria-label="Settings" style={{position:'relative'}}>{pill}
      {shown.map(t=>(
        <Link key={t.id} href={`/owner/settings?tab=${t.id}`}
          className={`set-link${tab===t.id?' on':''}`} aria-current={tab===t.id?'page':undefined} style={tab===t.id?activeStyle:linkStyle}>
          <span aria-hidden>{t.icon}</span>
          <span>{t.label}<small style={{display:'block',fontWeight:500,opacity:.65,fontSize:13}}>{t.hint}</small></span>
          {status[t.id]&&<span className="n">{status[t.id]}</span>}
        </Link>
      ))}
      {shown.length===0&&<span className="muted" role="status" style={{overflowWrap:'anywhere'}}>Nothing in Settings matches “{q.trim().slice(0,60)}{q.trim().length>60?'…':''}” — try “otp”, “stripe” or “password”. <button type="button"
        className="btn small secondary" style={{minHeight:48}} onClick={()=>{setQ('');searchRef.current?.focus()}}>Show all settings</button></span>}
    </nav>
  </aside>;
}
