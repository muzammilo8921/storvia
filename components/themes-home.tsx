'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ShopifyThemeEditor} from './shopify-theme-editor';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import styles from './themes-home.module.css';

type Props=React.ComponentProps<typeof ShopifyThemeEditor>;

/** Themes home: sidebar list → Activate → Customize (active only) → editor. */
export function ThemesHome(props:Props){
 const router=useRouter();const confirmDialog=useConfirm();
 const presets=props.presets?.length?props.presets:THEME_PRESETS;
 const [view,setView]=useState<'list'|'editor'>('list');
 const [activeKey,setActiveKey]=useState<string>(props.initialTheme?.preset||'');
 const [selected,setSelected]=useState<string>(props.initialTheme?.preset||presets[0]?.key||'');
 const [drafts,setDrafts]=useState<any[]>(props.initialLibrary?.drafts||[]);
 const [busy,setBusy]=useState('');
 const [err,setErr]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const sel=presets.find((p:any)=>p.key===selected)||presets[0];
 const active=presets.find((p:any)=>p.key===activeKey);

 async function publishDraftId(id:string){
  const r=await fetch(`/api/dashboard/${props.slug}/themes/${id}/publish`,
   {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||'Activate failed.');
  return d;
 }
 async function activatePreset(p:any){
  if(busy||p.key===activeKey)return;
  if(!await confirmDialog({title:`Activate ${p.name}?`,
   description:'This theme becomes your live storefront right away. Your sections stay. The previous theme is kept as a draft.',
   confirmLabel:'Activate'}))return;
  setBusy(p.key);setErr('');
  try{
   const payload={theme:{...props.initialTheme,...p.theme,themeName:p.name,
     themeVersion:p.version||1,
     ...(props.initialTheme?.heroImage&&!String(props.initialTheme.heroImage).startsWith('/themes/')
      ?{heroImage:props.initialTheme.heroImage}:{})},
    sections:props.initialSections,header:props.initialHeader,footer:props.initialFooter};
   const r=await fetch(`/api/dashboard/${props.slug}/themes`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:p.name,payload})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Activate failed.');
   await publishDraftId(d.theme.id);
   setActiveKey(p.key);setSelected(p.key);
   toast.success(`${p.name} is now active.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
  finally{setBusy('')}
 }
 async function activateDraft(d:any){
  if(busy)return;
  if(!await confirmDialog({title:`Activate “${d.name}”?`,
   description:'This draft becomes your live storefront right away. The previous theme is kept as a draft.',
   confirmLabel:'Activate'}))return;
  setBusy(d.id);setErr('');
  try{
   await publishDraftId(d.id);
   const preset=d.payload?.theme?.preset||'custom';
   setActiveKey(preset);setSelected(preset);
   setDrafts(prev=>prev.filter(x=>x.id!==d.id));
   toast.success(`“${d.name}” is now active.`);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Activate failed.');toast.error(e?.message||'Activate failed.')}
  finally{setBusy('')}
 }
 async function importZip(file:File){
  if(!/\.zip$/i.test(file.name)){setErr('Upload a .zip file.');return}
  if(file.size>25*1024*1024){setErr('Theme zip is too large (max 25 MB).');return}
  setBusy('import');setErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${props.slug}/theme-import`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Import failed.');
   toast.success('Theme imported as a draft — Activate it from the list.');
   const lib=await fetch(`/api/dashboard/${props.slug}/themes`).then(x=>x.json()).catch(()=>null);
   if(lib?.drafts)setDrafts(lib.drafts);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Import failed.')}
  finally{setBusy('')}
 }

 if(view==='editor')return <div>
  <div className={styles.editorBar}>
   <button type="button" className={styles.back} onClick={()=>setView('list')}>← Themes</button>
   <b>Customize{active?` · ${active.name}`:''}</b>
   <span className={styles.activePill}>● Active</span>
  </div>
  <ShopifyThemeEditor {...props}/>
 </div>;

 return <div className={styles.wrap}>
  <aside className={styles.side} aria-label="Themes">
   <div className={styles.sideHead}><h2>Themes</h2>
    <button type="button" className={styles.importBtn} disabled={busy==='import'}
     onClick={()=>fileRef.current?.click()}>{busy==='import'?'Importing…':'Import'}</button>
    <input ref={fileRef} type="file" accept=".zip" hidden aria-label="Import theme zip"
     onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)importZip(f)}}/>
   </div>
   <nav className={styles.list}>
    {presets.map((p:any)=>{
     const isActive=p.key===activeKey;
     return <div key={p.key} className={styles.item+(selected===p.key?' '+styles.sel:'')+(isActive?' '+styles.isActive:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={selected===p.key}
       onClick={()=>setSelected(p.key)}>
       <img src={themeImage(p.key).src} alt="" loading="lazy"/>
       <span className={styles.itemText}><b>{p.name}</b>
        {isActive?<span className={styles.activePill}>● Active</span>
         :<span className={styles.desc}>{p.desc}</span>}</span>
      </button>
      {isActive
       ?<button type="button" className={styles.customize} onClick={()=>setView('editor')}>Customize</button>
       :<button type="button" className={styles.activate} disabled={!!busy}
         onClick={()=>activatePreset(p)}>{busy===p.key?'Activating…':'Activate'}</button>}
     </div>})}
    {drafts.length>0&&<><div className={styles.group}>Drafts</div>
     {drafts.map((d:any)=><div key={d.id} className={styles.item}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>◐</span>
       <span className={styles.itemText}><b>{d.name}</b><span className={styles.desc}>Draft</span></span></span>
      <button type="button" className={styles.activate} disabled={!!busy}
       onClick={()=>activateDraft(d)}>{busy===d.id?'Activating…':'Activate'}</button>
     </div>)}</>}
   </nav>
  </aside>
  <main className={styles.main}>
   {err&&<p role="alert" className={styles.err}>{err}</p>}
   {sel&&<>
    <div className={styles.mainHead}>
     <div><h2>{sel.name}</h2><p>{sel.desc}</p></div>
     {sel.key===activeKey
      ?<><span className={styles.activePill}>● Active</span>
        <button type="button" className={styles.customizeBig} onClick={()=>setView('editor')}>Customize</button></>
      :<button type="button" className={styles.activateBig} disabled={!!busy}
        onClick={()=>activatePreset(sel)}>{busy===sel.key?'Activating…':'Activate'}</button>}
    </div>
    <img className={styles.preview} src={themeImage(sel.key).src}
     alt={`${sel.name} theme preview`}/>
   </>}
  </main>
 </div>;
}
