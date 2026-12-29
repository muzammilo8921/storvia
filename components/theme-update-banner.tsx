'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
// Seller-side: shows when owner published a newer DEFAULT theme version.
// Store snapshot is untouched until seller confirms Update here.
/* Buttons carry minHeight 44: .btn.small alone rendered 38px tall
   (next29 audit), under the 44px touch target used everywhere else. */
export function ThemeUpdateBanner({slug:slugRaw}:{slug:string}){
 const confirmDialog=useConfirm();
 const [info,setInfo]=useState<any>(null);const [busy,setBusy]=useState(false);
 const [loadError,setLoadError]=useState(false);const [dismissed,setDismissed]=useState(false);
 /* Dismiss/update unmounted the tapped button: focus fell to
    <body> (next55 probe). Keep a focusable result line. */
 const [doneMsg,setDoneMsg]=useState('');const doneRef=useRef<HTMLDivElement>(null);
 const loadingRef=useRef(false);
 useEffect(()=>{if(doneMsg)doneRef.current?.focus();},[doneMsg]);
 /* Double-tap queued two confirms (busy set only after the dialog)
    and confirming both POSTed twice; updateAvailable "false" is
    truthy and object versions printed [object Object] (next51). */
 const actingRef=useRef(false);
 const slug=typeof slugRaw==='string'?slugRaw.trim():'';
 const url=`/api/dashboard/${encodeURIComponent(slug)}/theme-update`;
 const load=useCallback(async()=>{
  if(loadingRef.current)return; /* Retry double-tap = two checks */
  if(!slug){setLoadError(true);return;}
  loadingRef.current=true;setLoadError(false);
  try{const r=await fetch(url);if(!r.ok)throw new Error();
   const j=await r.json();
   if(!j||typeof j!=='object'||Array.isArray(j)||j.ok===false)throw new Error();
   /* Negative/huge versions printed "v-2 → v100000000000000000000",
      and known reversed versions read "update v5 → v3" (next55
      probe) — implausible = unknown, reversed = no update. */
   const ver=(v:any)=>{const n=typeof v==='boolean'||v==null||v===''||typeof v==='object'?NaN:Number(v);
    return Number.isFinite(n)&&n>=1&&n<=100000?Math.round(n):null;};
   const storeVersion=ver(j.storeVersion),defaultVersion=ver(j.defaultVersion);
   const claimed=j.updateAvailable===true||j.updateAvailable===1
     ||(typeof j.updateAvailable==='string'&&['true','1'].includes(j.updateAvailable.trim().toLowerCase()));
   setInfo({updateAvailable:claimed
     &&!(storeVersion!=null&&defaultVersion!=null&&defaultVersion<=storeVersion),
    storeVersion,defaultVersion});}
  catch{setLoadError(true);}
  finally{loadingRef.current=false;}
 },[url,slug]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{
  if(!info?.updateAvailable)return;
  try{setDismissed(localStorage.getItem(`storvia:${slug}:theme-update-dismissed`)===String(info.defaultVersion));}catch{}
 },[info,slug]);
 if(loadError)return <div role="alert" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'0 0 14px',padding:'12px 16px',borderRadius:18,background:'rgba(255,255,255,.85)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Couldn’t check for theme updates.</span>
  <button type="button" className="btn small" style={{minHeight:44}} aria-label="Retry checking for theme updates" onClick={load}>Retry</button></div>;
 if(doneMsg)return <div ref={doneRef} tabIndex={-1} role="status" style={{margin:'0 0 14px',padding:'12px 16px',borderRadius:18,background:'rgba(255,255,255,.85)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>{doneMsg}</div>;
 if(!info?.updateAvailable||dismissed)return null;
 const dismiss=()=>{setDismissed(true);setDoneMsg('Theme update dismissed for now.');
  try{localStorage.setItem(`storvia:${slug}:theme-update-dismissed`,String(info.defaultVersion));}catch{}};
 return <div role="status" style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'0 0 14px',padding:'14px 18px',borderRadius:18,
  background:'linear-gradient(90deg,#ecfccb,#fef9c3)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Theme update available{info.storeVersion!=null&&info.defaultVersion!=null?` · v${info.storeVersion} → v${info.defaultVersion}`:''}</span>
  <button type="button" className="btn small" style={{minHeight:44}} aria-label={info.defaultVersion!=null?`Review theme update v${info.defaultVersion}`:'Review theme update'} disabled={busy} onClick={async()=>{
   if(actingRef.current)return;actingRef.current=true;
   try{
   if(!await confirmDialog({title:info.defaultVersion!=null?`Update theme to v${info.defaultVersion}?`:'Update theme?',
     description:'The new default colours, fonts and shape are saved as a draft merged over your content and sections. Review it in Themes, then Publish — your live theme does not change yet.',
     confirmLabel:'Save update as draft'}))return;
   setBusy(true);
   try{const r=await fetch(url,{method:'POST'});
    const d=await r.json().catch(()=>({}));
    /* 200 {ok:false} toasted success and hid the banner though
       no draft was saved (next51 probe shape). */
    if(r.ok&&d?.ok!==false){const m=typeof d.message==='string'&&d.message?d.message:'Update saved as draft.';
     toast.success(m);setDoneMsg(m+' Review it in Themes, then Publish.');setInfo({...info,updateAvailable:false});}
    else toast.error(typeof d.error==='string'&&d.error?d.error:'Update failed — your live theme is unchanged.');
   }catch{toast.error('Network error — your live theme is unchanged.');}
   finally{setBusy(false);}
   }finally{actingRef.current=false;}
  }}>{busy?'Saving draft…':'Review update'}</button>
  <button type="button" className="btn small secondary" style={{minHeight:44}} aria-label={info.defaultVersion!=null?`Dismiss theme update v${info.defaultVersion} for now`:'Dismiss theme update for now'} disabled={busy} onClick={dismiss}>Later</button>
 </div>;
}
