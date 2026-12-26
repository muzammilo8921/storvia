'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ShopifyThemeEditor} from './shopify-theme-editor';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import styles from './themes-home.module.css';

type Props=React.ComponentProps<typeof ShopifyThemeEditor>&{canManage?:boolean};
type LiveDoc={theme:any;sections:any[];header:any;footer:any};

/** Themes home: sidebar list (9) → Activate (non-active; disabled on the
 *  active one) → Customize (active only) → editor. The live document is
 *  kept in state and updated on every activate/publish, so Customize
 *  always opens the theme that is actually live — never the stale
 *  server props from before an Activate (which Publish would revert to). */
export function ThemesHome(props:Props){
 const router=useRouter();const confirmDialog=useConfirm();
 const canManage=props.canManage!==false;
 const presets=props.presets?.length?props.presets:THEME_PRESETS;
 const [view,setView]=useState<'list'|'editor'>('list');
 const [live,setLive]=useState<LiveDoc>({theme:props.initialTheme,
  sections:props.initialSections,header:props.initialHeader,footer:props.initialFooter});
 const [library,setLibrary]=useState<any>(props.initialLibrary||null);
 const [editorKey,setEditorKey]=useState(0);
 const activeKey:string=live.theme?.preset||'';
 const [selected,setSelected]=useState<string>(activeKey||presets[0]?.key||'');
 const [drafts,setDrafts]=useState<any[]>(props.initialLibrary?.drafts||[]);
 const [busy,setBusy]=useState('');const [pw,setPw]=useState('');
 const [err,setErr]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const pwRef=useRef<HTMLInputElement>(null);
 /* Mobile: password sits below the preview, so a missing-password
    Activate must take the seller to the field, not just error above. */
 function needPw(){setErr('Enter your password to Activate — we took you to the field. Then tap Activate again.');toast.error('Enter your password to Activate this theme.');pwRef.current?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>pwRef.current?.focus({preventScroll:true}),350);}
 /* Active theme may be custom/imported or owner-disabled, so it is not in
    the picker list: still show it (first) with its Customize button. */
 const activeEntry=activeKey&&!presets.some((p:any)=>p.key===activeKey)
  ?{key:activeKey,name:live.theme?.themeName||'Current theme',
    desc:'Live — shoppers see this',theme:live.theme,custom:true}:null;
 const list=activeEntry?[activeEntry,...presets]:presets;
 const sel=list.find((p:any)=>p.key===selected)
  ||list.find((p:any)=>p.key===activeKey)||list[0];

 async function refreshLibrary(){
  const lib=await fetch(`/api/dashboard/${props.slug}/themes`)
   .then(x=>x.ok?x.json():null).catch(()=>null);
  if(lib){setLibrary(lib);setDrafts(lib.drafts||[]);}
  return lib;
 }
 function applyLive(payload:any){
  if(!payload?.theme)return;
  setLive({theme:payload.theme,sections:payload.sections||live.sections,
   header:payload.header||live.header,footer:payload.footer||live.footer});
  setSelected(payload.theme.preset||'custom');
 }
 async function publishDraftId(id:string){
  const r=await fetch(`/api/dashboard/${props.slug}/themes/${id}/publish`,
   {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:pw})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||'Activate failed.');
  setPw('');return d;
 }
 async function activatePreset(p:any){
  if(busy||!canManage||p.key===activeKey)return;
  if(!pw){needPw();return;}
  if(!await confirmDialog({title:`Activate ${p.name}?`,
   description:'Shoppers will see this theme right away. Your sections stay, and a backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Activate'}))return;
  setBusy(p.key);setErr('');
  try{
   const payload={theme:{...live.theme,...p.theme,themeName:p.name,
     themeVersion:p.version||1,
     // Keep a seller-uploaded hero; a previous preset's hero art must not
     // leak into the newly activated theme.
     ...(live.theme?.heroImage
      &&!list.some((x:any)=>x.theme?.heroImage===live.theme.heroImage)
      &&!String(live.theme.heroImage).startsWith('/themes/')
      ?{heroImage:live.theme.heroImage}:{})},
    sections:live.sections,header:live.header,footer:live.footer};
   const r=await fetch(`/api/dashboard/${props.slug}/themes`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:p.name,payload})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Activate failed.');
   const pub=await publishDraftId(d.theme.id);
   applyLive(pub.theme?.payload||payload);
   await refreshLibrary(); // previous live is now a draft in the list
   toast.success(`${p.name} is now Live — shoppers see it.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
  finally{setBusy('')}
 }
 async function activateDraft(d:any){
  if(busy||!canManage)return;
  if(!pw){needPw();return;}
  if(!await confirmDialog({title:`Activate “${d.name}”?`,
   description:'Shoppers will see this draft right away. A backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Activate'}))return;
  setBusy(d.id);setErr('');
  try{
   const pub=await publishDraftId(d.id);
   applyLive(pub.theme?.payload||d.payload);
   await refreshLibrary();
   toast.success(`“${d.name}” is now Live — shoppers see it.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
  finally{setBusy('')}
 }
 async function previewDraft(d:any){
  if(busy||!canManage)return;
  setBusy('preview-'+d.id);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${props.slug}/themes/${d.id}/preview-link`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(data.error||'Preview link failed.');
   const url=window.location.origin+data.url;
   try{await navigator.clipboard.writeText(url);
    toast.success('Preview link copied — anyone with it can view this draft for 7 days. Shoppers still see the Live theme.');}
   catch{setErr('Copy this preview link: '+url);}
  }catch(e:any){setErr(e?.message||'Preview link failed.');toast.error(e?.message||'Preview link failed.')}
  finally{setBusy('')}
 }
 async function restoreBackup(snap:any){
  if(busy||!canManage)return;
  if(!await confirmDialog({title:`Restore “${snap.name||'backup'}”?`,
   description:'It comes back as a draft. Your Live theme does not change until you Activate the draft.',
   confirmLabel:'Restore as draft'}))return;
  setBusy('restore-'+snap.id);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${props.slug}/themes/snapshots/${snap.id}/restore`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(data.error||'Restore failed.');
   await refreshLibrary();
   toast.success('Backup restored as a draft — preview it, then Activate. Live theme unchanged.');
   router.refresh();
  }catch(e:any){setErr(e?.message||'Restore failed.');toast.error(e?.message||'Restore failed.')}
  finally{setBusy('')}
 }
 async function importZip(file:File){
  if(!canManage)return;
  if(!/\.zip$/i.test(file.name)){setErr('Upload a .zip file.');return}
  if(file.size>25*1024*1024){setErr('Theme zip is too large (max 25 MB).');return}
  setBusy('import');setErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${props.slug}/theme-import`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Import failed.');
   toast.success('Theme imported as a draft — shoppers still see the Live theme. Preview it, then Activate.');
   await refreshLibrary();
   router.refresh();
  }catch(e:any){setErr(e?.message||'Import failed.')}
  finally{setBusy('')}
 }
 function openEditor(){
  if(!canManage)return;
  setEditorKey(k=>k+1); // fresh editor on the current live document
  setView('editor');
 }

 /* The editor is a fixed fullscreen takeover: a bar above it here was
    hidden underneath (yet still keyboard-focusable) and its ← Themes
    button unreachable. The editor's own back arrow returns via onBack
    after its unsaved-draft check. Customize opens only for the active
    theme (actions() below); drafts get Activate only. */
 if(view==='editor')return <ShopifyThemeEditor key={editorKey} {...props}
   onBack={()=>setView('list')}
   initialTheme={live.theme} initialSections={live.sections}
   initialHeader={live.header} initialFooter={live.footer}
   initialLibrary={library}
   onPublished={(payload:any)=>{applyLive(payload);refreshLibrary();}}/>;

 const actions=(p:any,big=false)=>{
  const isActive=p.key===activeKey;
  return <>
   {isActive
    ?(big?<button type="button" className={styles.activateBig}
      disabled aria-disabled="true">✓ Active</button>:null)
    :<button type="button" className={big?styles.activateBig:styles.activate}
      disabled={!!busy||!canManage}
      title="Make this theme Live on your store"
      onClick={()=>activatePreset(p)}>
      {busy===p.key?'Activating…':'Activate'}</button>}
   {isActive&&canManage&&<button type="button"
    className={big?styles.customizeBig:styles.customize}
    title="Edit the active theme — sections, colours, text"
    onClick={openEditor}>Customize</button>}
  </>;
 };

 return <div className={styles.wrap}>
  <aside className={styles.side} aria-label="Themes">
   <div className={styles.sideHead}><h2>Themes</h2>
    {canManage&&<><button type="button" className={styles.importBtn} disabled={busy==='import'}
     onClick={()=>fileRef.current?.click()}>{busy==='import'?'Importing…':'Import'}</button>
    <input ref={fileRef} type="file" accept=".zip" hidden aria-label="Import theme zip"
     onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)importZip(f)}}/></>}
   </div>
   <p className={styles.note} style={{margin:'0 4px 8px'}}>
    <b>1.</b> Activate a theme &nbsp;·&nbsp; <b>2.</b> Customize the active one</p>
   {canManage&&<><label htmlFor="themes-pw" className={styles.note}
     style={{display:'block',margin:'0 4px 4px'}}>Password — only to activate</label>
    <input ref={pwRef} id="themes-pw" type="password" autoComplete="current-password" value={pw}
     onChange={e=>setPw(e.target.value)} placeholder="Password to activate"
     aria-label="Password to activate a theme"
     style={{width:'100%',boxSizing:'border-box',minHeight:44,margin:'0 0 10px',padding:'10px 12px',borderRadius:12,border:'1px solid rgba(63,98,18,.35)',font:'inherit',fontSize:16}}/></>}
   {!canManage&&<p className={styles.note}>Owner/admin only — you can view themes, not change them.</p>}
   <nav className={styles.list}>
    {list.map((p:any)=>{
     const isActive=p.key===activeKey;
     return <div key={p.key} className={styles.item+(sel?.key===p.key?' '+styles.sel:'')+(isActive?' '+styles.isActive:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={sel?.key===p.key}
       onClick={()=>setSelected(p.key)}>
       <img src={(p as any).custom&&live.theme?.heroImage?live.theme.heroImage:themeImage(p.key).src}
        alt="" loading="lazy" width={56} height={40}/>
       <span className={styles.itemText}><b>{p.name}</b>
        {isActive?<span className={styles.activePill}>● Live — shoppers see this</span>
         :<span className={styles.desc}>{p.desc}</span>}</span>
      </button>
      {actions(p)}
     </div>})}
    {drafts.length>0&&<><div className={styles.group+' '+styles.groupDraft}>Drafts — shoppers do not see these</div>
     {drafts.map((d:any)=><div key={d.id} className={styles.item+' '+styles.draftItem}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>◐</span>
       <span className={styles.itemText}><b>{d.name}</b><span className={styles.desc}>Draft — shoppers do not see this</span></span></span>
      <span className={styles.rowBtns}>
       <button type="button" className={styles.previewBtn} disabled={!!busy||!canManage}
        onClick={()=>previewDraft(d)}>{busy==='preview-'+d.id?'Copying…':'Preview'}</button>
       <button type="button" className={styles.activate} disabled={!!busy||!canManage}
        onClick={()=>activateDraft(d)}>{busy===d.id?'Activating…':'Activate'}</button>
      </span>
     </div>)}</>}
    {(library?.snapshots?.length>0)&&<><div className={styles.group+' '+styles.groupBackup}>Backups — saved before each change</div>
     {library.snapshots.map((snap:any)=><div key={snap.id} className={styles.item+' '+styles.draftItem+' '+styles.backupItem}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>↺</span>
       <span className={styles.itemText}><b>{snap.name||'Backup'}</b>
        <span className={styles.desc}>Backup · {new Date(snap.createdAt).toLocaleDateString()}</span></span></span>
      <button type="button" className={styles.previewBtn} disabled={!!busy||!canManage}
       onClick={()=>restoreBackup(snap)}>{busy==='restore-'+snap.id?'Restoring…':'Restore'}</button>
     </div>)}</>}
   </nav>
  </aside>
  <main className={styles.main}>
   {err&&<p role="alert" className={styles.err}>{err}</p>}
   {sel&&<>
    <div className={styles.mainHead}>
     <div><h2>{sel.name}</h2><p>{sel.desc}</p></div>
     {actions(sel,true)}
    </div>
    <p className={styles.statusLine} role="status">{sel.key===activeKey
     ?'● Live — shoppers see this theme now. Customize edits a Draft first; Make Live applies it.'
     :'Not Live — shoppers still see your Live theme. Activate makes this one Live, then Customize appears.'}</p>
    {!canManage&&<p className={styles.note} style={{margin:'0 0 10px'}}>
      Owner/admin only — you can view themes, not change them.</p>}
    <img className={styles.preview}
     src={(sel as any).custom&&live.theme?.heroImage?live.theme.heroImage:themeImage(sel.key).src}
     width={1200} height={800} alt={`${sel.name} theme preview`}/>
    <p className={styles.note} style={{margin:'8px 0 0'}}>Theme picture — your products and text stay yours.{sel.key===activeKey?'':' Activate it, then Customize to edit it.'}</p>
   </>}
  </main>
 </div>;
}
