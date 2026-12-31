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
   /* GET has no ok field; ok:'false' rendered a ghost banner (next76). */
   if(!j||typeof j!=='object'||Array.isArray(j)||('ok' in j&&j.ok!==true))throw new Error();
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
  /* Unknown version dismissed as the literal "null" hid every
     later unknown-version update forever (next61 probe). */
  try{setDismissed(info.defaultVersion!=null
   &&localStorage.getItem(`storvia:${slug}:theme-update-dismissed`)===String(info.defaultVersion));}catch{}
 },[info,slug]);
 if(loadError)return <div role="alert" className="sv-th-banner" style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',margin:'0 0 16px',padding:'16px',borderRadius:24,background:'rgba(255,255,255,.85)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Couldn’t check for theme updates.</span>
  <button type="button" className="btn small" style={{minHeight:48}} aria-label="Retry checking for theme updates" onClick={load}>Retry</button></div>;
 if(doneMsg)return <div ref={doneRef} tabIndex={-1} role="status" className="sv-th-banner" style={{margin:'0 0 16px',padding:'16px',borderRadius:24,background:'rgba(255,255,255,.85)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>{doneMsg}</div>;
 if(!info?.updateAvailable||dismissed)return null;
 const dismiss=()=>{setDismissed(true);setDoneMsg('Theme update dismissed for now.');
  try{if(info.defaultVersion!=null)localStorage.setItem(`storvia:${slug}:theme-update-dismissed`,String(info.defaultVersion));}catch{}};
 return <div role="status" className="sv-th-banner" style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',margin:'0 0 16px',padding:'16px',borderRadius:24,
  background:'linear-gradient(90deg,#ecfccb,#fef9c3)',border:'1px solid #bef264',color:'#365314',fontWeight:650}}>
  <span>Theme update available{info.storeVersion!=null&&info.defaultVersion!=null?` · v${info.storeVersion} → v${info.defaultVersion}`:''}</span>
  <button type="button" className="btn small" style={{minHeight:48}} aria-label={info.defaultVersion!=null?`Review theme update v${info.defaultVersion}`:'Review theme update'} disabled={busy} onClick={async()=>{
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
    /* Server message printed raw: corrupt "JazzCash Rs 999,999
       refunded…" + 300 chars read as fact (next61 probe). Own words. */
    /* Echo must name this update: draftId:{} + version:999 read
       "Update saved as draft" and hid the banner (next76). Draft =
       string id + the offered version; already = no draft + the
       store version already on screen. */
    const wholeVer=(v:any)=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=100000;
    const draftOk=typeof d?.draftId==='string'&&!!d.draftId
     &&(info.defaultVersion!=null?d.version===info.defaultVersion:wholeVer(d.version));
    const alreadyOk=!d?.draftId
     &&(info.storeVersion!=null?d?.version===info.storeVersion:wholeVer(d?.version));
    /* Draft id/version right but status:"live" +
       themeVersion:999 + another store's slug read "Update
       saved as draft" and hid the banner (next80 probe) —
       present identity/state must be this store's draft. */
    /* Draft id/version right but status:"already_up_to_date" +
       pending:true + action:"dismiss" read "Update saved as
       draft" and hid the banner (next83 probe) — status must
       fit the branch claimed, pending/action must agree. */
    /* Draft right but error + success:false + failed/dismissed
       read "Update saved as draft", banner hid (next84). */
    const aliasBad=(typeof d?.error==='string'&&!!d.error.trim())
     ||d?.success===false||d?.failed===true||d?.dismissed===true
     ||(d?.status!=null&&((draftOk&&d.status!=='draft')
       ||(alreadyOk&&!draftOk&&d.status!=='already_up_to_date')
       ||(!draftOk&&!alreadyOk&&d.status!=='draft'&&d.status!=='already_up_to_date')))
     ||(d?.pending!=null&&d.pending!==false)
     ||(d?.confirming!=null&&d.confirming!==false)
     ||(d?.action!=null&&(typeof d.action!=='string'
       ||!['theme-update','theme_update','update'].includes(d.action.trim().toLowerCase())))
     ||(['themeVersion','defaultVersion','newVersion'].some(k=>d?.[k]!=null
       &&info.defaultVersion!=null&&d[k]!==info.defaultVersion))
     ||(['slug','storeSlug'].some(k=>d?.[k]!=null&&String(d[k]).trim()!==slug))
     /* store_id:other + theme_id:other-draft beside a right
        draftId/version read "Update saved as draft" and hid
        the banner (next81 probe) — snake twins must agree;
        the API returns no store id. */
     ||(['store_id','storeId'].some(k=>d?.[k]!=null))
     ||(['draft_id','themeId','theme_id'].some(k=>d?.[k]!=null&&String(d[k])!==String(d?.draftId??'')));
    if(r.ok&&d?.ok===true&&(draftOk||alreadyOk)&&!aliasBad){const m=draftOk?'Update saved as draft.':'Already up to date.';
     toast.success(m);setDoneMsg(m+(draftOk?' Review it in Themes, then Publish.':''));setInfo({...info,updateAvailable:false});}
    else if(r.ok&&d?.ok===true)toast.error('Update could not be confirmed — your live theme is unchanged. Check Themes before trying again.');
    /* Server error printed raw (corrupt invented text read as
       fact) — own words, like the success branch. */
    else toast.error('Update failed — your live theme is unchanged.');
   }catch{toast.error('Network error — your live theme is unchanged.');}
   finally{setBusy(false);}
   }finally{actingRef.current=false;}
  }}>{busy?'Saving draft…':'Review update'}</button>
  <button type="button" className="btn small secondary" style={{minHeight:48}} aria-label={info.defaultVersion!=null?`Dismiss theme update v${info.defaultVersion} for now`:'Dismiss theme update for now'} disabled={busy} onClick={dismiss}>Later</button>
 </div>;
}
