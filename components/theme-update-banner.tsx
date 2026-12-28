'use client';
import {useCallback,useEffect,useState} from 'react';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
// Seller-side: shows when owner published a newer DEFAULT theme version.
// Store snapshot is untouched until seller confirms Update here.
/* Buttons carry minHeight 44: .btn.small alone rendered 38px tall
   (next29 audit), under the 44px touch target used everywhere else. */
export function ThemeUpdateBanner({slug}:{slug:string}){
 const confirmDialog=useConfirm();
 const [info,setInfo]=useState<any>(null);const [busy,setBusy]=useState(false);
 const [loadError,setLoadError]=useState(false);const [dismissed,setDismissed]=useState(false);
 const url=`/api/dashboard/${encodeURIComponent(slug)}/theme-update`;
 const load=useCallback(async()=>{
  setLoadError(false);
  try{const r=await fetch(url);if(!r.ok)throw new Error();setInfo(await r.json());}
  catch{setLoadError(true);}
 },[url]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{
  if(!info?.updateAvailable)return;
  try{setDismissed(localStorage.getItem(`storvia:${slug}:theme-update-dismissed`)===String(info.defaultVersion));}catch{}
 },[info,slug]);
 if(loadError)return <div role="alert" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'0 0 14px',padding:'12px 16px',borderRadius:18,background:'rgba(255,255,255,.85)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Couldn’t check for theme updates.</span>
  <button type="button" className="btn small" style={{minHeight:44}} aria-label="Retry checking for theme updates" onClick={load}>Retry</button></div>;
 if(!info?.updateAvailable||dismissed)return null;
 const dismiss=()=>{setDismissed(true);
  try{localStorage.setItem(`storvia:${slug}:theme-update-dismissed`,String(info.defaultVersion));}catch{}};
 return <div role="status" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'0 0 14px',padding:'14px 18px',borderRadius:18,
  background:'linear-gradient(90deg,#ecfccb,#fef9c3)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Theme update available · v{info.storeVersion} → v{info.defaultVersion}</span>
  <button type="button" className="btn small" style={{minHeight:44}} aria-label={`Review theme update v${info.defaultVersion}`} disabled={busy} onClick={async()=>{
   if(!await confirmDialog({title:`Update theme to v${info.defaultVersion}?`,
     description:'The new default colours, fonts and shape are saved as a draft merged over your content and sections. Review it in Themes, then Publish — your live theme does not change yet.',
     confirmLabel:'Save update as draft'}))return;
   setBusy(true);
   try{const r=await fetch(url,{method:'POST'});
    const d=await r.json().catch(()=>({}));
    if(r.ok){toast.success(d.message||'Update saved as draft.');setInfo({...info,updateAvailable:false});}
    else toast.error(d.error||'Update failed.');
   }catch{toast.error('Network error.');}
   finally{setBusy(false);}
  }}>{busy?'Saving draft…':'Review update'}</button>
  <button type="button" className="btn small secondary" style={{minHeight:44}} aria-label={`Dismiss theme update v${info.defaultVersion} for now`} disabled={busy} onClick={dismiss}>Later</button>
 </div>;
}
