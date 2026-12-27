'use client';
// Owner Settings tabs: desktop left rail; <=1180px collapsed to the active
// tab + one toggle, so content is first — not an 8-tab wall (mirrors the
// seller SettingsNav collapse).
import {useState} from 'react';
import Link from 'next/link';

export type OwnerTab={id:string;label:string;icon:string;hint:string};
export function OwnerSettingsNav({tabs,tab,status}:{tabs:OwnerTab[];tab:string;status:Record<string,string>}){
  const [open,setOpen]=useState(false);
  return <aside className={`set-side${open?' set-open':' set-closed'}`}>
    <style>{`
     .set-toggle{display:none}
     @media(max-width:1180px){
      .set-toggle{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;
       border-radius:999px;border:1px solid rgba(101,163,13,.45);background:#fff;
       font:inherit;font-weight:800;cursor:pointer;margin:0 0 8px}
      .set-closed .set-nav .set-link:not(.on){display:none}
     }
    `}</style>
    <h2>Settings</h2>
    <button type="button" className="set-toggle" aria-expanded={open}
      onClick={()=>setOpen(v=>!v)}>{open?'Hide settings tabs':'All settings tabs'} {open?'▴':'▾'}</button>
    <nav className="set-nav" aria-label="Settings">
      {tabs.map(t=>(
        <Link key={t.id} href={`/owner/settings?tab=${t.id}`}
          className={`set-link${tab===t.id?' on':''}`} aria-current={tab===t.id?'page':undefined}>
          <span aria-hidden>{t.icon}</span>
          <span>{t.label}<small style={{display:'block',fontWeight:500,opacity:.65,fontSize:11.5}}>{t.hint}</small></span>
          {status[t.id]&&<span className="n">{status[t.id]}</span>}
        </Link>
      ))}
    </nav>
  </aside>;
}
