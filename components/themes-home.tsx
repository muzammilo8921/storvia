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
 const [busy,setBusy]=useState('');
 const [err,setErr]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 /* Active theme may be custom/imported or owner-disabled, so it is not in
    the picker list: still show it (first) with its Customize button. */
 const activeEntry=activeKey&&!presets.some((p:any)=>p.key===activeKey)
  ?{key:activeKey,name:live.theme?.themeName||'Current theme',
    desc:'Your live theme',theme:live.theme}:null;
 const list=activeEntry?[activeEntry,...presets]:presets;
 const sel=list.find((p:any)=>p.key===selected)
  ||list.find((p:any)=>p.key===activeKey)||list[0];
 const active=list.find((p:any)=>p.key===activeKey);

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
   {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||'Activate failed.');
  return d;
 }
 async function activatePreset(p:any){
  if(busy||!canManage||p.key===activeKey)return;
  if(!await confirmDialog({title:`Activate ${p.name}?`,
   description:'This theme becomes your live storefront right away. Your sections stay. The previous theme is kept as a draft.',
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
   toast.success(`${p.name} is now active.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
  finally{setBusy('')}
 }
 async function activateDraft(d:any){
  if(busy||!canManage)return;
  if(!await confirmDialog({title:`Activate “${d.name}”?`,
   description:'This draft becomes your live storefront right away. The previous theme is kept as a draft.',
   confirmLabel:'Activate'}))return;
  setBusy(d.id);setErr('');
  try{
   const pub=await publishDraftId(d.id);
   applyLive(pub.theme?.payload||d.payload);
   await refreshLibrary();
   toast.success(`“${d.name}” is now active.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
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
   toast.success('Theme imported as a draft — Activate it from the list.');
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

 if(view==='editor')return <div>
  <div className={styles.editorBar}>
   <button type="button" className={styles.back} onClick={()=>setView('list')}>← Themes</button>
   <b>Customize{active?` · ${active.name}`:''}</b>
   <span className={styles.activePill}>● Active</span>
  </div>
  <ShopifyThemeEditor key={editorKey} {...props}
   initialTheme={live.theme} initialSections={live.sections}
   initialHeader={live.header} initialFooter={live.footer}
   initialLibrary={library}
   onPublished={(payload:any)=>{applyLive(payload);refreshLibrary();}}/>
 </div>;

 const actions=(p:any,big=false)=>{
  const isActive=p.key===activeKey;
  return <>
   <button type="button" className={big?styles.activateBig:styles.activate}
    disabled={!!busy||isActive||!canManage}
    title={isActive?'This theme is already active':undefined}
    onClick={()=>activatePreset(p)}>
    {busy===p.key?'Activating…':'Activate'}</button>
   {isActive&&canManage&&<button type="button"
    className={big?styles.customizeBig:styles.customize}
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
   {!canManage&&<p className={styles.note}>Owner/admin only — you can view themes, not change them.</p>}
   <nav className={styles.list}>
    {list.map((p:any)=>{
     const isActive=p.key===activeKey;
     return <div key={p.key} className={styles.item+(sel?.key===p.key?' '+styles.sel:'')+(isActive?' '+styles.isActive:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={sel?.key===p.key}
       onClick={()=>setSelected(p.key)}>
       <img src={themeImage(p.key).src} alt="" loading="lazy" width={56} height={40}/>
       <span className={styles.itemText}><b>{p.name}</b>
        {isActive?<span className={styles.activePill}>● Active</span>
         :<span className={styles.desc}>{p.desc}</span>}</span>
      </button>
      {actions(p)}
     </div>})}
    {drafts.length>0&&<><div className={styles.group}>Drafts</div>
     {drafts.map((d:any)=><div key={d.id} className={styles.item+' '+styles.draftItem}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>◐</span>
       <span className={styles.itemText}><b>{d.name}</b><span className={styles.desc}>Draft</span></span></span>
      <button type="button" className={styles.activate} disabled={!!busy||!canManage}
       onClick={()=>activateDraft(d)}>{busy===d.id?'Activating…':'Activate'}</button>
     </div>)}</>}
   </nav>
  </aside>
  <main className={styles.main}>
   {err&&<p role="alert" className={styles.err}>{err}</p>}
   {sel&&<>
    <div className={styles.mainHead}>
     <div><h2>{sel.name}</h2><p>{sel.desc}</p></div>
     {sel.key===activeKey&&<span className={styles.activePill}>● Active</span>}
     {actions(sel,true)}
    </div>
    <img className={styles.preview} src={themeImage(sel.key).src}
     width={1200} height={800} alt={`${sel.name} theme preview`}/>
   </>}
  </main>
 </div>;
}
