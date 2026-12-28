'use client';
// Owner Settings tabs: desktop left rail; <=1180px collapsed to the active
// tab + one toggle, so content is first — not an 8-tab wall (mirrors the
// seller SettingsNav collapse).
import {useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {matchesSettingsQuery} from '@/lib/settings-search';
// Same search the seller Settings has: owner tabs were the only panel
// settings with no way to find e.g. OTP/password except reading all 8.
const KEYWORDS:Record<string,string>={
 general:'site name signups maintenance pause band chutti holiday live',
 payments:'stripe subscription money paisa card pay plan price billing',
 email:'email otp code sender smtp app password mail bhejna',
 owners:'owners who panel access admin team',
 password:'password change reset my login',
 integrations:'vercel storage blob domain site connect integration',
 cron:'cron scheduled jobs run now schedule timing',
 features:'features index all tools shortcuts',
};

export type OwnerTab={id:string;label:string;icon:string;hint:string};
export function OwnerSettingsNav({tabs,tab,status}:{tabs:OwnerTab[];tab:string;status:Record<string,string>}){
  const [open,setOpen]=useState(false);
  const [q,setQ]=useState('');const router=useRouter();const searchRef=useRef<HTMLInputElement>(null);
  const query=q.trim().toLowerCase();
  const shown=tabs.filter(t=>matchesSettingsQuery(t.label+' '+t.hint+' '+(KEYWORDS[t.id]||''),query));
  const first=shown[0];const expanded=open||!!query;
  return <aside className={`set-side${expanded?' set-open':' set-closed'}`}>
    <style>{`
     .set-toggle{display:none}
     @media(max-width:1180px){
      .set-toggle{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;
       border-radius:999px;border:1px solid rgba(101,163,13,.45);background:#fff;
       font:inherit;font-weight:800;cursor:pointer;margin:0 0 8px}
      .set-closed .set-nav .set-link:not(.on){display:none}
      .set-closed .set-search{display:none}
     }
    `}</style>
    <h2>Settings</h2>
    <button type="button" className="set-toggle" aria-expanded={open}
      onClick={()=>setOpen(v=>!v)}>{expanded?'Hide settings tabs':'All settings tabs'} {expanded?'▴':'▾'}</button>
    <input ref={searchRef} className="input set-search" type="search" aria-label="Search settings tabs" placeholder="Search settings — e.g. otp, stripe, password…"
      value={q} onChange={e=>setQ(e.target.value)}
      onKeyDown={e=>{if(e.key==='Escape')setQ('');
        if(e.key==='Enter'&&first){e.preventDefault();
          router.push(`/owner/settings?tab=${first.id}`)}}}/>
    {query&&first&&<p className="muted" role="status" style={{fontSize:12.5,margin:'2px 6px 8px'}}>
      “{q.trim()}” → <b>{first.label}</b> tab{shown.length>1?` (${shown.length} matches below)`:''}. Press Enter to open.</p>}
    <nav className="set-nav" aria-label="Settings">
      {shown.map(t=>(
        <Link key={t.id} href={`/owner/settings?tab=${t.id}`}
          className={`set-link${tab===t.id?' on':''}`} aria-current={tab===t.id?'page':undefined}>
          <span aria-hidden>{t.icon}</span>
          <span>{t.label}<small style={{display:'block',fontWeight:500,opacity:.65,fontSize:11.5}}>{t.hint}</small></span>
          {status[t.id]&&<span className="n">{status[t.id]}</span>}
        </Link>
      ))}
      {shown.length===0&&<span className="muted" role="status">Nothing in Settings matches “{q.trim()}” — try “otp”, “stripe” or “password”. <button type="button"
        className="btn small secondary" style={{minHeight:44}} onClick={()=>{setQ('');searchRef.current?.focus()}}>Show all settings</button></span>}
    </nav>
  </aside>;
}
