'use client';
import {useEffect,useState} from 'react';
import {toast} from './toast';
// Seller-side: shows when owner published a newer DEFAULT theme version.
// Store snapshot is untouched until seller clicks Update.
export function ThemeUpdateBanner({slug}:{slug:string}){
 const [info,setInfo]=useState<any>(null);const [busy,setBusy]=useState(false);
 useEffect(()=>{fetch(`/api/dashboard/${slug}/theme-update`).then(r=>r.ok?r.json():null).then(setInfo).catch(()=>{});},[slug]);
 if(!info?.updateAvailable)return null;
 return <div role="status" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'0 0 14px',padding:'14px 18px',borderRadius:18,
  background:'linear-gradient(90deg,#ecfccb,#fef9c3)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Theme update available · v{info.storeVersion} → v{info.defaultVersion}. Your content & sections stay.</span>
  <button type="button" className="btn small" disabled={busy} onClick={async()=>{
   setBusy(true);
   try{const r=await fetch(`/api/dashboard/${slug}/theme-update`,{method:'POST'});
    const d=await r.json().catch(()=>({}));
    if(r.ok){toast.success(d.message||'Theme updated.');setInfo({...info,updateAvailable:false});setTimeout(()=>location.reload(),700);}
    else toast.error(d.error||'Update failed.');
   }catch{toast.error('Network error.');}
   setBusy(false);
  }}>{busy?'Updating…':'Update theme'}</button>
 </div>;
}
