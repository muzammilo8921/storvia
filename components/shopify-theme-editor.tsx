'use client';
import CustomSelect from './custom-select';
import {CurrencySelect} from './country-select';
/**
 * Shopify-like theme editor (fullscreen takeover of the dashboard theme page).
 * Left rail: Header group, Template sections (drag / up-down / eye / duplicate /
 * delete), Add-section picker, Footer group, Theme settings. Center: live
 * preview reusing the real storefront section components where possible.
 * Right: settings inspector for the selected section / header / footer /
 * announcement / theme. Undo/redo history, unsaved dot, Save + Publish.
 *
 * Persistence is server drafts (FEATURE-PARITY #11): edits autosave to a
 * StoreTheme draft via /api/dashboard/[slug]/themes — the live store is
 * untouched until explicit Publish, which applies theme+sections+header/
 * footer atomically and snapshots the previous live theme. Preview uses
 * the shared SectionRenderer, identical to the storefront.
 */
import {Children,cloneElement,isValidElement,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import styles from './shopify-theme-editor.module.css';
import '../app/s/[storeSlug]/full-themes.css';
/* Preview honesty: the editor canvas must use the SAME theme geometry as
   the live storefront (app/s/[storeSlug]/layout.tsx imports redo then
   distinct). full-themes.css alone only styles .ft-* (unused in canvas),
   so sections/cards/buttons previously previewed unthemed. */
import '../app/s/[storeSlug]/themes-redo.css';
import '../app/s/[storeSlug]/themes-distinct.css';
import {SectionRenderer} from './section-renderer';
import {SECTION_CATALOG,sectionDef,newSection,duplicateSection,normalizeSections,
 MAX_SECTIONS,MAX_BLOCKS,BLOCK_TYPES,sectionBlocks,setting,type Section} from '@/lib/sections';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {sanitizeColorsFonts,googleFontsHref} from '@/lib/theme-editor';
import {extractSectionCode,AI_SECTION_PROMPT,AI_THEME_PROMPT,
 exportThemeJson,validateThemeJson}
 from '@/lib/custom-theme';
import {defaultTheme} from '@/lib/utils';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {ThemeColorsFonts} from '@/components/theme-colors-fonts';
import {ShopifyImport} from '@/components/theme-editor';
import {useConfirm} from '@/components/modal-drawer';
import {PRODUCT_IMAGE_ACCEPT,MAX_PRODUCT_IMAGE_BYTES,isValidProductImageUrl} from '@/lib/product-images';

type Doc={theme:any;sections:Section[];header:any;footer:any};
type Panel={kind:'section';id:string}|{kind:'theme'|'header'|'footer'|'announcement'}|null;
export type EditorProduct={id:string;title:string;price:number;compareAt?:number|null;
 image?:string;stock:number;featured?:boolean;collectionSlug?:string;createdAt?:string};
export type EditorCollection={id:string;title:string;slug:string;description?:string;
 image?:string;count?:number};

const PICKER_ORDER=['hero','featured-collection','featured-product','banner','image-with-text','richtext','multicolumn',
 'newsletter','faq','collapsible','testimonials','custom','countdown','logo-list',
 'video','gallery','featured','products','collections','slideshow','text'];
const BUTTON_TYPES=['hero','banner','slideshow','countdown','richtext','text',
 'multicolumn','faq','collapsible','testimonials','logo-list','image-with-text','video','gallery'];
const IMAGE_TYPES=['hero','banner','slideshow','richtext','text','multicolumn','image-with-text'];
const LIMIT_TYPES=['featured','products','collections'];
const LINES_HINT:Record<string,string>={
 multicolumn:'One column per line: Heading — description',
 faq:'One question per line: Question — answer',
 testimonials:'One review per line: Name, City — review text (only real customer reviews)',
 'logo-list':'One logo per line: Name, or Name | https://image-url',
 collapsible:'One row per block below, or one "Heading — text" per line',
 gallery:'One photo per block below (image URL in the block).',
 slideshow:'One slide per block below (image + heading), or leave blocks empty for a single banner.',
};

function I({d,size=17}:{d:string;size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {d.split('|').map((p,i)=><path key={i} d={p}/>)}</svg>;
}
const ICON={
 back:'M19 12H5|M12 19l-7-7 7-7', eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
 eyeOff:'M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68|M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61|M2 2l20 20|M9.88 9.88a3 3 0 1 0 4.24 4.24',
 copy:'M8 8h12v12H8z|M4 4h12v12', trash:'M3 6h18|M8 6V4h8v2|M19 6l-1 14H6L5 6|M10 11v6|M14 11v6',
 up:'M12 19V5|M5 12l7-7 7 7', down:'M12 5v14|M19 12l-7 7-7-7',
 plus:'M12 5v14|M5 12h14', x:'M18 6 6 18|M6 6l12 12',
 undo:'M9 14 4 9l5-5|M4 9h10a6 6 0 0 1 0 12h-3', redo:'m15 14 5-5-5-5|M20 9H10a6 6 0 0 0 0 12h3',
 monitor:'M3 4h18v12H3z|M8 20h8|M12 16v4', phone:'M7 2h10v20H7z|M12 18h.01',
 gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z|M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
 list:'M8 6h13|M8 12h13|M8 18h13|M3.5 6h.01|M3.5 12h.01|M3.5 18h.01',
 external:'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6|M15 3h6v6|M10 14 21 3',
 check:'M20 6 9 17l-5-5', search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z|m21 21-4.3-4.3',
 cart:'M6 6h15l-1.5 9h-12z|M6 6 5 3H2|M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z|M18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
};
const TYPE_ICON:Record<string,string>={
 hero:'M3 5h18v14H3z|m3 16 5-5 4 4 3-3 6 6', banner:'M3 5h18v14H3z|m3 16 5-5 4 4 3-3 6 6',
 slideshow:'M4 7h16v12H4z|M8 3h12v4', featured:'m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z',
 products:'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
 'featured-collection':'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
 collections:'M12 3l9 5-9 5-9-5z|m3 13 9 5 9-5',
 richtext:'M5 6V4h14v2|M12 4v16|M9 20h6', text:'M5 6V4h14v2|M12 4v16|M9 20h6',
 multicolumn:'M4 5h5v14H4z|M10.5 5h5v14h-5z|M17 5h5v14h-5z',
 testimonials:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
 faq:'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3|M12 17h.01|M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
 countdown:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z|M12 6v6l4 2',
 newsletter:'M4 5h16v14H4z|m4 7 8 6 8-6', custom:'m8 8-4 4 4 4|m16 8 4 4-4 4',
 'logo-list':'M3 12h4|M10 8h4v8h-4z|M17 12h4',
 'featured-product':'m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z',
 'collapsible':'m6 9 6 6 6-6',
 'gallery':'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
 'image-with-text':'M3 5h18v14H3z|m3 16 5-5 4 4 3-3 6 6',
 'video':'M4 5h16v14H4z|m10 9 5 3-5 3z',
};
const Grip=()=><svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden="true">
 {[3,10,17].map(y=><g key={y}><circle cx="4" cy={y} r="1.7"/><circle cx="10" cy={y} r="1.7"/></g>)}</svg>;

/* Inspector field primitives (outside the editor so inputs never remount). */
function F({label,hint,children}:{label:string;hint?:string;children:React.ReactNode}){
 /* Label sat beside the field with no htmlFor/id pair, so inspector
    inputs (Heading, Text, links…) were unnamed to assistive tech.
    Name a single unnamed child from the visible label. */
 const child=Children.count(children)===1?Children.only(children):null;
 const named=child&&isValidElement(child)&&!(child.props as any)['aria-label']
  &&typeof child.type==='string'&&['input','textarea','select'].includes(child.type)
  ?cloneElement(child as any,{'aria-label':label}):children;
 return <div className={styles.field}><label>{label}</label>{named}
  {hint&&<div className={styles.hint}>{hint}</div>}</div>;
}
function ColorField({label,value,onChange,clearable}:{label:string;value:string;
 onChange:(v:string)=>void;clearable?:boolean}){
 const valid=/^#[0-9a-fA-F]{6}$/.test(value||'');
 const hexRef=useRef<HTMLInputElement>(null);
 return <F label={label}><div className={styles.colorRow}>
  <input type="color" aria-label={label} value={valid?value:'#ffffff'} onChange={e=>onChange(e.target.value)}/>
  <input ref={hexRef} className={styles.input} aria-label={`${label} hex value`} placeholder={clearable?'Theme default':'#111827'} value={value||''}
   onChange={e=>onChange(e.target.value)}/>
  {clearable&&value&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
   aria-label={`Clear ${label} colour`}
   style={{height:44,padding:'0 12px'}}
   /* Clear unmounts itself: focus fell to <body>. Land in the hex field. */
   onClick={()=>{onChange('');setTimeout(()=>hexRef.current?.focus(),50);}}>Clear</button>}
 </div>
 {/* Typing "red" / "65a30d" / "#12" showed a white picker and no
     warning; the colour then silently reverted on save. Say so,
     like the image field does for a bad URL. */}
 {value&&!valid&&<div className={styles.warnBox} role="alert" style={{marginTop:6}}>
   Use a hex colour like #65a30d — “{value}” will not save as typed.</div>}
 </F>;
}
function SegField({label,value,options,onChange}:{label:string;value:string;
 options:[string,string][];onChange:(v:string)=>void}){
 return <F label={label}><div className={styles.seg} role="group" aria-label={label}>
  {options.map(([v,l])=><button key={v} type="button" aria-pressed={value===v}
   className={value===v?styles.on:''} onClick={()=>onChange(v)}>{l}</button>)}</div></F>;
}
function CheckField({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){
 return <label className={styles.checkRow}><input type="checkbox" checked={checked}
  onChange={e=>onChange(e.target.checked)}/>{label}</label>;
}
function RangeField({label,value,min,max,unit,onChange}:{label:string;value:number;min:number;
 max:number;unit?:string;onChange:(v:number)=>void}){
 /* A bogus stored value (radius "x") rendered value=NaN + "NaNpx". */
 const v=Number.isFinite(value)?Math.min(Math.max(value,min),max):min;
 return <F label={label}><div className={styles.rangeRow}>
  <input type="range" min={min} max={max} value={v} aria-label={label}
   onChange={e=>onChange(Number(e.target.value))}/>
  <output>{v}{unit||''}</output></div></F>;
}


/* Image picker: URL paste, real upload, and recent-uploads grid — all via
   the existing /api/dashboard/[slug]/upload endpoint (verified uploads,
   quota + quarantine server-side). Previously every image was URL-only. */
function ImageField({slug,label,hint,value,onChange,ariaLabel}:{slug:string;label:string;
 hint?:string;value:string;onChange:(v:string)=>void;ariaLabel?:string}){
 const [open,setOpen]=useState(false);const [busy,setBusy]=useState(false);
 const [err,setErr]=useState('');const [recent,setRecent]=useState<any[]|null>(null);
 const [recentErr,setRecentErr]=useState(false);const [badFor,setBadFor]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const urlRef=useRef<HTMLInputElement>(null);
 /* Upload race: while an upload was in flight the seller could type,
    pick or Clear a different image — the finishing upload then
    overwrote that newer choice with no word. Keep the newer choice. */
 const valueRef=useRef(value);valueRef.current=value;
 /* busy is state: a same-tick double change uploaded twice. */
 const uploadingRef=useRef(false);
 const apiSlug=encodeURIComponent(slug);
 async function loadRecent(){setRecentErr(false);
  try{const r=await fetch(`/api/dashboard/${apiSlug}/upload`);
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'load failed'));
   /* uploads as a non-array (object) crashed on .filter. */
   const seenUrl=new Set<string>();
   setRecent((Array.isArray(d.uploads)?d.uploads:[]).filter((u:any)=>typeof u?.url==='string'&&u.url&&u.status==='ready'
    &&!seenUrl.has(u.url)&&!!seenUrl.add(u.url)));
  }catch{setRecent([]);setRecentErr(true);}}
 async function upload(file:File){if(uploadingRef.current)return;setErr('');
  if(file.type==='image/svg+xml'||/\.svg$/i.test(file.name)){
   setErr('SVG uploads are not allowed (they can carry scripts) — use PNG, JPG, WebP, GIF or AVIF, or paste an https image URL.');return;}
  if(file.type&&!file.type.startsWith('image/')){
   setErr('That file is not an image — pick a PNG, JPG, WebP, GIF or AVIF.');return;}
  if(!file.size){setErr('That file is empty.');return;}
  if(file.size>MAX_PRODUCT_IMAGE_BYTES){
   setErr(`That image is ${(file.size/1024/1024).toFixed(1)} MB — maximum is ${MAX_PRODUCT_IMAGE_BYTES/1024/1024} MB. Compress it and try again.`);return;}
  uploadingRef.current=true;setBusy(true);const startValue=value;
  try{const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${apiSlug}/upload`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(failed(r,d)||typeof d.url!=='string'||!d.url)throw new Error(errOf(d,'Upload failed.'));
   setRecent(null);if(open)loadRecent();
   if(valueRef.current!==startValue){
    setErr('Upload finished, but you changed this image while it uploaded — kept your change. Use “Pick from uploads” to use the uploaded one.');
    return;}
   onChange(d.url);
  }catch(e:any){setErr(e?.message||'Upload failed.');}
  finally{uploadingRef.current=false;setBusy(false);}}
 return <F label={label} hint={hint}>
  <input ref={urlRef} className={styles.input} placeholder="https://…" value={value||''}
   aria-label={ariaLabel||label} onChange={e=>onChange(e.target.value)}
   onBlur={e=>{const v=e.target.value.trim();if(v!==e.target.value)onChange(v);}}/>
  <div style={{display:'flex',gap:6,marginTop:6,flexWrap:'wrap'}}>
   <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    aria-label={`Upload image for ${ariaLabel||label}`}
    style={{height:44,padding:'0 12px'}} disabled={busy}
    onClick={()=>fileRef.current?.click()}>{busy?'Uploading…':'Upload image'}</button>
   <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    aria-label={`${open?'Hide':'Pick from'} uploads for ${ariaLabel||label}`}
    style={{height:44,padding:'0 12px'}} aria-expanded={open}
    onClick={()=>{setOpen(!open);if(!open&&recent===null)loadRecent();}}>
    {open?'Hide uploads':'Pick from uploads'}</button>
   {value&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    aria-label={`Clear ${ariaLabel||label}`}
    style={{height:44,padding:'0 12px'}}
    /* Clear unmounts itself: focus fell to <body>. Land in the URL field. */
    onClick={()=>{onChange('');setTimeout(()=>urlRef.current?.focus(),50);}}>Clear</button>}
  </div>
  <input ref={fileRef} type="file" accept={PRODUCT_IMAGE_ACCEPT} hidden
   onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f);}}/>
  {err&&<div className={styles.warnBox} role="alert" style={{marginTop:6}}>{err}</div>}
  {open&&<div style={{marginTop:8}}>
   {recent===null?<div className={styles.hint}>Loading uploads…</div>
   :recentErr?<div className={styles.hint} role="alert">Uploads could not be loaded. <button
      type="button" className={`${styles.btn} ${styles.btnGhost}`}
      style={{height:44,padding:'0 14px'}} onClick={()=>{setRecent(null);loadRecent();}}>Retry</button></div>
   :recent.length===0?<div className={styles.hint}>No uploads yet — upload an image above.</div>
   :<div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:6}}>
     {recent.slice(0,24).map((u:any,ui:number)=><button key={u.id} type="button"
       aria-label={`Use uploaded image ${ui+1} of ${Math.min(recent.length,24)} for ${ariaLabel||label}`} title="Use this image"
       style={{padding:0,border:value===u.url?'2px solid #65a30d':'1px solid rgba(0,0,0,.12)',
        borderRadius:8,overflow:'hidden',cursor:'pointer',background:'none'}}
       /* Picking unmounts the grid under focus: land in the URL
          field, like Clear does. */
       onClick={()=>{onChange(u.url);setOpen(false);
        setTimeout(()=>urlRef.current?.focus(),50);}}>
       <img src={u.url} alt="" loading="lazy"
        style={{width:'100%',height:52,objectFit:'cover',display:'block'}}/></button>)}
    </div>}
  </div>}
  {value&&!isValidProductImageUrl(value)&&<div className={styles.warnBox} role="alert" style={{marginTop:6}}>
    {value.startsWith('data:')
     ?'Embedded data images are too large to save reliably — use Upload image instead.'
     :'This is not a saveable image URL — use Upload image, pick from uploads, or paste an https:// image URL (max 2000 characters). It will not save as-is.'}</div>}
  {value&&badFor===value
   ?<div className={styles.warnBox} role="alert" style={{marginTop:6}}>
     This image could not load — check the URL, or upload / pick one above.
     It would show broken on your store.</div>
   :value&&<img key={value} className={styles.thumb} src={value} alt="Image preview"
     onError={()=>setBadFor(value)}/>}
 </F>;
}

export type ServerTheme={id:string;name:string;status:string;version:number;
 publishedAt:string|null;createdAt:string;updatedAt:string;payload?:Doc};
export type ThemeLibrary={live:ServerTheme|null;drafts:ServerTheme[];
 snapshots:{id:string;name:string;label:string;createdAt:string}[];
 savedSections:{id:string;name:string;section:any;createdAt:string}[]};

/* Missing/bogus draft dates rendered "Invalid Date" in the library
   rows and every aria-label; same-minute same-name drafts had
   identical labels (minute precision, as themes-home). */
/* updatedAt:true/1 rendered "Jan 1, 1970" in the editor library
   (themes-home/owner already guard this — next48 probe). */
const whenDate=(v:any)=>{if(v==null||v===''||typeof v==='boolean'||typeof v==='object')return null;
 const d=new Date(v);return isNaN(d.getTime())||d.getUTCFullYear()<2000
  ||d.getTime()>Date.now()+366*86400_000?null:d;}; /* future draft dates as fact (next49) */
const fmtWhen=(v:any)=>{const d=whenDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{dateStyle:'medium',timeStyle:'short'});};
const fmtWhenAria=(v:any)=>{const d=whenDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});};
/* Whitespace-only draft/backup names were blank rows with nameless
   buttons; same-name drafts saved the same second were identical
   even with seconds in the label. Fallback + copy number on
   name-and-timestamp collision only (themes-home same rule). */
/* Wrong-type names rendered "[object Object]" (next44 probe). */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
/* error:{...} toasted "[object Object]"; 200 {ok:false} read as
   Saved/Live (next46 probe, themes-home/billing same shape). */
const errOf=(d:any,fb:string)=>txt(d?.error)||fb;
const failed=(r:any,d:any)=>!r.ok||d?.ok===false;
/* announcementOn:"FALSE"/0/'0' showed the bar + ticked checkbox in
   the editor though Themes home hid it (next49 probe). */
const annOff=(v:any)=>v===false||v===0||(typeof v==='string'&&['false','0'].includes(v.trim().toLowerCase()));
const nameOf=(n:any,fb:string)=>txt(n).trim()?txt(n):fb;
const copyTag=(list:any[],item:any,dateOf:(x:any)=>any)=>{
 const same=list.filter((x:any)=>nameOf(x.name,'')===nameOf(item.name,'')
  &&String(dateOf(x)||'')===String(dateOf(item)||''));
 return same.length>1?`, copy ${same.indexOf(item)+1}`:'';};

export function ShopifyThemeEditor({slug,storeName,storeDescription,initialTheme,
 initialSections,initialHeader,initialFooter,products,collections,presets,
 initialLibrary,onPublished,onBack}:{
 slug:string;storeName:string;storeDescription?:string;initialTheme:any;
 initialSections:any[];initialHeader:any;initialFooter:any;
 products:EditorProduct[];collections:EditorCollection[];
 presets?:{key:string;name:string;desc:string;version?:number;theme:any}[];
 initialLibrary?:ThemeLibrary|null;
 onPublished?:(payload:any)=>void;
 onBack?:()=>void}){
 const router=useRouter();const confirmDialog=useConfirm();
 /* Double-tap Make Live/Delete queued two confirms (busy is set only
    after the dialog); confirming both published/deleted twice. */
 const confirmingRef=useRef(false);
 const confirmOnce=async(opts:any)=>{if(confirmingRef.current)return false;
  confirmingRef.current=true;
  try{return await confirmDialog(opts)}finally{confirmingRef.current=false}};
 const apiSlug=encodeURIComponent(slug);
 /* Raw initialTheme reached render unsanitised: a wrong-type
    heroTitle/themeName crashed the editor (next44 ERROR 500).
    Same sanitize loadServerTheme already applied. */
 if(typeof storeName!=='string')storeName='Your store';
 const [doc,setDoc]=useState<Doc>(()=>({theme:sanitizeColorsFonts({...defaultTheme,...(initialTheme&&typeof initialTheme==='object'?initialTheme:{})}),
  sections:normalizeSections(initialSections),
  /* Raw header/footer: sticky/showCart "false"/'0', showNewsletter
     "false", showPoweredBy 0 all read as ON in checkboxes+preview
     (next50 probe). Same tolerant read the theme page applies. */
  ...normalizeHeaderFooter({header:initialHeader,footer:initialFooter})}));
 /* Corrupt product/collection rows (title:{...}, price:"abc")
    crashed the whole editor ERROR 500 (next45 probe). Only
    renderable rows reach preview/pickers. */
 const cleanProducts=(Array.isArray(products)?products:[])
  .filter((x:any)=>x&&typeof x==='object')
  .map((x:any,i:number)=>({...x,id:typeof x.id==='string'&&x.id?x.id:'product-'+i,
   title:typeof x.title==='string'&&x.title.trim()?x.title:'Product',
   price:typeof x.price!=='boolean'&&Number.isFinite(Number(x.price))&&Number(x.price)>=0?Number(x.price):0,
   compareAt:typeof x.compareAt!=='boolean'&&Number.isFinite(Number(x.compareAt))&&Number(x.compareAt)>0?Number(x.compareAt):null,
   image:typeof x.image==='string'?x.image:'',
   slug:typeof x.slug==='string'?x.slug:''}));
 const cleanCollections=(Array.isArray(collections)?collections:[])
  .filter((x:any)=>x&&typeof x==='object')
  .map((x:any,i:number)=>({...x,id:typeof x.id==='string'&&x.id?x.id:'collection-'+i,
   title:typeof x.title==='string'&&x.title.trim()?x.title:'Collection',
   slug:typeof x.slug==='string'?x.slug:'',
   count:typeof x.count!=='boolean'&&Number.isFinite(Number(x.count))&&Number(x.count)>=0?Number(x.count):0}));
 const [saved,setSaved]=useState(()=>JSON.stringify(doc));
 const [panel,setPanel]=useState<Panel>(null);
 const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
 useEffect(()=>{if(window.innerWidth<760)setDevice('mobile')},[]);
 /* Preview announcement rotates like the storefront (4s, max 5, | or
    newline split) instead of freezing on message 1. */
 const [annI,setAnnI]=useState(0);
 /* Same rule as the storefront bar: array messages joined, exact
    platform default in Roman — the preview showed the English
    default (and "a,b" for an array) shoppers never see. */
 const annMsgs=(Array.isArray(doc.theme.announcement)
  ?doc.theme.announcement.filter((x:any)=>typeof x==='string').join(' | ')
  :String(doc.theme.announcement||'')).split(/[|\n]/)
  .map((x:string)=>x.trim()).filter(Boolean).slice(0,5)
  .map((m:string)=>m==='Free delivery on orders over Rs 5,000'
   ?'Rs 5,000 se baray order par delivery muft':m);
 useEffect(()=>{if(annMsgs.length<2)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const t=setInterval(()=>setAnnI(v=>v+1),4000);return()=>clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[annMsgs.length,doc.theme.announcement]);
 const [picker,setPicker]=useState(false);const [pickerQ,setPickerQ]=useState('');
 const pickerSearchRef=useRef<HTMLInputElement>(null);
 /* Closing the picker/library (X, backdrop or Escape) unmounted the
    focused control inside it, so keyboard focus fell to <body>
    behind the overlay. Return it to the button that opened it. */
 const focusById=(id:string)=>setTimeout(()=>document.getElementById(id)?.focus(),50);
 const closePicker=()=>{setPicker(false);focusById('theme-add-section');};
 /* Same for the settings inspector: land back on the rail row that
    opened it (section row, pinned row or Theme settings). */
 const closePanel=()=>{
  const p=panel;setPanel(null);
  setTimeout(()=>{
   const el=p?.kind==='section'
    ?document.querySelector<HTMLElement>(`#rail-sec-${CSS.escape(p.id)} .${styles.rowMain}`)
    :p?.kind==='theme'?document.getElementById('theme-settings-btn')
    :p?document.getElementById(`rail-pinned-${p.kind}`):null;
   (el||document.getElementById('theme-add-section'))?.focus();
  },50);};
 const [railOpen,setRailOpen]=useState(false);
 const [busy,setBusy]=useState<''|'save'|'publish'>('');
 const [bar,setBar]=useState<{msg:string;err?:boolean}|null>(null);
 const [dragId,setDragId]=useState<string|null>(null);
 /* Server drafts + saved-section library (was localStorage). The editor
    edits a draft; the live theme changes only on Publish. */
 /* A list arriving as a non-array crashed the library on .map/.length
    (owner-billing/themes-home same shape). */
 /* Null draft/snapshot/saved-section entries crashed the library
    on .id (next43 probe, ERROR 500). Drop non-object entries. */
 /* Id-less/duplicate rows acted on /themes/undefined or twice. */
 const arrOf=(v:any)=>{const seen=new Set<string>();
  /* Ids normalised to text so active-draft matching survives a
     refresh returning id "5" for draft 5. */
  return Array.isArray(v)?v.filter((x:any)=>x&&typeof x==='object'
   &&(typeof x.id==='string'||typeof x.id==='number')&&String(x.id)
   &&!seen.has(String(x.id))&&!!seen.add(String(x.id)))
   .map((x:any)=>({...x,id:String(x.id)})):[];};
 const [customLib,setCustomLib]=useState<any[]>(arrOf(initialLibrary?.savedSections));
 const [drafts,setDrafts]=useState<ServerTheme[]>(arrOf(initialLibrary?.drafts));
 const [snapshots,setSnapshots]=useState(arrOf(initialLibrary?.snapshots));
 const [liveTheme,setLiveTheme]=useState<ServerTheme|null>(initialLibrary?.live||null);
 const [activeId,setActiveId]=useState<string|null>(null);
 const [saveState,setSaveState]=useState<'live'|'saving'|'saved'|'error'>('live');
 /* Active draft deleted under the editor: content is neither live nor in a
    draft until the next edit autosaves a fresh draft. */
 const [detached,setDetached]=useState(false);
 const [libBusy,setLibBusy]=useState(false);
 /* libBusy is state: a same-tick double-tap on Duplicate draft /
    Restore backup / Create blank ran twice before buttons disabled
    (two copies/restores from one double-tap). Ref guard, shared. */
 const libBusyRef=useRef(false);
 const beginLib=()=>{if(libBusyRef.current)return false;
  libBusyRef.current=true;setLibBusy(true);return true;};
 const endLib=()=>{libBusyRef.current=false;setLibBusy(false);};
 const [savedAt,setSavedAt]=useState<string>('');
 const activeRef=useRef<{id:string|null;version:number}>({id:null,version:0});
 const savingRef=useRef(false);
 const savePromiseRef=useRef<Promise<ServerTheme|null>|null>(null);
 const savedSnapshotRef=useRef('');
 const lastRowRef=useRef<ServerTheme|null>(null);
 const libKey=`storvia:${slug}:custom-sections`;
 const draftKey=`storvia:${slug}:theme-drafts`;
 async function refreshLibrary(){
  try{const r=await fetch(`/api/dashboard/${apiSlug}/themes`);
   const d=await r.json().catch(()=>({}));
   /* 200 {ok:false} wiped drafts/backups/library in the editor. */
   if(r.ok&&d?.ok!==false&&Array.isArray(d.drafts)){setDrafts(arrOf(d.drafts));setSnapshots(arrOf(d.snapshots));
    setLiveTheme(d.live&&typeof d.live==='object'?d.live:null);setCustomLib(arrOf(d.savedSections));return d;}
  }catch{/* keep current lists */}
  return null;
 }
 /* One-time move of this browser's old localStorage drafts/library to the
    server, then clear the local copies so they can never diverge. */
 const migratedRef=useRef(false);
 useEffect(()=>{if(migratedRef.current)return;migratedRef.current=true;
  (async()=>{try{
   const localDrafts=JSON.parse(localStorage.getItem(draftKey)||'[]');
   const localLib=JSON.parse(localStorage.getItem(libKey)||'[]');
   let moved=0,draftsOk=true,libOk=true;
   /* A non-array local value, or entries skipped as unusable, still
      counted as "moved" and the only local copy was deleted
      (next48 probe). Only a fully-moved list may be cleared. */
   if(localDrafts!=null&&!Array.isArray(localDrafts))draftsOk=false;
   if(localLib!=null&&!Array.isArray(localLib))libOk=false;
   if(Array.isArray(localDrafts))for(const d of localDrafts.slice(0,20)){
    if(!d?.theme||typeof d.theme!=='object'||Array.isArray(d.theme)||!Array.isArray(d.sections)){draftsOk=false;continue;}
    const r=await fetch(`/api/dashboard/${apiSlug}/themes`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:txt(d.name)||'Draft theme',
      payload:{theme:d.theme,sections:d.sections,header:d.header||{},footer:d.footer||{}}})})
     .catch(()=>null);
    const dj=r?await r.json().catch(()=>({})):null;
    if(r?.ok&&dj?.ok!==false)moved++;else draftsOk=false;}
   if(Array.isArray(localLib))for(const item of localLib.slice(0,50)){
    if(!item?.html||typeof item.html!=='string'){libOk=false;continue;}
    const r=await fetch(`/api/dashboard/${apiSlug}/saved-sections`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:txt(item.name)||'My section',
      section:{id:'lib-'+Math.random().toString(36).slice(2,9),type:'custom',
       title:txt(item.name)||'My section',text:'',enabled:true,html:item.html,
       css:item.css||'',settings:item.settings||{}}})}).catch(()=>null);
    const lj=r?await r.json().catch(()=>({})):null;
    if(r?.ok&&lj?.ok!==false)moved++;else libOk=false;}
   /* Clear each local copy only if ALL of it moved — a partial failure
      must not delete the drafts/sections that never reached the server. */
   if(draftsOk)localStorage.removeItem(draftKey);
   if(libOk)localStorage.removeItem(libKey);
   if(moved){
    await refreshLibrary();
    setBar({msg:'Your drafts and saved sections were moved to your account — they now work on any device.'});
   }
  }catch{/* local copies stay; editor unaffected */}})();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[slug]);
 async function copyText(text:string,msg:string){
  try{await navigator.clipboard.writeText(text);setBar({msg});}
  catch{const ta=document.createElement('textarea');ta.value=text;
   document.body.appendChild(ta);ta.select();
   try{document.execCommand('copy');setBar({msg});}
   catch{setBar({msg:'Copy failed — your browser blocked it.',err:true});}
   ta.remove();}
 }
 const newId=(p:string)=>`${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;
 function downloadJson(filename:string,text:string){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 const [over,setOver]=useState<{id:string;after:boolean}|null>(null);
 const past=useRef<Doc[]>([]);const future=useRef<Doc[]>([]);
 const docRef=useRef(doc);
 const lastPush=useRef(0);const [,bump]=useState(0);
 const [themesOpen,setThemesOpen]=useState(false);
 const closeLibrary=()=>{setThemesOpen(false);focusById('theme-drafts-btn');};
 const [pw,setPw]=useState('');const [showPw,setShowPw]=useState(false);const [importErr,setImportErr]=useState('');const [importText,setImportText]=useState('');const [zipBusy,setZipBusy]=useState(false);const zipBusyRef=useRef(false);const htmlFileRef=useRef<HTMLInputElement>(null);const zipFileRef=useRef<HTMLInputElement>(null);const jsonFileRef=useRef<HTMLInputElement>(null);
 const {theme,sections,header,footer}=doc;
 const dirty=useMemo(()=>JSON.stringify(doc)!==saved,[doc,saved]);
 if(!savedSnapshotRef.current)savedSnapshotRef.current=saved;
 const selected=panel?.kind==='section'?sections.find(s=>s.id===panel.id):undefined;
 const themeLabel=txt(theme.themeName).trim()?txt(theme.themeName):THEME_PRESETS.find(p=>p.key===theme.preset)?.name||'Current theme';
 const fontHref=googleFontsHref(theme.font,theme.headingFont||theme.font);

 useEffect(()=>{if(!bar)return;const t=setTimeout(()=>setBar(null),5200);return()=>clearTimeout(t)},[bar]);
 useEffect(()=>{if(!dirty&&!detached)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty,detached]);

 /* Every edit flows through here so undo/redo + unsaved state stay truthful.
    Text typing coalesces into one history step per ~0.9s burst. */
 function update(fn:(d:Doc)=>Doc,coalesce=false){
  const now=Date.now();const cur=docRef.current;
  future.current=[]; // any new edit invalidates redo, coalesced or not
  if(!coalesce||now-lastPush.current>900){
   past.current=[...past.current.slice(-59),cur];lastPush.current=now;bump(x=>x+1);
  }
  const next=fn(cur);docRef.current=next;setDoc(next);
 }
 const setTheme=(k:string,v:any,coalesce=true)=>
  update(d=>({...d,theme:{...d.theme,[k]:v}}),coalesce);
 const setHeader=(k:string,v:any,coalesce=true)=>
  update(d=>({...d,header:{...d.header,[k]:v}}),coalesce);
 const setFooter=(k:string,v:any,coalesce=true)=>
  update(d=>({...d,footer:{...d.footer,[k]:v}}),coalesce);
 const patchSection=(id:string,p:Partial<Section>,coalesce=false)=>
  update(d=>({...d,sections:d.sections.map(s=>s.id===id?{...s,...p}:s)}),coalesce);
 const patchSetting=(id:string,k:string,v:string,coalesce=true)=>
  update(d=>({...d,sections:d.sections.map(s=>s.id===id
   ?{...s,settings:{...(s.settings||{}),[k]:v}}:s)}),coalesce);
 /* Blocks: repeatable rows inside a section. First block edit seeds from
    the legacy newline text so nothing the seller wrote is lost. */
 const blocksOf=(sec:Section)=>{
  if(sec.blocks?.length)return sec.blocks;
  /* Slideshow text is the single-banner subtitle, gallery text is a
     subtitle — neither is legacy block rows. Seeding blocks from them
     invented phantom slides/photos the seller never added. Gallery
     legacy rows are image URLs, one per line. */
  if(sec.type==='slideshow')return [];
  const rows=sectionBlocks(sec).filter(b=>sec.type!=='gallery'
   ||/^(https:\/\/|\/)/.test(b.image||''));
  return rows.map((b,i)=>({id:`blk-${i}-${sec.id}`,title:b.title,
    text:b.text,image:b.image||'',link:b.link||'',enabled:true}));};
 const LEGACY_ROW_TYPES=['multicolumn','faq','collapsible','testimonials','logo-list'];
 const setBlocks=(sec:Section,blocks:any[],coalesce=false)=>{
  /* Keep the legacy newline text in sync for row sections: empty blocks
     normalize away on save, so without this deleting every block
     resurrected them from the old text on reload. */
  let text=sec.text;
  if(LEGACY_ROW_TYPES.includes(sec.type))
   text=blocks.map(b=>sec.type==='logo-list'
    ?[b.title,b.image].filter(Boolean).join(' | ')
    :[b.title,b.text].filter(Boolean).join(' — ')).join('\n');
  else if(sec.type==='gallery'&&/^(https:\/\/|\/)/m.test(sec.text||'')
   &&String(sec.text).split('\n').every(l=>!l.trim()||/^(https:\/\/|\/)/.test(l.trim())))
   text=''; // legacy photo-URL lines are now real blocks; not a subtitle
  patchSection(sec.id,{blocks,text},coalesce);};
 const patchBlock=(sec:Section,bid:string,patch:any,coalesce=true)=>
  setBlocks(sec,blocksOf(sec).map(b=>b.id===bid?{...b,...patch}:b),coalesce);

 function undo(){const prev=past.current[past.current.length-1];if(!prev)return;
  lastPush.current=0;
  past.current=past.current.slice(0,-1);future.current=[...future.current,docRef.current];
  docRef.current=prev;setDoc(prev);bump(x=>x+1);
  if(panel?.kind==='section'&&!prev.sections.some(s=>s.id===panel.id))setPanel(null);}
 function redo(){const next=future.current[future.current.length-1];if(!next)return;
  lastPush.current=0;
  future.current=future.current.slice(0,-1);past.current=[...past.current,docRef.current];
  docRef.current=next;setDoc(next);bump(x=>x+1);
  if(panel?.kind==='section'&&!next.sections.some(s=>s.id===panel.id))setPanel(null);}

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   /* Escape closes only the top layer: it used to close picker +
      settings panel + rail in one press, so backing out of Add
      section also threw away the section being edited. */
   if(e.key==='Escape'){
    if(picker)closePicker();
    else if(themesOpen)closeLibrary();
    else if(panel)closePanel();
    else setRailOpen(false);
    return;}
   const mod=e.ctrlKey||e.metaKey;if(!mod)return;
   const t=e.target as HTMLElement;
   const typing=/INPUT|TEXTAREA|SELECT/.test(t?.tagName||'');
   if(e.key.toLowerCase()==='s'){e.preventDefault();if(!busy)persist(false);}
   else if(!typing&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
   else if(!typing&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
  };
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
 });

 const docPayload=(d:Doc)=>{const {header:_h,footer:_f,menus:_m,...theme}=d.theme;
  return{theme:sanitizeColorsFonts({...theme,radius:Number(theme.radius??18)}),
   sections:d.sections,header:d.header,footer:d.footer};};
 /** Autosave/manual save to the server draft. Creates the draft on first
     edit. Never touches the live store. Returns the draft row or null. */
 async function saveDraft(manual=false):Promise<ServerTheme|null>{
  // Edits made while a save is in flight (reorder/hide/duplicate/delete)
  // must not be dropped: wait for that save, then save the newer doc.
  // Previously this returned null, so Publish could silently do nothing
  // and the last edits never reached the draft.
  if(savePromiseRef.current){
   await savePromiseRef.current.catch(()=>null);
   if(JSON.stringify(docRef.current)!==savedSnapshotRef.current)
    return saveDraft(manual);
   return lastRowRef.current;
  }
  const run=saveDraftOnce(manual);
  savePromiseRef.current=run;
  try{return await run;}
  finally{if(savePromiseRef.current===run)savePromiseRef.current=null;}
 }
 async function saveDraftOnce(manual=false):Promise<ServerTheme|null>{
  if(savingRef.current)return null;
  const snapshot=docRef.current;const snapshotJson=JSON.stringify(snapshot);
  savingRef.current=true;setSaveState('saving');
  try{
   let row:ServerTheme;
   if(!activeRef.current.id){
    const r=await fetch(`/api/dashboard/${apiSlug}/themes`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:`${snapshot.theme.themeName||themeLabel} draft`,
      payload:docPayload(snapshot)})});
    const d=await r.json().catch(()=>({}));
    if(failed(r,d))throw new Error(errOf(d,'Draft could not be saved.'));
    row=d.theme;
   }else{
    const r=await fetch(`/api/dashboard/${apiSlug}/themes/${activeRef.current.id}`,
     {method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({payload:docPayload(snapshot),
       baseVersion:activeRef.current.version})});
    const d=await r.json().catch(()=>({}));
    if(r.status===404){
     /* Orphan draft: deleted in another tab/admin while editing. The
        dead id made every autosave fail forever; recreate ONE fresh
        Draft from the editor content instead of losing the edits. */
     const r2=await fetch(`/api/dashboard/${apiSlug}/themes`,{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:`${snapshot.theme.themeName||themeLabel} draft`,
       payload:docPayload(snapshot)})});
     const d2=await r2.json().catch(()=>({}));
     if(failed(r2,d2))throw new Error(errOf(d2,'Draft could not be saved.'));
     row=d2.theme;
     setBar({msg:'That Draft was deleted elsewhere — your edits were saved as a new Draft. Live store unchanged until Make Live.'});
    }else if(failed(r,d))throw new Error(errOf(d,'Draft could not be saved.'));
    else row=d.theme;
   }
   /* Ok with no draft id read "Saved ✓" for a draft that cannot be
      reopened or published — not confirmed, say so. */
   if(!row||typeof row.id!=='string'||!row.id)
    throw new Error('Draft save could not be confirmed. Your edits are still in the editor — try Save again.');
   activeRef.current={id:row.id,version:row.version};setActiveId(row.id);
   setDrafts(prev=>[row,...prev.filter(x=>x.id!==row.id)]);
   savedSnapshotRef.current=snapshotJson;lastRowRef.current=row;
   setSaved(snapshotJson);setSaveState('saved');setDetached(false);
   setSavedAt(new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
   if(manual)setBar({msg:'Draft saved now — edits also autosave. Live store unchanged until Make Live.'});
   return row;
  }catch(e:any){
   setSaveState('error');
   setBar({msg:e?.message||'Draft could not be saved. Your edits are still in the editor.',err:true});
   return null;
  }finally{savingRef.current=false;}
 }
 /** Switching editor content must never lose edits: abort the switch if
     the current edits cannot be saved to their draft first. */
 async function saveBeforeSwitch():Promise<boolean>{
  if(!detached&&JSON.stringify(docRef.current)===savedSnapshotRef.current)return true;
  const row=await saveDraft();
  if(row)return true;
  setBar({msg:'Your current edits could not be saved, so nothing was switched — fix the save error (or Save as new draft) and try again.',err:true});
  return false;
 }
 /** Recovery when the active draft is gone/conflicted on the server:
     keep every edit, save them as a brand-new draft. */
 async function saveAsNewDraft(){
  if(busy||libBusy||persistRef.current)return;
  activeRef.current={id:null,version:0};setActiveId(null);
  setBusy('save');await saveDraft(true);setBusy('');
 }
 /* Publish/delete need password reauth server-side: check BEFORE the
    confirm dialog + draft save, and point at the field, instead of
    failing after a confirm with a generic toast. */
 function requirePw(action:string):boolean{
  if(pw)return true;
  setBar({msg:`Enter your password to ${action==='publish'?'Make Live':action}. Nothing was ${action==='publish'?'made Live':'deleted'}.`,err:true});
  setTimeout(()=>{const els=[...document.querySelectorAll<HTMLInputElement>('[data-editor-pw]')];
   els[els.length-1]?.focus();},60);
  return false;
 }
 /** Explicit publish: save-then-publish atomically on the server. */
 /* busy is state: a second Make Live tap landing before re-render
    opened a second confirm and could publish twice. Ref lock. */
 const persistRef=useRef(false);
 async function persist(publish:boolean){
  if(persistRef.current)return;persistRef.current=true;
  try{await persistInner(publish);}finally{persistRef.current=false;}
 }
 async function persistInner(publish:boolean){
  if(busy)return;
  if(!publish){setBusy('save');await saveDraft(true);setBusy('');return;}
  if(!requirePw('publish'))return;
  if(!await confirmOnce({title:`Make “${themeLabel}” Live?`,
   description:'This Draft becomes your Live storefront right away. The current Live theme is backed up and kept as a Draft, so you can switch back anytime.',
   confirmLabel:'Make Live'}))return;
  setBusy('publish');
  try{
   // Save first (queues behind any in-flight autosave): publishing with a
   // stale baseVersion while autosave lands would 409 instead of publishing.
   const savedRow=await saveDraft();if(!savedRow)return;
   const id=savedRow.id;
   const snapshot=docRef.current;
   const r=await fetch(`/api/dashboard/${apiSlug}/themes/${id}/publish`,
    {method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({payload:docPayload(snapshot),password:pw,
      baseVersion:activeRef.current.version})});
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'Make Live failed — your Live store is unchanged.'));
   const row=d.theme as ServerTheme;
   if(!row||typeof row!=='object')
    throw new Error('Make Live could not be confirmed — reload before editing again. Your draft is still saved.');
   activeRef.current={id:null,version:0};setActiveId(null);setDetached(false);setPw('');setShowPw(false);
   setLiveTheme(row);savedSnapshotRef.current=JSON.stringify(snapshot);setSaved(JSON.stringify(snapshot));
   setSaveState('live');setSavedAt('');
   await refreshLibrary();onPublished?.(docPayload(snapshot));
   const editedDuring=JSON.stringify(docRef.current)!==JSON.stringify(snapshot);
   setBar({msg:(d.previousKeptAsDraft===false
    ?'Live now — shoppers see this theme. Draft list is full, so the previous theme is in Backups instead of Drafts.'
    :'Live now — shoppers see this theme. Previous theme kept as a Draft.')
    +(editedDuring?' Edits you made while publishing were not included — they autosave as a new draft.':'')});
   router.refresh();
  }catch(e:any){setBar({msg:e?.message||'Make Live failed.',err:true});}
  finally{setBusy('');}
 }
 /* Autosave: 1.6s after the last edit, to the server draft only. */
 useEffect(()=>{
  if(!dirty||busy)return;
  const t=setTimeout(()=>{saveDraft();},1600);
  return()=>clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[doc,dirty,busy]);
 function discard(){try{const s=JSON.parse(saved) as Doc;
  past.current=[...past.current,docRef.current];future.current=[];
  docRef.current=s;setDoc(s);setPanel(null);lastPush.current=0;bump(x=>x+1);
  setSaveState(activeRef.current.id?'saved':'live');
  /* One mis-tap threw edits away with no way back named (Undo does
     restore them) and the Discard button unmounted under focus. */
  setBar({msg:'Changes since the last draft save discarded — tap Undo (top) to bring them back.'});
  setTimeout(()=>document.querySelector<HTMLElement>('[aria-label="Undo"]')?.focus(),50);}catch{/* snapshot is our own JSON */}}
 async function goBack(){
  /* Back during Make Live/Save: goBack saved a draft and unmounted
     the editor while publish was still in flight — the publish
     then landed on a screen the seller had left. Wait it out. */
  if(busy){setBar({msg:busy==='publish'?'Making Live — wait a moment, then go back.':'Saving — wait a moment, then go back.',err:true});return;}
  if(dirty||detached){
   const row=await saveDraft(); // try to keep the edits, don't just warn
   if(!row&&!await confirmOnce({title:'Leave without saving?',
    description:'Your theme changes could not be saved to a draft. Leave the editor and lose them?',
    confirmLabel:'Leave',danger:true}))return;
  }
  if(onBack)onBack();else router.push(`/dashboard/${slug}`);
 }
 const reveal=(id:string)=>setTimeout(()=>{
  const behavior=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  document.getElementById(`preview-sec-${id}`)?.scrollIntoView({behavior,block:'center'});
  document.getElementById(`rail-sec-${id}`)?.scrollIntoView({behavior,block:'nearest'});
 },80);
 function addSection(type:string){
  if(sections.length>=MAX_SECTIONS){setBar({msg:`Maximum ${MAX_SECTIONS} sections reached.`,err:true});return;}
  const s=newSection(type);
  update(d=>{const a=[...d.sections];
   const at=panel?.kind==='section'?a.findIndex(x=>x.id===panel.id):-1;
   a.splice(at>=0?at+1:a.length,0,s);return{...d,sections:a};});
  setPicker(false);setPickerQ('');setPanel({kind:'section',id:s.id});setRailOpen(false);reveal(s.id);
  /* The tapped picker card unmounts: land in the new section's
     settings instead of dropping focus to <body>. */
  focusById('theme-inspector-close');
 }
 function duplicate(id:string){
  if(sections.length>=MAX_SECTIONS){setBar({msg:`Maximum ${MAX_SECTIONS} sections reached.`,err:true});return;}
  const src=sections.find(s=>s.id===id);if(!src)return;
  const c=duplicateSection(src);
  /* A titled section's copy kept the exact title: two identical rail
     rows, and every Move/Delete aria-label identical too. */
  const baseTitle=src.title?.trim()||sectionDef(src.type)?.label||src.type;
  if(!/\(copy\)$/i.test(baseTitle))c.title=`${baseTitle} (copy)`;
  update(d=>{const a=[...d.sections];a.splice(a.findIndex(x=>x.id===id)+1,0,c);
   return{...d,sections:a};});
  setPanel({kind:'section',id:c.id});reveal(c.id);
  /* Inspector opens for the copy; focus stayed on the original's
     Duplicate button behind it (addSection already lands inside). */
  focusById('theme-inspector-close');
 }
 function removeSection(id:string){
  const s=sections.find(x=>x.id===id);
  update(d=>({...d,sections:d.sections.filter(x=>x.id!==id)}));
  if(panel?.kind==='section'&&panel.id===id)setPanel(null);
  /* The Delete button just tapped unmounts with its row/inspector:
     keyboard focus fell to <body>. Land on Add section. */
  focusById('theme-add-section');
  /* Ctrl+Z means nothing on a phone — name the Undo button. */
  setBar({msg:`Removed “${s?.title||s?.type||'section'}” — tap Undo (top) to bring it back.`});
 }
 function move(id:string,dir:number){
  const i=sections.findIndex(x=>x.id===id);const j=i+dir;
  update(d=>{const a=[...d.sections];const ii=a.findIndex(x=>x.id===id);const jj=ii+dir;
   if(ii<0||jj<0||jj>=a.length)return d;[a[ii],a[jj]]=[a[jj],a[ii]];return{...d,sections:a};});
  reveal(id);
  /* Moving into first/last place disables the very button under
     focus, dropping it to <body>. Land on the opposite Move. */
  if(j===0||j===sections.length-1)setTimeout(()=>{
   document.querySelector<HTMLElement>(
    `#rail-sec-${CSS.escape(id)} [aria-label^="Move "][aria-label*=" ${dir<0?'down':'up'}, section"]`)?.focus();
  },400);
 }
 function dropOn(targetId:string,after:boolean,sourceId?:string){
  const src=sourceId||dragId;
  if(!src||src===targetId)return;
  update(d=>{const a=[...d.sections];const from=a.findIndex(x=>x.id===src);
   if(from<0)return d;const[m]=a.splice(from,1);
   let to=a.findIndex(x=>x.id===targetId)+(after?1:0);
   a.splice(to,0,m);return{...d,sections:a};});
  reveal(src);
 }
 /* Touch/pen drag (HTML5 DnD never fires on phones): pointer-track the grip,
    highlight the row under the finger, drop on release. */
 function gripPointerDown(e:React.PointerEvent,id:string){
  if(e.pointerType==='mouse')return;
  e.preventDefault();setDragId(id);
  let target:{id:string;after:boolean}|null=null;
  const onMove=(ev:PointerEvent)=>{
   const rail=document.getElementById('theme-rail');
   if(rail){const r=rail.getBoundingClientRect();
    if(ev.clientY<r.top+48)rail.scrollBy(0,-14);
    else if(ev.clientY>r.bottom-48)rail.scrollBy(0,14);}
   const row=(document.elementFromPoint(ev.clientX,ev.clientY) as HTMLElement|null)
    ?.closest('[data-rail-id]') as HTMLElement|null;
   if(!row||row.dataset.railId===id){target=null;setOver(null);return;}
   const r=row.getBoundingClientRect();
   target={id:row.dataset.railId!,after:ev.clientY>r.top+r.height/2};
   setOver(o=>o&&o.id===target!.id&&o.after===target!.after?o:target);
  };
  const finish=(drop:boolean)=>{window.removeEventListener('pointermove',onMove);
   window.removeEventListener('pointerup',onUp);window.removeEventListener('pointercancel',onCancel);
   if(drop&&target)dropOn(target.id,target.after,id);
   setDragId(null);setOver(null);};
  const onUp=()=>finish(true);
  const onCancel=()=>finish(false); // interrupted touch: cancel, never drop
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
  window.addEventListener('pointercancel',onCancel);
 }
 /* ---------- custom AI sections ---------- */
 function insertSection(s:Section){
  if(sections.length>=MAX_SECTIONS){setBar({msg:`Maximum ${MAX_SECTIONS} sections reached.`,err:true});return false;}
  update(d=>{const a=[...d.sections];
   const at=panel?.kind==='section'?a.findIndex(x=>x.id===panel.id):-1;
   a.splice(at>=0?at+1:a.length,0,s);return{...d,sections:a};});
  setPicker(false);setPickerQ('');setPanel({kind:'section',id:s.id});
  setRailOpen(false);reveal(s.id);focusById('theme-inspector-close');return true;
 }
 function insertSavedCustom(item:any){
  const sec=(item?.section&&typeof item.section==='object')?item.section:(item||{});
  const s=newSection('custom');
  insertSection({...s,title:txt(item?.name)||txt(sec.title)||'My section',
   html:txt(sec.html)||txt(item?.html),css:txt(sec.css)||txt(item?.css),
   settings:{...((sec.settings&&typeof sec.settings==='object'&&!Array.isArray(sec.settings))?sec.settings
    :(item?.settings&&typeof item.settings==='object'&&!Array.isArray(item.settings))?item.settings:{})}});
 }
 async function saveToLibrary(s:Section){
  if(!s.html?.trim()){setBar({msg:'Add some HTML first, then save it to your library.',err:true});return;}
  if(!beginLib())return;
  try{
   const r=await fetch(`/api/dashboard/${apiSlug}/saved-sections`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:s.title||'My section',section:s})});
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'Could not save the section.'));
   if(!d.savedSection||typeof d.savedSection!=='object'
    ||!(typeof d.savedSection.id==='string'||typeof d.savedSection.id==='number')||!String(d.savedSection.id))
    throw new Error('Section save could not be confirmed — check Add section before saving again.');
   setCustomLib(prev=>[{...d.savedSection,id:String(d.savedSection.id)},...prev.filter(x=>String(x.id)!==String(d.savedSection.id))]);
   setBar({msg:`“${nameOf(d.savedSection.name,'My section')}” saved to your account. Find it in Add section.`});
  }catch(e:any){setBar({msg:e?.message||'Could not save the section.',err:true});}
  finally{endLib();}
 }
 async function deleteSavedCustom(item:any){
  /* No lib guard: while the DELETE was in flight a second tap
     confirmed and deleted again (error toast after success). */
  if(!beginLib())return;
  try{
  if(!await confirmOnce({title:`Delete saved section “${nameOf(item?.name,'My section')}”?`,
   description:'Removed from My custom sections. Sections already on your home page stay.',
   confirmLabel:'Delete',danger:true}))return;
  const r=await fetch(`/api/dashboard/${apiSlug}/saved-sections/${item.id}`,
   {method:'DELETE'}).catch(()=>null);
  const dd=r?await r.json().catch(()=>({})):null;
  /* 200 {ok:false} read as deleted and removed the row locally. */
  if(r?.ok&&dd?.ok!==false){setCustomLib(prev=>prev.filter(x=>x.id!==item.id));
   setBar({msg:`“${nameOf(item?.name,'My section')}” removed from My custom sections.`});
   /* The tapped Delete unmounted with its row: focus to <body>
      behind the picker. Land back in the picker search. */
   setTimeout(()=>pickerSearchRef.current?.focus(),50);}
  else setBar({msg:'Could not delete that saved section.',err:true});
  }finally{endLib();}
 }
 /** Paste/upload of AI code: <style> moves to CSS box, scripts reported. */
 function applyCustomCode(s:Section,raw:string,source:string){
  const ex=extractSectionCode(raw);
  if(!ex.html&&!ex.css){setBar({msg:`No HTML found in that ${source}.`,err:true});return;}
  patchSection(s.id,{html:ex.html.slice(0,20000),
   css:[ex.css,s.css&&ex.css&&!s.css.includes(ex.css)?s.css:''].filter(Boolean)
    .join('\n').slice(0,10000)||s.css||''});
  const notes=[ex.hadStyle?'<style> moved to the CSS box':'',
   ex.hadScript?'scripts/iframes were removed for safety':'',
   ex.hadDocument?'full page unwrapped to its body':''].filter(Boolean);
  setBar({msg:`Section code loaded from ${source} — preview updated.${notes.length?' Note: '+notes.join('; ')+'.':''} It autosaves to your draft.`});
 }

 /* ---------- theme library / server drafts ---------- */
 function loadServerTheme(row:ServerTheme){
  const pl=row?.payload;
  if(!pl||typeof pl!=='object'||!pl.theme||typeof pl.theme!=='object'||Array.isArray(pl.theme))return;
  const next:Doc={theme:sanitizeColorsFonts({...defaultTheme,...pl.theme,headingFont:pl.theme?.headingFont||pl.theme?.font||defaultTheme.headingFont}),
   sections:normalizeSections(JSON.parse(JSON.stringify(Array.isArray(pl.sections)?pl.sections:[]))),
   header:pl.header&&typeof pl.header==='object'&&!Array.isArray(pl.header)?pl.header:{},
   footer:pl.footer&&typeof pl.footer==='object'&&!Array.isArray(pl.footer)?pl.footer:{}};
  /* History must not cross a draft boundary: undoing into the previous
     document would autosave it over the draft just opened. */
  past.current=[];future.current=[];lastPush.current=0;
  setDetached(false);
  docRef.current=next;setDoc(next);savedSnapshotRef.current=JSON.stringify(next);setSaved(JSON.stringify(next));
  if(row.status==='draft'){
   activeRef.current={id:String(row.id),
    version:typeof row.version==='number'&&Number.isFinite(row.version)?row.version:0};
   setActiveId(String(row.id));
   setSaveState('saved');
  }else{activeRef.current={id:null,version:0};setActiveId(null);setSaveState('live');}
  setPanel(null);bump(x=>x+1);
 }
 async function previewDraft(d:ServerTheme){
  /* No silent bypass from the Themes modal: opening a draft always says
     plainly that it edits a Draft (not the Live store) first. Whether
     drafts should be editable at all is Muzammil's pending decision —
     behaviour unchanged, only the honesty of the entry point. */
  if(!await confirmOnce({title:`Edit Draft “${nameOf(d.name,'Untitled draft')}”?`,
   description:'This draft is not Live — shoppers keep seeing the Live theme. It replaces what is in the editor now; your current edits autosave to their own draft first. Nothing goes Live until Make Live.',
   confirmLabel:'Edit draft'}))return;
  if(!await saveBeforeSwitch())return;
  loadServerTheme(d);setThemesOpen(false);
  setBar({msg:`Editing Draft “${nameOf(d.name,'Untitled draft')}” (not Live) — Make Live when ready. Shoppers still see the Live theme.`});
 }
 async function publishDraft(d:ServerTheme){
  if(!requirePw('publish'))return;
  if(activeRef.current.id===d.id){setThemesOpen(false);await persist(true);return;}
  if(!await saveBeforeSwitch())return; // never lose unsaved edits
  if(!await confirmOnce({title:`Make “${nameOf(d.name,'Untitled draft')}” Live?`,
   description:'This Draft becomes your Live storefront theme right away. The current Live theme is backed up and kept as a Draft.',
   confirmLabel:'Make Live'}))return;
  setBusy('publish');
  try{
   const r=await fetch(`/api/dashboard/${apiSlug}/themes/${d.id}/publish`,
    {method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({password:pw})});
   const data=await r.json().catch(()=>({}));
   if(r.status===404){await refreshLibrary();
    throw new Error('That Draft no longer exists (deleted elsewhere) — list refreshed. Your Live theme is unchanged.');}
   if(failed(r,data))throw new Error(errOf(data,'Make Live failed.'));
   /* Password stayed in the field after a library Make Live
      (persist/delete clear it) — visible if Show was on. */
   setPw('');setShowPw(false);
   setThemesOpen(false);await refreshLibrary();
   /* Ok with no theme row crashed loadServerTheme after a
      successful Make Live — fall back to the draft payload. */
   if(data.theme&&typeof data.theme==='object')loadServerTheme(data.theme);
   else if(d.payload)loadServerTheme({...d,status:'live'} as ServerTheme);
   onPublished?.(data.theme?.payload||d.payload);
   setBar({msg:data.previousKeptAsDraft===false
    ?`Live now: “${nameOf(d.name,'Untitled draft')}” — shoppers see it. Draft list is full, so the previous theme is in Backups instead of Drafts.`
    :`Live now: “${nameOf(d.name,'Untitled draft')}” — shoppers see it. Previous theme kept as a Draft.`});
   router.refresh();
  }catch(e:any){setBar({msg:e?.message||'Make Live failed.',err:true});}
  finally{setBusy('');}
 }
 async function createServerDraft(name:string,payload:any,load=false){
  const r=await fetch(`/api/dashboard/${apiSlug}/themes`,{method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name,payload})});
  const d=await r.json().catch(()=>({}));
  if(failed(r,d))throw new Error(errOf(d,'Draft could not be created.'));
  if(!d.theme||typeof d.theme!=='object'||!(typeof d.theme.id==='string'||typeof d.theme.id==='number')||!String(d.theme.id))
   throw new Error('Draft creation could not be confirmed — check the draft list before creating again.');
  const row={...d.theme,id:String(d.theme.id),name:txt(d.theme.name)||name};
  /* Load requested but no usable payload came back: the editor kept
     the old document under an "Imported" success (next48 probe). */
  if(load&&(!row.payload||typeof row.payload!=='object'
   ||!row.payload.theme||typeof row.payload.theme!=='object'||Array.isArray(row.payload.theme)))
   throw new Error('Draft was created but could not be opened here — find it in Drafts & themes.');
  setDrafts(prev=>[row,...prev.filter((x:ServerTheme)=>String(x.id)!==row.id)]);
  if(load)loadServerTheme(row);
  return row as ServerTheme;
 }
 async function duplicateServerTheme(d:ServerTheme){
  if(!beginLib())return;
  try{
   const r=await fetch(`/api/dashboard/${apiSlug}/themes/${d.id}/duplicate`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Duplicate failed.'));
   /* Echo with the SOURCE id replaced the source row and read
      "created" though no copy exists (next54 probe). */
   if(!data.theme||typeof data.theme!=='object'
    ||!(typeof data.theme.id==='string'||typeof data.theme.id==='number')||!String(data.theme.id)
    ||String(data.theme.id)===String(d.id))
    throw new Error('Duplicate could not be confirmed — check the draft list before duplicating again.');
   setDrafts(prev=>[{...data.theme,id:String(data.theme.id)},
    ...prev.filter(x=>String(x.id)!==String(data.theme.id))]);
   setBar({msg:`Draft “${nameOf(data.theme.name,'Untitled draft')}” created.`});
  }catch(e:any){setBar({msg:e?.message||'Duplicate failed.',err:true});}
  finally{endLib();}
 }
 async function deleteServerDraft(d:ServerTheme){
  if(!requirePw('delete'))return;
  if(!beginLib())return;
  try{await deleteServerDraftInner(d);}finally{endLib();}
 }
 async function deleteServerDraftInner(d:ServerTheme){
  if(!await confirmOnce({title:`Delete Draft “${nameOf(d.name,'Untitled draft')}”?`,
   description:activeRef.current.id===d.id
    ?'This is the draft open in the editor. It is removed from your account; the editor content stays on screen (not Live) and your next edit starts a new Draft.'
    :'Removed from your account. Your Live theme is unchanged.',
   confirmLabel:'Delete draft',danger:true}))return;
  const r=await fetch(`/api/dashboard/${apiSlug}/themes/${d.id}`,
   {method:'DELETE',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:pw})}).catch(()=>null);
  const delData=r?await r.clone().json().catch(()=>({})):null;
  /* 200 {ok:false} read as deleted: row gone, password cleared. */
  if(r?.ok&&delData?.ok!==false){setPw('');
   setDrafts(prev=>prev.filter(x=>x.id!==d.id));
   if(activeRef.current.id===d.id){activeRef.current={id:null,version:0};
    setActiveId(null);setDetached(true);setSaveState('saved');
    setBar({msg:`Draft “${nameOf(d.name,'Untitled draft')}” deleted. What is in the editor is not Live — your next edit starts a new Draft, or Make Live to apply it.`});
    focusById('theme-library-close');
    return;}
   setBar({msg:`Draft “${nameOf(d.name,'Untitled draft')}” deleted.`});
   /* Row gone under focus: land on the library Close button. */
   focusById('theme-library-close');
  }else{setBar({msg:errOf(delData,'Could not delete that draft.'),err:true});}
 }
 async function renameServerDraft(d:ServerTheme,name:string){
  const r=await fetch(`/api/dashboard/${apiSlug}/themes/${d.id}`,{method:'PATCH',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({name})})
   .catch(()=>null);
  const data=r?await r.json().catch(()=>({})):null;
  if(r?.ok&&data?.ok!==false&&data?.theme&&typeof data.theme==='object'){
   const ver=typeof data.theme.version==='number'&&Number.isFinite(data.theme.version)
    ?data.theme.version:undefined;
   setDrafts(prev=>prev.map(x=>String(x.id)===String(d.id)?{...x,name:txt(data.theme.name)||name,...(ver!=null?{version:ver}:{})}:x));
   if(activeRef.current.id===String(d.id)&&ver!=null)activeRef.current.version=ver;
   /* Echo carrying a different name: the bar claimed the typed
      name while the list showed the echo (next54 probe). Say the
      name that actually came back. */
   const echoName=txt(data.theme.name).trim();
   setBar({msg:echoName&&echoName!==name.trim()
    ?`Draft is named “${echoName}” — reload the draft list if that is not what you typed.`
    :`Draft renamed to “${name}”.`});return true;
  }else{setBar({msg:'Could not rename that draft.',err:true});return false;}
 }
 const previewingRef=useRef(false);
 async function copyPreviewLink(d:ServerTheme){
  /* No busy state on this button: a same-tick double-tap minted two
     preview links (themes-home got this guard in next40). */
  if(previewingRef.current)return;previewingRef.current=true;
  try{
   if(activeRef.current.id===d.id&&!await saveBeforeSwitch())return;
   const r=await fetch(`/api/dashboard/${apiSlug}/themes/${d.id}/preview-link`,
    {method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Preview link failed.'));
   /* Ok with no url copied "…undefined" and claimed success. */
   if(typeof data.url!=='string'||!/^\/(?![\/\\])/.test(data.url))throw new Error('Preview link failed — no link came back. Try again.');
   await copyText(`${window.location.origin}${data.url}`,
    'Preview link copied — anyone with it can view this draft for 7 days. Saving the draft again revokes it.');
  }catch(e:any){setBar({msg:e?.message||'Preview link failed.',err:true});}
  finally{previewingRef.current=false;}
 }
 async function restoreSnapshot(snap:{id:string;name:string}){
  if(!beginLib())return;
  try{
   if(!await saveBeforeSwitch())return; // keep current edits before replacing them
   const r=await fetch(
    `/api/dashboard/${apiSlug}/themes/snapshots/${snap.id}/restore`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Restore failed.'));
   /* No id check: restored.id became "undefined", so every later
      autosave PATCHed /themes/undefined (next54 probe). */
   if(!data.theme||typeof data.theme!=='object'
    ||!(typeof data.theme.id==='string'||typeof data.theme.id==='number')||!String(data.theme.id)
    ||!data.theme.payload
    ||typeof data.theme.payload!=='object'
    ||!data.theme.payload.theme||typeof data.theme.payload.theme!=='object'
    ||Array.isArray(data.theme.payload.theme))
    throw new Error('Restore could not be confirmed — check the draft list before restoring again.');
   const restored={...data.theme,id:String(data.theme.id)};
   setDrafts(prev=>[restored,...prev.filter(x=>String(x.id)!==restored.id)]);
   setThemesOpen(false);
   loadServerTheme(restored);
   setBar({msg:`Backup restored as Draft “${nameOf(data.theme.name,'Untitled draft')}” — Make Live when ready. Live store unchanged.`});
  }catch(e:any){setBar({msg:e?.message||'Restore failed.',err:true});}
  finally{endLib();}
 }
 const importingRef=useRef(false);
 async function importThemeData(input:unknown,source:string){
  /* Import button stays enabled while the first import saves: a
     double-tap created the same draft twice (second load won). */
  if(importingRef.current)return false;importingRef.current=true;
  try{
  const r=validateThemeJson(input);
  if(!r.ok){setImportErr(r.error);return false;}
  setImportErr('');
  if(!await saveBeforeSwitch()){ // importing replaces the editor
   setImportErr('Your current edits could not be saved, so the import was not opened. Save them first, then import again.');
   return false;}
  try{
   const row=await createServerDraft(r.name,
    {theme:{...defaultTheme,...r.theme,headingFont:r.theme?.headingFont||r.theme?.font||defaultTheme.headingFont},sections:r.sections,
     header:r.header||docRef.current.header,
     footer:r.footer||docRef.current.footer},true);
   setThemesOpen(false);setImportText('');
   setBar({msg:`Imported “${nameOf(row.name,'Imported theme')}” from ${source} as a server draft — Make Live to apply it.${r.notes.length?' '+r.notes.join(' '):''}`});
   return true;
  }catch(e:any){setImportErr(e?.message||'Import failed.');return false;}
  }finally{importingRef.current=false;}
 }
 async function uploadThemeZip(file:File){
  if(zipBusy||zipBusyRef.current)return;zipBusyRef.current=true;
  try{await uploadThemeZipInner(file);}finally{zipBusyRef.current=false;}
 }
 async function uploadThemeZipInner(file:File){
  if(!/\.zip$/i.test(file.name)){setImportErr('Upload a .zip file.');return}
  if(!file.size){setImportErr('That .zip file is empty — pick the theme zip again.');return}
  if(file.size>25*1024*1024){setImportErr('Theme zip is too large (max 25 MB).');return}
  if(!await confirmOnce({title:'Upload this theme .zip?',
   description:'Storvia or Shopify theme zip — added as a server draft for preview. Your Live theme stays until Make Live.',
   confirmLabel:'Upload zip'}))return;
  setZipBusy(true);setImportErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${apiSlug}/theme-import`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'Theme zip import failed.'));
   if(d.storviaTheme){await importThemeData(d.storviaTheme,'theme .zip');
    const notes=[...(Array.isArray(d.unmapped)&&d.unmapped.length?[`not converted: ${d.unmapped.filter((x:any)=>typeof x==='string').join(', ')}`]:[]),
     ...(Array.isArray(d.report?.notes)?d.report.notes.filter((x:any)=>typeof x==='string'):[])];
    if(notes.length)setBar({msg:`Draft ready. ${notes.join(' ')} Preview, then Make Live.`});}
   else setImportErr((typeof d.error==='string'&&d.error)||(typeof d.message==='string'&&d.message)
    ||'That zip did not contain a usable theme (no Storvia theme.json and no convertible Shopify sections). Your Live theme is unchanged.');
  }catch(e:any){setImportErr(e?.message||'Theme zip import failed.');}
  finally{setZipBusy(false);}
 }
 const pickerDefs=useMemo(()=>{
  /* Split compounds + typos: "whats app", "tik tok", "slide show",
     "news letter", "baner", "gallry" found no section. */
  const q=pickerQ.trim().toLowerCase()
   .replace(/whats\s+app/g,'whatsapp').replace(/tik\s+tok/g,'tiktok')
   .replace(/you\s+tube/g,'youtube').replace(/insta\s+gram/g,'instagram')
   .replace(/face\s+book/g,'facebook').replace(/slide\s+show/g,'slideshow')
   .replace(/news\s+letter/g,'newsletter');
  /* Human words: sellers type slider/photo/discount/sawal, catalogue
     says slideshow/gallery/countdown/faq — those searches found none. */
  const SYN:Record<string,string[]>={slider:['slideshow','testimonials','gallery','logo','featured products','product grid'],photo:['gallery','image'],
   tasveer:['gallery','image'],discount:['countdown','sale','banner'],coupon:['countdown','sale','banner'],
   sawal:['faq'],question:['faq'],review:['testimonials'],reviews:['testimonials'],
   brand:['logo'],email:['newsletter','rich text','faq'],timer:['countdown','banner'],offer:['countdown','sale','banner','featured','multi-column'],
   subscribe:['newsletter'],signup:['newsletter','banner','countdown'],stars:['testimonials'],
   rating:['testimonials'],story:['rich text','text','image with text','hero'],
   about:['text','rich text','faq'],trust:['multi-column','logo'],delivery:['multi-column','collapsible','banner','faq'],
   shipping:['multi-column','collapsible','banner'],returns:['multi-column','collapsible'],
   products:['product'],collection:['collection','banner'],collections:['collection'],
   categories:['collection'],category:['collection'],
   best:['featured','multi-column'],sellers:['featured','product'],seller:['featured'],
   arrivals:['product','featured','banner'],arrival:['product'],
   instagram:['gallery','logo'],social:['logo','gallery'],
   contact:['faq','rich text'],map:['rich text'],
   location:['rich text'],hours:['collapsible','rich text'],
   whatsapp:['rich text'],promo:['countdown','sale','slideshow'],
   heading:['rich text','text','hero'],cta:['hero','banner','button'],
   reel:['video'],reels:['video'],tiktok:['video'],youtube:['video'],
   /* next1 probe: everyday section names that found nothing —
      "sale banner", "pricing table", "accordion", "carousel",
      "benefits", "opening hours", "shop all", "before after"… */
   sale:['countdown','sale','banner','slideshow'],
   banner:['banner','slideshow','video'],
   hero:['hero','image banner','video'],
   pricing:['multi-column'],plan:['multi-column'],table:['multi-column','collapsible'],
   comparison:['multi-column','collapsible'],
   before:['gallery','image with text'],after:['gallery','image with text'],
   benefits:['multi-column'],guarantee:['multi-column','collapsible'],
   badge:['multi-column','logo'],badges:['multi-column','logo'],
   icon:['multi-column','logo'],features:['multi-column'],
   list:['multi-column','logo list','collapsible','newsletter'],
   carousel:['slideshow','gallery','featured products','product grid','logo'],
   accordion:['collapsible','faq'],tabs:['collapsible'],tab:['collapsible'],
   dropdown:['collapsible','faq'],
   address:['rich text','collapsible','faq'],opening:['collapsible','rich text'],
   store:['rich text','collapsible'],team:['multi-column','rich text'],
   staff:['multi-column','rich text'],client:['logo','testimonials'],
   press:['logo'],quote:['testimonials','rich text'],
   help:['faq','collapsible'],policy:['collapsible','rich text','faq'],
   info:['collapsible','rich text','faq'],
   shop:['product','collection','gallery'],look:['gallery','image with text','collection','product'],
   follow:['logo','gallery','newsletter'],seen:['logo'],
   grid:['gallery','product grid','collection list'],
   item:['featured product','product'],single:['featured product'],
   buy:['featured product'],button:['button','featured product','newsletter','rich text'],
   welcome:['hero','rich text','banner','countdown'],intro:['hero','rich text','text'],
   cover:['hero','banner'],ends:['countdown'],limited:['countdown'],
   time:['countdown'],lookbook:['gallery'],masonry:['gallery'],
   hotspot:['gallery','image with text'],
   shoppable:['gallery','featured product'],
   form:['newsletter','rich text','faq','testimonials'],
   /* next15 probe (~140 everyday section searches; blog/gift-card/
      popup/cookie/age/wishlist/compare/filter/currency/language
      sections do not exist — honest no-match or pointer below):
      "faq section" (section was a killer word, now filler),
      "logo slider", "payment icons", "social links", "contact form",
      "opening times", "meet the team", "stats", "how it works",
      "why choose us", "money back", "whatsapp/call button",
      "discount/offer banner", "hero video", "category tiles",
      "trending/popular/recommended/related", "quick buy",
      "add to cart", "instagram feed", "shorts", "two columns",
      "split", "full width", "background image", "flash sale",
      "deal of the day", "terms/privacy", "subtitle". */
   payment:['multi-column','logo','collapsible'],
   icons:['multi-column','logo'],methods:['multi-column','collapsible'],
   links:['logo','rich text'],times:['collapsible','rich text'],
   meet:['multi-column','rich text'],stats:['multi-column'],
   numbers:['multi-column'],counter:['multi-column'],
   steps:['multi-column'],how:['multi-column','faq','video','collapsible'],
   works:['multi-column'],why:['multi-column'],choose:['multi-column'],
   money:['multi-column','collapsible'],
   back:['multi-column','collapsible','returns','featured','countdown'],
   call:['rich text','faq','hero','banner'],video:['video','hero','banner'],
   tiles:['collection','gallery'],trending:['featured'],
   /* 'top' also means top banner, not only top selling. */
   popular:['featured'],top:['featured','banner','hero'],selling:['featured','multi-column'],
   recommended:['featured','product'],related:['featured','product'],
   quick:['featured product'],add:['featured product','product'],
   cart:['featured product'],feed:['gallery','logo','video'],
   shorts:['video'],two:['multi-column'],three:['multi-column'],
   split:['image with text','multi-column','banner'],
   half:['image with text','multi-column'],
   full:['banner','hero','slideshow'],width:['banner','hero'],
   screen:['hero','banner','slideshow'],
   background:['hero','banner','slideshow'],
   flash:['countdown','sale'],deal:['countdown','sale','featured','multi-column'],
   daily:['countdown','sale'],special:['countdown','sale','featured'],
   day:['countdown','sale','multi-column','collapsible'],terms:['collapsible','rich text','faq'],condition:['collapsible','rich text','faq'],
   privacy:['collapsible','rich text','faq'],
   subtitle:['rich text','text','hero'],
   chat:['rich text','faq'],phone:['rich text','faq','collapsible'],
   number:['rich text','faq','collapsible'],
   link:['button','rich text','hero','banner'],
   layout:['gallery','product grid','collection list','multi-column'],
   left:['image with text'],right:['image with text'],
   like:['featured','product'],
   /* next16 probe (~175 section searches; blog/gift-card/articles
      sections do not exist — honest no-match): "size chart"
      (collapsible desc says size guide), "team members", "secure
      checkout/payment", "social proof", "process", "bestsellers"
      (one word), "visit us", "directions", "google map/reviews",
      "main/top banner", "text block", "call to action", "cod" /
      "cash on delivery", product-info words (care/ingredients/
      specs/details/highlights/how to use/note/disclaimer),
      trust words (ssl/verified/authentic/warranty/exchange —
      "returns" worked, "exchange" did not), "easy returns",
      "fast/same day/express delivery", "pickup", "branches". */
   size:['collapsible'],chart:['collapsible'],
   member:['multi-column','rich text'],
   secure:['multi-column','collapsible'],
   checkout:['multi-column','collapsible'],
   proof:['testimonials','logo'],
   process:['multi-column'],
   bestsellers:['featured'],bestseller:['featured'],
   visit:['rich text','collapsible'],
   directions:['rich text','collapsible','faq'],
   google:['rich text','testimonials','video'],
   main:['hero','banner','slideshow'],
   block:['rich text','text','multi-column'],
   action:['hero','banner','rich text'],
   cod:['multi-column','collapsible','faq'],
   cash:['multi-column','collapsible','faq'],
   care:['collapsible','rich text'],
   ingredient:['collapsible','rich text'],
   specification:['collapsible','rich text'],
   specs:['collapsible','rich text'],
   detail:['collapsible','rich text'],
   description:['collapsible','rich text'],
   highlight:['collapsible','multi-column','rich text'],
   key:['multi-column','collapsible'],
   included:['collapsible','rich text'],
   use:['collapsible','rich text','faq','video'],
   instruction:['collapsible','rich text','faq'],
   warning:['collapsible','rich text'],
   note:['collapsible','rich text'],
   disclaimer:['collapsible','rich text'],
   certificate:['logo','multi-column'],
   award:['logo','multi-column'],
   ssl:['multi-column','logo'],
   verified:['multi-column','logo'],
   authentic:['multi-column','logo'],
   original:['multi-column','logo','product','featured'],
   warranty:['collapsible','multi-column','faq'],
   exchange:['collapsible','multi-column','faq'],
   easy:['multi-column','collapsible'],
   fast:['multi-column','collapsible','featured','countdown'],
   same:['multi-column','collapsible'],
   express:['multi-column','collapsible'],
   pickup:['collapsible','rich text','faq'],
   branch:['rich text','collapsible'],branches:['rich text','collapsible'],
   outlet:['rich text','collapsible','countdown','sale','featured'],
   event:['rich text','multi-column'],franchise:['rich text','multi-column'],
   job:['rich text','multi-column'],hiring:['rich text','multi-column'],
   workshop:['rich text','multi-column'],class:['rich text','multi-column'],
   career:['rich text','multi-column'],
   /* next17 probe (~180 fresh section searches; loyalty/referral/
      affiliate/wholesale/personalised sections do not exist — honest
      no-match; strip/whatsapp-button/popup get pointers below):
      "eid/ramadan/black friday", "browse categories", "product
      cards", "price/rate list", "catalogue", "customer photos",
      "ugc/unboxing/demo/tutorial", "nutrition/measurement/washing",
      "refund/order info", "track parcel", "email address",
      "social media", "youtube channel", "short videos", "outfit
      ideas", "gift guide", "bundle/combo", "buy 2 get 1" (numbers
      + get are filler below), "free shipping/delivery banner",
      "coupon code banner", "mailing list", "early access/waitlist/
      coming soon", "launch/new/latest drop", "ends tonight/last
      chance/hurry", "limited/low stock", "back in stock/restock",
      "trending now" (now filler), "most loved", "top/highest rated",
      "five star", "premium/luxury collection", "discounted
      products", "clearance", "save more" (more filler), "welcome/
      signup discount", "gift voucher", "enquiry form", "write a
      review", "delivery/courier partners", "press/media mentions",
      "certifications", "founder/journey/mission/values", "usp",
      "authenticity/promise/commitment", "eco/organic/handmade/
      made in pakistan", "pickup/collection points", "business/
      holiday hours", "faq about delivery", "common questions",
      "customer care", "logo carousel", "wide/big banner",
      "parallax". */
   eid:['countdown','sale','banner'],ramadan:['countdown','sale','banner'],
   friday:['countdown','sale','banner'],black:['countdown','sale','banner'],
   browse:['collection','product'],
   card:['multi-column','collection','product'],
   cards:['collection','product','gallery','multi-column'],
   price:['multi-column','collapsible'],rate:['multi-column','collapsible'],
   catalogue:['product','collection'],catalog:['product','collection'],
   customer:['testimonials','gallery','rich text','collapsible','faq'],
   ugc:['gallery','testimonials'],unboxing:['video','gallery'],
   demo:['video'],tutorial:['video','collapsible','faq'],
   nutrition:['collapsible','rich text'],measurement:['collapsible'],
   washing:['collapsible','rich text'],
   refund:['collapsible','faq','multi-column'],
   order:['faq','collapsible','rich text','featured product','hero','banner'],
   track:['faq','collapsible','rich text'],
   parcel:['faq','collapsible','rich text'],
   tracking:['faq','collapsible','rich text'],
   media:['logo','gallery','video'],channel:['video','logo'],
   short:['video'],outfit:['gallery','image with text','collection'],
   ideas:['gallery','collection','rich text'],
   gift:['featured','collection','gallery','banner','countdown'],
   guide:['rich text','collapsible','faq','gallery'],
   bundle:['featured','product','multi-column'],
   combo:['featured','product','multi-column'],
   free:['banner','countdown','multi-column','collapsible'],
   code:['banner','countdown','rich text'],
   mailing:['newsletter'],join:['newsletter'],
   early:['newsletter','countdown'],access:['newsletter','countdown'],
   waitlist:['newsletter'],coming:['countdown','newsletter','banner'],
   soon:['countdown','banner','newsletter'],
   launch:['countdown','banner'],
   drop:['countdown','featured','banner'],
   new:['featured','product','banner','countdown'],
   latest:['featured','product'],fresh:['featured','product'],
   just:['featured','product'],landed:['featured','product'],
   tonight:['countdown','sale'],last:['countdown','sale'],
   chance:['countdown','sale'],hurry:['countdown','sale'],
   stock:['countdown','featured','product'],
   low:['countdown','featured'],restock:['featured','product','banner'],
   most:['featured','testimonials'],loved:['featured','testimonials'],
   favourite:['featured','testimonials'],favorite:['featured','testimonials'],
   rated:['testimonials','featured'],highest:['testimonials','featured'],
   five:['testimonials'],star:['testimonials'],
   quality:['multi-column','rich text','testimonials'],
   premium:['featured','collection','hero','banner'],
   luxury:['featured','collection','hero','banner'],
   discounted:['countdown','sale','featured','product'],
   clearance:['countdown','sale','featured'],
   save:['countdown','sale','banner','featured','multi-column'],
   extra:['countdown','sale','banner'],
   additional:['countdown','sale','banner'],
   student:['countdown','sale','banner'],
   first:['featured','banner','countdown'],
   voucher:['countdown','sale','banner','rich text'],
   enquiry:['faq','rich text','newsletter'],
   inquiry:['faq','rich text','newsletter'],
   write:['testimonials','rich text'],
   partners:['logo','multi-column'],partner:['logo','multi-column'],
   courier:['multi-column','collapsible','logo'],
   mention:['logo','testimonials'],mentions:['logo','testimonials'],
   certification:['logo','multi-column'],
   founder:['rich text','image with text','multi-column'],
   journey:['rich text','text','image with text','multi-column'],
   mission:['rich text','text','image with text','multi-column'],
   values:['rich text','text','multi-column'],
   statement:['rich text','text'],usp:['multi-column'],
   points:['multi-column','collapsible','rich text','collection'],
   authenticity:['multi-column','logo','collapsible'],
   promise:['multi-column','rich text','collapsible'],
   commitment:['rich text','multi-column','collapsible'],
   sustainability:['rich text','text','multi-column','image with text'],
   eco:['rich text','multi-column'],friendly:['rich text','multi-column'],
   organic:['rich text','text','multi-column','image with text'],
   handmade:['rich text','text','multi-column','image with text'],
   local:['rich text','text','multi-column','image with text','logo'],
   made:['rich text','multi-column'],
   pakistan:['rich text','multi-column','faq'],
   business:['rich text','collapsible','faq'],
   holiday:['countdown','banner','collapsible','rich text'],
   common:['faq'],wide:['banner','hero','slideshow'],
   big:['banner','hero','slideshow'],
   parallax:['hero','banner','slideshow'],
   menu:['multi-column','collapsible'],
   style:['gallery','rich text','image with text'],
   feedback:['faq','rich text','testimonials'],
   featured:['featured','logo'],
   support:['faq','collapsible','rich text','multi-column'],
   need:['faq','collapsible','rich text'],
   touch:['faq','rich text','newsletter'],
   reach:['faq','rich text','newsletter'],
   talk:['faq','rich text','newsletter'],
   message:['faq','rich text','newsletter'],
   find:['faq','rich text','newsletter'],
   locate:['faq','rich text','newsletter'],
   embed:['rich text'],
   gone:['countdown','featured'],almost:['countdown','featured'],
   week:['countdown','sale'],weekly:['countdown','sale'],
   monthly:['countdown','sale'],
   bulk:['multi-column','faq','rich text'],
   text:['text','rich text','banner'],
   /* next18 probe (~85 fresh Roman/English section searches;
      wishlist/compare/filter/quick-view/cookie/age/wafadari stay
      honest no-match): Roman nouns, product-type words a seller
      types instead of "featured products" (shoes/kapray/perfume),
      season/festival sale words, rabta/pata/timing. */
   jawab:['faq'],grahak:['testimonials'],dukaan:['rich text','collapsible'],
   kahani:['rich text','image with text'],paisa:['multi-column','collapsible'],
   wapis:['collapsible','multi-column'],muft:['banner','countdown','multi-column','collapsible'],
   nayi:['featured','product','banner'],naya:['featured','product','banner'],
   saman:['product','featured','collection'],maal:['product','featured','collection'],
   kapray:['featured','collection','product'],joote:['featured','collection','product'],
   shoes:['featured','collection','product'],clothes:['featured','collection','product'],
   clothing:['featured','collection','product'],perfume:['featured','collection','product'],
   watch:['featured','collection','product'],jewellery:['featured','collection','product'],
   jewelry:['featured','collection','product'],makeup:['featured','collection','product'],
   cosmetics:['featured','collection','product'],grocery:['featured','collection','product'],
   electronics:['featured','collection','product'],furniture:['featured','collection','product'],
   rabta:['faq','rich text'],pata:['rich text','collapsible','faq'],
   timing:['collapsible','rich text'],waqt:['collapsible','rich text'],
   khulne:['collapsible','rich text'],band:['collapsible','rich text'],
   chutti:['collapsible','rich text','countdown','banner'],
   ramzan:['countdown','sale','banner'],azadi:['countdown','sale','banner'],
   august:['countdown','sale','banner'],independence:['countdown','sale','banner'],
   winter:['collection','featured','banner','countdown'],
   summer:['collection','featured','banner','countdown'],
   garmi:['collection','featured','banner','countdown'],
   sardi:['collection','featured','banner','countdown'],
   piece:['featured','product','countdown'],akhri:['countdown','featured'],
   jaldi:['countdown','sale'],khatam:['countdown','sale'],
   off:['countdown','sale','banner'],percent:['countdown','sale','banner'],
   percentage:['countdown','sale','banner'],
   aadhi:['countdown','sale','multi-column'],qeemat:['countdown','sale','multi-column'],
   tohfa:['featured','collection','banner','countdown'],
   baat:['rich text','faq'],patti:['banner','countdown'],
   /* next19 probe (~17 fresh Roman queries; wishlist stays honest
      no-match): "khush amdeed/salaam/mehman" (welcome hero),
      "tasveerein" (photos), "video lagao" (lagao filler below),
      "qimatein" (prices), "sasti", "brand naam / logo upar",
      "beech mein tasveer" (beech/mein filler), "shuru mein banner".
      "neeche/upar wala hissa" + "aakhir mein" get rail pointers. */
   khush:['hero','rich text','banner'],amdeed:['hero','rich text','banner'],
   salaam:['hero','rich text','banner'],mehman:['hero','rich text','banner'],
   tasveerein:['gallery','image'],tasveeren:['gallery','image'],
   qimatein:['multi-column','collapsible','product'],
   sasti:['countdown','sale','banner','featured'],
   naam:['logo','rich text'],upar:['banner','hero','logo'],
   neeche:['rich text','collapsible','faq'],aakhir:['rich text','collapsible','faq'],
   /* next20: variants of mapped words — "sasta" (sasti mapped),
      "dukan" (dukaan mapped), "bazaar" (shop front = collections/
      products), "mehnga" (price columns). */
   sasta:['countdown','sale','banner','featured'],
   dukan:['rich text','collapsible'],
   bazaar:['collection','product','featured'],
   mehnga:['multi-column','collapsible'],
   /* next21: "bachat" (saving banner), "saste/mehngi" variants —
      same traps as sasta/mehnga. Urdu/dollar get the Theme
      settings pointer below, like currency/language. */
   bachat:['countdown','sale','banner','featured'],
   saste:['countdown','sale','banner','featured'],
   mehngi:['multi-column','collapsible'],
   baner:['banner','hero','slideshow'],slidshow:['slideshow','gallery'],
   gallry:['gallery'],newslater:['newsletter'],countdwon:['countdown'],
   collecton:['collection'],produts:['product','featured']};
  /* 'custom' gets the prominent AI card + library above the grid instead.
     Word-wise: the whole-phrase match failed "photo gallery",
     "customer reviews" orderings and every two-word search whose words
     sit apart in the label+desc. Every typed word must match (directly
     or via a synonym), like Features search. */
  /* "faq?" / "sale!" typed on a phone matched nothing — strip
     punctuation before matching, same as Features search. */
  /* Filler words must not hide a section: "shop all", "shop the look"
     and "follow us" found nothing because all/the/us matched no label. */
  /* 'section'/'it' are filler too: "faq section", "about section"
     and "how it works" found nothing — no label says section/it. */
  /* 'as/and/with/your/whats' too: "as seen in", "terms and
     conditions" and "whats included" each had a filler killer. */
  const STOP=new Set(['the','a','an','all','my','us','for','me','to','of','on','in','section','sections','it','you','may','also','as','and','with','your','whats',
   /* "our brands", "trending now", "save more", "buy 2 get 1",
      "where is my order" — filler/numbers were the killer words. */
   'our','now','more','get','where','is',
   /* next18 Roman filler: "tasveer lagani", "saman dikhana", "sale
      wali patti", "delivery kitne din", "banner change karna",
      "join karo", "email likho", "form bharo", "member bano". */
   'lagani','lagana','dikhana','wali','wala','ki','ka','ke','karna',
   'karo','par','kitne','kitna','din','change','hone','aya','aaya',
   'bano','likho','bharo','dena',
   /* next19: "video lagao", "beech mein tasveer", "shuru mein
      banner", "neeche wala hissa" — verb/place filler killers. */
   'lagao','beech','mein','shuru','hissa']);
  const rawWords=q.replace(/[^a-z0-9\s-]/g,' ').split(/[\s-]+/)
   .filter(w=>w&&!/^\d+$/.test(w));
  const keptWords=rawWords.filter(w=>!STOP.has(w));
  /* Numbers-only search ("2") must not match everything. */
  const words=keptWords.length?keptWords:rawWords.length?rawWords:[q];
  /* Plurals are how people type: "photos", "brands", "videos",
     "questions", "banners" matched nothing (labels are singular) —
     same singularising Features search already does. */
  const singular=(w:string)=>w.length>4&&w.endsWith('ies')?w.slice(0,-3)+'y'
   :w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w;
  return PICKER_ORDER.filter(t=>t!=='custom').map(t=>sectionDef(t)).filter(Boolean)
   .filter((d:any)=>{if(!q)return true;const hay=`${d.label} ${d.desc}`.toLowerCase();
    return words.every(w=>{const s=singular(w);
     return hay.includes(w)||hay.includes(s)
      ||(SYN[w]||SYN[s]||[]).some(x=>hay.includes(x))});}) as any[];
 },[pickerQ]);
 /* Word-boundary, not substring: /ai/ matched "email", "available"
    and "main", so searching email put the Custom AI card above the
    Newsletter section the seller actually wanted. */
 const showCustomCard=!pickerQ.trim()
  /* Embed/form/widget searches are Custom-section jobs (paste HTML);
     they used to dead-end at "No section matches". */
  /* Booking/appointment/survey and blank-space words are Custom
     jobs too — they dead-ended the same way. */
  ||/(^|\s)(custom|ai|code|html|embed|iframe|widget|form|divider|spacer|separator|booking|appointment|reservation|survey|feedback|rsvp|line|blank|gap|space|padding|margin|border)(\s|$)/.test(pickerQ.trim().toLowerCase())
  ||customLib.some(item=>pickerQ.trim().toLowerCase().split(/\s+/)
    .every(w=>item.name.toLowerCase().includes(w)));
 /* Not sections: announcement/header/footer/menu/search/cart live in
    the left rail, currency/language in Theme settings. Searching
    them here dead-ended at "No section matches" with no pointer —
    same trap the announcement pointer fixed, for the rest. */
 const pickerQL=pickerQ.trim().toLowerCase();
 const pickerPointer=/(announcement|marquee|ticker|scrolling|top bar|shipping bar|offer bar|promo bar|sticky bar|sticky banner|(announcement|offer|sale|promo|discount) strip|patti)/.test(pickerQL)
  ?'The announcement bar is not a section — close this and tap “Announcement bar” in the left rail to edit it.'
  :/(^|\s)(header|footer|menu|navigation|search|cart)(\s|$)/.test(pickerQL)
  ?'Header, footer and menu are not sections — close this and tap “Header” or “Footer” in the left rail to edit them.'
  /* next19 Roman place words for the same rail rows: "neeche wala
     hissa / aakhir mein" = footer, "upar wala hissa" = header. */
  :/(neeche|aakhir)/.test(pickerQL)
  ?'The footer (neeche wala hissa) is not a section — close this and tap “Footer” in the left rail to edit it.'
  :/upar wala/.test(pickerQL)
  ?'The header (upar wala hissa) is not a section — close this and tap “Header” in the left rail to edit it.'
  :/(^|\s)(currency|language|favicon|urdu|english|dollar|pkr|rupee|rupees)(\s|$)/.test(pickerQL)
  ?'Currency, language and favicon are not sections — close this and open Theme settings in the left rail.'
  :/(whatsapp (button|float)|floating button|chat bubble)/.test(pickerQL)
  ?'The WhatsApp button is not a section — it lives in Apps in your dashboard, not on the home page.'
  :/(^|\s)popup(\s|$)/.test(pickerQL)
  ?'A popup offer is not a section — find it under Marketing (Newsletter) in your dashboard.'
  :'';

 /* Live preview: shared SectionRenderer, identical to the storefront. */
 const currency=theme.currency||'Rs';
 const placeholder=(title:string,text:string)=>
  <div className={styles.placeholder}><b>{title}</b><p>{text}</p></div>;

 /* ---------- inspector ---------- */
 function inspector(){
  if(!panel)return null;
  const head=(title:string,sub:string)=><div className={styles.inspHead}>
   <div style={{flex:1,minWidth:0}}><h2>{title}</h2><p>{sub}</p></div>
   <button type="button" id="theme-inspector-close" className={styles.iconBtn} aria-label="Close settings"
    onClick={closePanel}><I d={ICON.x} size={16}/></button></div>;

  if(panel.kind==='announcement')return <>
   {head('Announcement bar','The strip above your header. Separate up to 5 messages with | — they rotate on your store.')}
   <CheckField label="Show announcement bar" checked={!annOff(theme.announcementOn)}
    onChange={v=>update(d=>({...d,theme:{...d.theme,announcementOn:v},
     header:{...d.header,showAnnouncement:v}}))}/>
   <F label="Message"><textarea className={styles.input} rows={3} maxLength={600}
    value={theme.announcement||''} onChange={e=>setTheme('announcement',e.target.value)}/></F>
   <F label="Link (optional)"><input className={styles.input}
    placeholder={`/s/${slug}/shop or https://…`} value={theme.announcementLink||''}
    onChange={e=>setTheme('announcementLink',e.target.value)}/></F>
   <div className={styles.grid2}>
    <ColorField label="Bar background" clearable value={theme.announcementBg||''}
     onChange={v=>setTheme('announcementBg',v)}/>
    <ColorField label="Bar text" clearable value={theme.announcementFg||''}
     onChange={v=>setTheme('announcementFg',v)}/></div>
  </>;

  if(panel.kind==='header')return <>
   {head('Header','Logo, menu and header colours. Menus and dropdowns live in the full Header & footer editor.')}
   <F label="Logo text" hint="Blank uses your store name.">
    <input className={styles.input} maxLength={80} placeholder={storeName}
     value={header.logoText||''} onChange={e=>setHeader('logoText',e.target.value)}/></F>
   <ImageField slug={slug} label="Logo image" hint="Blank uses the logo text."
    value={header.logoImage||''} onChange={v=>setHeader('logoImage',v)}/>
   <RangeField label="Logo width" value={Number(header.logoWidth)||140} min={24} max={320}
    unit="px" onChange={v=>setHeader('logoWidth',v)}/>
   <SegField label="Header style" value={theme.headerStyle||'classic'}
    options={[['classic','Classic'],['dark','Dark'],['centered','Centered'],['minimal','Minimal']]}
    onChange={v=>setTheme('headerStyle',v,false)}/>
   <CheckField label="Sticky header (stays on scroll)" checked={header.sticky!==false}
    onChange={v=>setHeader('sticky',v,false)}/>
   <CheckField label="Show cart" checked={header.showCart!==false}
    onChange={v=>setHeader('showCart',v,false)}/>
   <div className={styles.grid2}>
    <ColorField label="Background" clearable value={header.background||''}
     onChange={v=>setHeader('background',v)}/>
    <ColorField label="Text colour" clearable value={header.textColor||''}
     onChange={v=>setHeader('textColor',v)}/></div>
   <F label="Menu links" hint="Paths like /shop are resolved inside your store.">
    <div className={styles.navEdit}>
     {(header.nav||[]).map((l:any,i:number)=><div key={i} className={styles.navRow}>
      <input className={styles.input} aria-label={`Menu label ${i+1}`} maxLength={60}
       value={l.label} onChange={e=>setHeader('nav',(header.nav||[]).map((x:any,j:number)=>
        j===i?{...x,label:e.target.value}:x))}/>
      <input className={styles.input} aria-label={`Menu link ${i+1}`} placeholder="/shop"
       value={l.href} onChange={e=>setHeader('nav',(header.nav||[]).map((x:any,j:number)=>
        j===i?{...x,href:e.target.value}:x))}/>
      <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
       aria-label={`Remove menu link ${i+1}${l.label?`: ${l.label}`:''}${l.href?` (${l.href})`:''}`}
       onClick={()=>{const n=(header.nav||[]).length;
        setHeader('nav',(header.nav||[]).filter((_:any,j:number)=>j!==i),false);
        /* Remove unmounts under focus: land on the next Remove,
           or the first menu label when the list is now empty. */
        setTimeout(()=>{const t=document.querySelector<HTMLElement>(
          `button[aria-label^="Remove menu link ${Math.min(i+1,Math.max(n-1,1))}"]`)
          ||document.querySelector<HTMLElement>('input[aria-label="Menu label 1"]');
         t?.focus();},50);}}>
       <I d={ICON.trash} size={15}/></button></div>)}
     {(header.nav||[]).length<12&&<button type="button" className={styles.addBtn}
      onClick={()=>{const n=(header.nav||[]).length;
       setHeader('nav',[...(header.nav||[]),{label:'New link',href:'/shop'}],false);
       /* Land in the new link's label (at 12 this button unmounts). */
       setTimeout(()=>document.querySelector<HTMLElement>(
        `input[aria-label="Menu label ${n+1}"]`)?.focus(),50);}}>
      <I d={ICON.plus} size={15}/> Add menu link</button>}
    </div></F>
   <div className={styles.railNote} style={{marginTop:16}}>
    Dropdown menus, mobile menu and footer columns: <Link
     href={`/dashboard/${slug}/header-footer`} style={{fontWeight:800,color:'#365314'}}>
     open the full Header &amp; footer editor</Link>.</div>
  </>;

  if(panel.kind==='footer')return <>
   {head('Footer','About text, colours and footer blocks. Link columns live in the full Header & footer editor.')}
   <F label="About text" hint="Blank uses your store description.">
    <textarea className={styles.input} rows={3} maxLength={1000}
     placeholder={storeDescription||''} value={footer.about||''}
     onChange={e=>setFooter('about',e.target.value)}/></F>
   <F label="Copyright" hint="Blank shows © year + store name.">
    <input className={styles.input} maxLength={300} value={footer.copyright||''}
     onChange={e=>setFooter('copyright',e.target.value)}/></F>
   <div className={styles.grid2}>
    <ColorField label="Background" clearable value={footer.background||''}
     onChange={v=>setFooter('background',v)}/>
    <ColorField label="Text colour" clearable value={footer.textColor||''}
     onChange={v=>setFooter('textColor',v)}/></div>
   <CheckField label="Show contact details" checked={footer.showContact!==false}
    onChange={v=>setFooter('showContact',v,false)}/>
   <CheckField label="Show social links" checked={footer.showSocial!==false}
    onChange={v=>setFooter('showSocial',v,false)}/>
   <CheckField label="Show pages column" checked={footer.showPages!==false}
    onChange={v=>setFooter('showPages',v,false)}/>
   <CheckField label="Show newsletter signup" checked={!!footer.showNewsletter}
    onChange={v=>setFooter('showNewsletter',v,false)}/>
   {footer.showNewsletter&&<F label="Newsletter heading">
    <input className={styles.input} maxLength={120} value={footer.newsletterTitle||''}
     onChange={e=>setFooter('newsletterTitle',e.target.value)}/></F>}
   <CheckField label="Show “Powered by Storvia”" checked={footer.showPoweredBy!==false}
    onChange={v=>setFooter('showPoweredBy',v,false)}/>
   <div className={styles.railNote} style={{marginTop:16}}>
    Contact, social and pages show only when added in Settings. Footer link columns: <Link href={`/dashboard/${slug}/header-footer`}
     style={{fontWeight:800,color:'#365314'}}>open the full Header &amp; footer editor</Link>.</div>
  </>;

  if(panel.kind==='theme')return <>
   {head('Theme settings','Colours, fonts and shape for the whole store. Everything previews as you type.')}
   <F label="Theme name"><input className={styles.input} maxLength={80}
    placeholder={themeLabel} value={theme.themeName||''}
    onChange={e=>setTheme('themeName',e.target.value)}/></F>
   <div className={styles.railNote}>Switching themes: go back to Themes, Make the theme Live, then Customize it.</div>
   <ThemeColorsFonts theme={theme} set={(k,v)=>setTheme(k,v)}/>
   <RangeField label="Corner radius" value={Number(theme.radius??18)} min={0} max={40}
    unit="px" onChange={v=>setTheme('radius',v)}/>
   <SegField label="Product card style" value={theme.cardStyle||'soft'}
    options={[['soft','Soft'],['sharp','Sharp'],['round','Round'],['flat','Flat']]}
    onChange={v=>setTheme('cardStyle',v,false)}/>
   <div className={styles.grid2}>
    <F label="Currency"><CurrencySelect className={styles.input}
     value={theme.currency||'PKR'} onChange={v=>setTheme('currency',v)}/></F>
   </div>
   <F label="Store hero title" hint="Used by a Hero section whose own heading is left as “Hero”.">
    <input className={styles.input} maxLength={200} value={theme.heroTitle||''}
     onChange={e=>setTheme('heroTitle',e.target.value)}/></F>
   <F label="Store hero text"><textarea className={styles.input} rows={2} maxLength={1000}
    value={theme.heroText||''} onChange={e=>setTheme('heroText',e.target.value)}/></F>
   <ImageField slug={slug} label="Store hero image" value={theme.heroImage||''}
    onChange={v=>setTheme('heroImage',v)}/>
   {whenDate(liveTheme?.publishedAt)&&<div className={styles.railNote} style={{marginTop:16}}>
    Live theme last made Live {whenDate(liveTheme?.publishedAt)?.toLocaleString()}.
    Edits here autosave to a Draft — Make Live applies them.</div>}
   <div style={{marginTop:18}}><ShopifyImport slug={slug} onDone={()=>router.refresh()} onImported={(t,src)=>importThemeData(t,src)}/></div>
  </>;

  const s=selected;if(!s)return null;
  const def=sectionDef(s.type);const st=s.settings||{};
  /* Slideshow with slide blocks renders ONLY the slides: the single-banner
     image/eyebrow/height/overlay/buttons are dead in that mode, so hide
     them instead of letting sellers edit settings that change nothing. */
  const slidesMode=s.type==='slideshow'
   &&blocksOf(s).some(b=>b.enabled&&(b.image||b.title));
  const idx=sections.findIndex(x=>x.id===s.id);
  return <>
   {head(s.title||def?.label||s.type,def?.desc||'Section settings')}
   <CheckField label="Show this section on your store" checked={s.enabled}
    onChange={v=>patchSection(s.id,{enabled:v})}/>
   <F label={s.type==='custom'?'Section name':'Heading'}>
    <input className={styles.input} maxLength={200} value={s.title}
    onChange={e=>patchSection(s.id,{title:e.target.value},true)}/></F>
   {/* Block-row sections are edited in Blocks below — a second Content
       box here was a dead duplicate (preview/publish read the blocks).
       Gallery/slideshow keep Text as their subtitle. */}
   {s.type!=='custom'&&!LEGACY_ROW_TYPES.includes(s.type)&&
    <F label={(s.type==='gallery'||s.type==='slideshow')?'Subtitle':'Text'}
     hint={s.type==='slideshow'?'Shown on the single banner when there are no slide blocks.':undefined}>
    <textarea className={styles.input} rows={3} maxLength={5000}
     value={s.text||''} onChange={e=>patchSection(s.id,{text:e.target.value},true)}/></F>}
   {IMAGE_TYPES.includes(s.type)&&!slidesMode&&
    <ImageField slug={slug} label="Image"
     hint={s.type==='hero'?'Blank uses the store hero image from Theme settings.':undefined}
     value={s.image||''} onChange={v=>patchSection(s.id,{image:v},true)}/>}
   {(s.type==='hero'||s.type==='banner'||(s.type==='slideshow'&&!slidesMode))&&<>
    <F label="Eyebrow badge (small line above heading)">
     <input className={styles.input} maxLength={60} value={st.eyebrow||''}
      onChange={e=>patchSetting(s.id,'eyebrow',e.target.value)}/></F>
    <SegField label="Height" value={st.height||'medium'}
     options={[['small','Small'],['medium','Medium'],['large','Large'],['full','Full']]}
     onChange={v=>patchSetting(s.id,'height',v,false)}/>
    <RangeField label="Dark overlay" value={Number(st.overlay)||0} min={0} max={90}
     unit="%" onChange={v=>patchSetting(s.id,'overlay',String(v))}/>
    <div className={styles.grid2}>
     <F label="Second button label"><input className={styles.input} maxLength={60}
      value={st.secondaryText||''} onChange={e=>patchSetting(s.id,'secondaryText',e.target.value)}/></F>
     <F label="Second button link"><input className={styles.input} placeholder="/shop"
      value={st.secondaryLink||''} onChange={e=>patchSetting(s.id,'secondaryLink',e.target.value)}/></F>
    </div>
    <CheckField label="Hide main button" checked={st.hideButton==='1'||st.hideButton==='true'}
     onChange={v=>patchSetting(s.id,'hideButton',v?'1':'',false)}/>
   </>}
   {s.type==='featured-collection'&&<>
    <F label="Collection" hint={cleanCollections.length
      ?'Products from this collection show in the section.'
      :'You have no collections yet — create one from the dashboard, then bind it here.'}>
     <CustomSelect className={styles.input} value={s.collectionSlug||''}
      onChange={e=>patchSection(s.id,{collectionSlug:e.target.value})}>
      <option value="">No collection (show featured / newest)</option>
      {cleanCollections.map(c=><option key={c.id} value={c.slug}>{c.title} ({c.count??0} products)</option>)}
     </CustomSelect></F>
    <div className={styles.grid2}>
     <F label="Products to show"><input className={styles.input} type="number" min={2} max={24}
      value={st.productsToShow||st.limit||'8'}
      onChange={e=>patchSetting(s.id,'productsToShow',e.target.value)}/></F>
     <F label="Columns"><CustomSelect className={styles.input} value={st.columns||'4'}
      onChange={e=>patchSetting(s.id,'columns',e.target.value,false)}>
      {[2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</CustomSelect></F>
    </div>
    <SegField label="Layout" value={st.layout||'grid'}
     options={[['grid','Grid'],['carousel','Carousel']]}
     onChange={v=>patchSetting(s.id,'layout',v,false)}/>
    <F label="Sort by"><CustomSelect className={styles.input} value={st.sort||'newest'}
     onChange={e=>patchSetting(s.id,'sort',e.target.value,false)}>
     <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
     <option value="price-asc">Price: low to high</option>
     <option value="price-desc">Price: high to low</option>
     <option value="title">Title A–Z</option><option value="featured-first">Featured first</option>
    </CustomSelect></F>
    <CheckField label="Show “View all” button" checked={!annOff(st.showViewAll)}
     onChange={v=>patchSetting(s.id,'showViewAll',String(v),false)}/>
    {!annOff(st.showViewAll)&&<F label="“View all” label">
     <input className={styles.input} maxLength={60} placeholder="View all"
      value={st.viewAllText||''} onChange={e=>patchSetting(s.id,'viewAllText',e.target.value)}/></F>}
    <CheckField label="Hide sold-out products" checked={st.hideSoldOut==='true'||st.hideSoldOut==='1'}
     onChange={v=>patchSetting(s.id,'hideSoldOut',String(v),false)}/>
    <CheckField label="Show collection image" checked={st.showCollectionImage==='true'||st.showCollectionImage==='1'}
     onChange={v=>patchSetting(s.id,'showCollectionImage',String(v),false)}/>
   </>}
   {LIMIT_TYPES.includes(s.type)&&<F label={s.type==='collections'?'Collections to show':'Products to show'}>
    <input className={styles.input} type="number" min={1} max={24} value={st.limit||''}
     placeholder={s.type==='featured'?'4':s.type==='collections'?'24':'8'}
     onChange={e=>patchSetting(s.id,'limit',e.target.value)}/></F>}
   {s.type==='countdown'&&<>
    <F label="Sale ends at" hint="Blank keeps an always-on timer that resets at midnight.">
     <input className={styles.input} type="datetime-local" value={(st.endsAt||'').slice(0,16)}
      onChange={e=>patchSetting(s.id,'endsAt',e.target.value,false)}/></F>
    <F label="Message after the sale ends"><input className={styles.input} maxLength={160}
     placeholder="Offer ended" value={st.expiredText||''}
     onChange={e=>patchSetting(s.id,'expiredText',e.target.value)}/></F>
   </>}
   {s.type==='newsletter'&&<>
    <div className={styles.grid2}>
     <F label="Button label"><input className={styles.input} maxLength={60}
      placeholder="Subscribe" value={st.buttonText||''}
      onChange={e=>patchSetting(s.id,'buttonText',e.target.value)}/></F>
     <F label="Email placeholder"><input className={styles.input} maxLength={80}
      placeholder="Your email" value={st.placeholder||''}
      onChange={e=>patchSetting(s.id,'placeholder',e.target.value)}/></F>
    </div>
    <F label="Success message"><input className={styles.input} maxLength={160}
     value={st.successText||''} onChange={e=>patchSetting(s.id,'successText',e.target.value)}/></F>
    <F label="Small note"><input className={styles.input} maxLength={160}
     value={st.note||''} onChange={e=>patchSetting(s.id,'note',e.target.value)}/></F>
    <SegField label="Style" value={st.style||'card'}
     options={[['card','Card'],['minimal','Minimal'],['gradient','Gradient']]}
     onChange={v=>patchSetting(s.id,'style',v,false)}/>
   </>}
   {s.type==='testimonials'&&<>
    <SegField label="Reviews layout" value={st.layout||'grid'}
     options={[['grid','Grid'],['carousel','Carousel'],['list','List']]}
     onChange={v=>patchSetting(s.id,'layout',v,false)}/>
    <CheckField label="Show average rating badge" checked={st.showAverage!=='0'&&st.showAverage!=='false'}
     onChange={v=>patchSetting(s.id,'showAverage',v?'1':'0',false)}/>
   </>}
   {s.type==='custom'&&<>
    <div className={styles.aiBox}>
     <b>Design with any AI</b>
     <p>Copy prompt → paste its HTML below. HTML/CSS only — JavaScript is stripped.</p>
     <div className={styles.aiBtns}>
      <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
       onClick={()=>copyText(AI_SECTION_PROMPT,'AI prompt copied — paste it into any AI, describe your section, then paste its HTML here.')}>
       Copy AI prompt</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>htmlFileRef.current?.click()}>Upload .html file</button>
      <input ref={htmlFileRef} type="file" accept=".html,.htm,text/html" hidden
       aria-label="Upload an HTML file for this section"
       onChange={async e=>{const f=e.target.files?.[0];e.target.value='';
        if(!f)return;
        if(f.size>512*1024){setBar({msg:'That .html file is too large (max 512 KB).',err:true});return;}
        applyCustomCode(s,await f.text(),`file “${f.name}”`);}}/>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>saveToLibrary(s)}>Save to My custom sections</button>
     </div>
    </div>
    <F label="Paste HTML here" hint="JavaScript, iframes and on* handlers are stripped.">
     <textarea className={styles.input} rows={7} maxLength={20000} value={s.html||''}
      placeholder={'<div style="padding:40px;text-align:center">\n  <h2>Welcome to {{store.name}}</h2>\n</div>'}
      onPaste={e=>{const t=e.clipboardData.getData('text');
       if(/<style[\s>]|<!doctype|<html[\s>]|^```/i.test(t.trim())){
        e.preventDefault();applyCustomCode(s,t,'paste');}}}
      onChange={e=>patchSection(s.id,{html:e.target.value},true)}/></F>
    {/<script[\s>]|<iframe[\s>]|\son[a-z]+\s*=/i.test(s.html||'')&&
     <div className={styles.warnBox} role="alert">This code contains scripts /
      iframes / event handlers — they are stripped in the preview and on your
      store for safety. Ask your AI for HTML + inline styles only.</div>}
    <F label="Custom CSS (optional)" hint="Scoped to this section only.">
     <textarea className={styles.input} rows={4} maxLength={10000} value={s.css||''}
      onChange={e=>patchSection(s.id,{css:e.target.value},true)}/></F>
   </>}
   {s.type==='video'&&<F label="Video link (YouTube or Vimeo)"
     hint="Paste a watch/share link — it embeds safely, no scripts.">
    <input className={styles.input} placeholder="https://www.youtube.com/watch?v=…"
     value={st.videoUrl||''} onChange={e=>patchSetting(s.id,'videoUrl',e.target.value)}/></F>}
   {s.type==='featured-product'&&<F label="Product"
     hint={cleanProducts.length?'This product shows big in the section.':'You have no active products yet.'}>
    <CustomSelect className={styles.input} value={st.productId||''}
     onChange={e=>patchSetting(s.id,'productId',e.target.value,false)}>
     <option value="">First featured / newest product</option>
     {cleanProducts.map(pr=><option key={pr.id} value={pr.id}>{pr.title}</option>)}
    </CustomSelect></F>}
   {s.type==='image-with-text'&&<SegField label="Image side" value={st.imageSide||'left'}
    options={[['left','Left'],['right','Right']]}
    onChange={v=>patchSetting(s.id,'imageSide',v,false)}/>}
   {(BLOCK_TYPES as readonly string[]).includes(s.type)&&<div style={{marginTop:16}}>
    <div className={styles.groupLabel} style={{margin:'0 0 8px'}}>
     <span>Blocks</span><span>{blocksOf(s).length}/{MAX_BLOCKS}</span></div>
    {blocksOf(s).length===0&&<p className={styles.hint} style={{margin:'0 0 8px'}}>No blocks yet — add one below. Blocks are the rows/cards inside this section.</p>}
    {blocksOf(s).map((b,bi)=><div key={b.id} className={styles.libBox}
      style={{marginBottom:8,opacity:b.enabled?1:.5}}>
     <div style={{display:'flex',gap:4,alignItems:'center'}}>
      <b style={{flex:1,fontSize:13,minWidth:0,overflow:'hidden',
        textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
       {b.title||`Block ${bi+1}`}</b>
      <button type="button" className={styles.miniBtn} disabled={bi===0}
       aria-label={`Move block ${bi+1} up`} onClick={()=>{const a=[...blocksOf(s)];
        [a[bi-1],a[bi]]=[a[bi],a[bi-1]];setBlocks(s,a);
        /* Landing first disables this button under focus (section
           Move already guards this): land on Move down. */
        if(bi===1)setTimeout(()=>document.querySelector<HTMLElement>(
         'button[aria-label="Move block 1 down"]')?.focus(),50);}}>
       <I d={ICON.up} size={14}/></button>
      <button type="button" className={styles.miniBtn}
       disabled={bi===blocksOf(s).length-1} aria-label={`Move block ${bi+1} down`}
       onClick={()=>{const a=[...blocksOf(s)];const last=bi===a.length-2;
        [a[bi+1],a[bi]]=[a[bi],a[bi+1]];setBlocks(s,a);
        if(last)setTimeout(()=>document.querySelector<HTMLElement>(
         `button[aria-label="Move block ${a.length} up"]`)?.focus(),50);}}>
       <I d={ICON.down} size={14}/></button>
      <button type="button" className={styles.miniBtn}
       disabled={blocksOf(s).length>=MAX_BLOCKS}
       aria-label={`Duplicate block ${bi+1}`} title="Duplicate block"
       onClick={()=>{const a=[...blocksOf(s)];
        a.splice(bi+1,0,{...b,id:newId('blk')});setBlocks(s,a);}}>
       <I d={ICON.copy} size={14}/></button>
      <button type="button" className={styles.miniBtn}
       aria-label={`${b.enabled?'Hide':'Show'} block ${bi+1}`}
       onClick={()=>patchBlock(s,b.id,{enabled:!b.enabled},false)}>
       <I d={b.enabled?ICON.eye:ICON.eyeOff} size={15}/></button>
      <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
       aria-label={`Delete block ${bi+1}`}
       onClick={()=>{const n=blocksOf(s).length;
        setBlocks(s,blocksOf(s).filter(x=>x.id!==b.id));
        /* Delete unmounts under focus: land on the next block's
           Delete, or Add block when none are left. */
        setTimeout(()=>{const t=document.querySelector<HTMLElement>(
          `button[aria-label="Delete block ${Math.min(bi+1,Math.max(n-1,1))}"]`)
          ||[...document.querySelectorAll<HTMLButtonElement>('button')]
            .find(x=>x.innerText.trim()==='Add block');
         t?.focus();},50);}}>
       <I d={ICON.trash} size={14}/></button>
     </div>
     <input className={styles.input} style={{marginTop:8}} maxLength={200}
      aria-label={`Block ${bi+1} ${s.type==='gallery'?'caption':'heading'}`}
      placeholder={s.type==='gallery'?'Caption (optional)':s.type==='logo-list'?'Brand name':'Heading'}
      value={b.title} onChange={e=>patchBlock(s,b.id,{title:e.target.value})}/>
     {/* Gallery captions and logo names render from the heading only —
         a Text box there was a dead duplicate. */}
     {s.type!=='gallery'&&s.type!=='logo-list'&&
     <textarea className={styles.input} style={{marginTop:8}} rows={2} maxLength={2000}
      aria-label={`Block ${bi+1} text`} placeholder="Text"
      value={b.text} onChange={e=>patchBlock(s,b.id,{text:e.target.value})}/>}
     {(s.type==='gallery'||s.type==='slideshow'||s.type==='logo-list'||s.type==='multicolumn')&&
      <div style={{marginTop:8}}><ImageField slug={slug} label="Block image"
       ariaLabel={`Block ${bi+1} image`} value={b.image||''}
       onChange={v=>patchBlock(s,b.id,{image:v})}/></div>}
     {s.type==='slideshow'&&<input className={styles.input} style={{marginTop:8}}
       aria-label={`Block ${bi+1} link`} placeholder="Link /shop or https://…"
       value={b.link||''} onChange={e=>patchBlock(s,b.id,{link:e.target.value})}/>}
    </div>)}
    <button type="button" className={styles.addBtn}
     disabled={blocksOf(s).length>=MAX_BLOCKS}
     onClick={()=>{const n=blocksOf(s).length;
      setBlocks(s,[...blocksOf(s),
       {id:newId('blk'),title:'',text:'',image:'',link:'',enabled:true}]);
      /* Land in the new block's heading (at the cap this button
         disables itself under focus). */
      setTimeout(()=>document.querySelector<HTMLElement>(
       `input[aria-label^="Block ${n+1} "]`)?.focus(),50);}}>
     <I d={ICON.plus} size={15}/> Add block</button>
   </div>}
   {BUTTON_TYPES.includes(s.type)&&!slidesMode&&<div className={styles.grid2}>
    <F label="Button label"><input className={styles.input} maxLength={60}
     placeholder={s.type==='countdown'?'Shop the sale':'Shop now'} value={st.buttonText||''}
     onChange={e=>patchSetting(s.id,'buttonText',e.target.value)}/></F>
    <F label="Button link"><input className={styles.input} placeholder={`/s/${slug}/shop`}
     value={st.buttonLink||''} onChange={e=>patchSetting(s.id,'buttonLink',e.target.value)}/></F>
   </div>}
   {s.type!=='newsletter'&&s.type!=='countdown'&&
   <SegField label="Text alignment"
    value={(s.type==='richtext'||s.type==='text')
     ?(st.align==='right'?'right':'center'):(st.align||'left')}
    options={(s.type==='richtext'||s.type==='text')
     ?[['center','Center'],['right','Right']]
     :[['left','Left'],['center','Center'],['right','Right']]}
    onChange={v=>patchSetting(s.id,'align',v,false)}/>}
   {s.type!=='hero'&&s.type!=='banner'&&s.type!=='newsletter'&&
   <div className={styles.grid2}>
    <ColorField label="Background" clearable value={st.bg||''}
     onChange={v=>patchSetting(s.id,'bg',v)}/>
    <ColorField label="Text colour" clearable value={st.textColor||''}
     onChange={v=>patchSetting(s.id,'textColor',v)}/>
   </div>}
   {s.type!=='hero'&&s.type!=='banner'&&s.type!=='newsletter'&&s.type!=='countdown'&&
   <RangeField label="Vertical padding" value={Number(st.paddingY)||0} min={0} max={120}
    unit="px" onChange={v=>patchSetting(s.id,'paddingY',String(v))}/>}
   <div className={styles.inspActions}>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     aria-label={`Move ${s.title||s.type} section up`}
     disabled={idx<=0} onClick={()=>move(s.id,-1)}><I d={ICON.up} size={15}/> Move up</button>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     aria-label={`Move ${s.title||s.type} section down`}
     disabled={idx>=sections.length-1} onClick={()=>move(s.id,1)}>
     <I d={ICON.down} size={15}/> Move down</button>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     aria-label={`Duplicate ${s.title||s.type} section`}
     onClick={()=>duplicate(s.id)}><I d={ICON.copy} size={15}/> Duplicate</button>
    <button type="button" className={`${styles.btn} ${styles.dangerBtn}`}
     aria-label={`Delete ${s.title||s.type} section`}
     onClick={()=>removeSection(s.id)}><I d={ICON.trash} size={15}/> Delete</button>
   </div>
  </>;
 }

 /* ---------- shell ---------- */
 const pinnedRow=(kind:'announcement'|'header'|'footer',title:string,sub:string,icon:string)=>
  <div className={`${styles.row} ${panel?.kind===kind?styles.rowSel:''}`}>
   <button type="button" id={`rail-pinned-${kind}`} className={styles.rowMain}
    onClick={()=>{setPanel({kind});setRailOpen(false);}}>
    <span className={styles.rowIcon}><I d={icon} size={16}/></span>
    <span style={{minWidth:0}}><span className={styles.rowTitle}>{title}</span>
     <span className={styles.rowSub}>{sub}</span></span>
   </button></div>;

 /* Clean + Live: nothing to publish, so no password/Make Live bar
    floating over the preview (first-time seller asked why a password
    before any edit). They appear on first edit / with a draft. */
 const showPublish=dirty||detached||!!activeId;
 const darkHeader=theme.headerStyle==='dark';
 const headerBg=header.background||(darkHeader?theme.primary:undefined);
 const headerFg=header.textColor||(darkHeader?'#fff':theme.text);

 return <div className={styles.root}>
  {fontHref&&<link rel="stylesheet" href={fontHref}/>}
  <div className={styles.topbar}>
   <button type="button" className={styles.iconBtn} aria-label={onBack?'Back to Themes':'Back to dashboard'}
    title={onBack?'Back to Themes':'Back to dashboard'} onClick={goBack}><I d={ICON.back}/></button>
   <button type="button" className={styles.iconBtn} aria-label="Toggle sections panel"
    aria-expanded={railOpen} aria-controls="theme-rail"
    title="Sections" onClick={()=>setRailOpen(o=>!o)}><I d={ICON.list}/>
    <span className={styles.sectionsLabel}>Sections</span></button>
   <div className={styles.themeName}>
    <span style={{minWidth:0}}>{themeLabel}
     <small>{storeName} · {saveState==='saving'?'Autosaving draft…'
      :saveState==='error'?'Autosave failed — edits kept here, tap Save now'
      :dirty?'Unsaved — autosaves in a moment'
      :detached?'Draft deleted — editor content is not Live'
      :activeId?`Draft autosaved${savedAt?' · '+savedAt:''} — not Live`
      :'Live — shoppers see this'}</small></span>
    {dirty&&<span className={styles.dot} role="status" aria-label="Unsaved changes"/>}
    {/* Draft badge only: clean-Live already says it twice here
        ("Live — shoppers see this" + the "Live ✓" pill at right),
        so a third "Live" badge was pure repetition. */}
    {(activeId||detached)&&<span className={`${styles.badge} ${styles.badgeDraft}`}>Draft</span>}
   </div>
   <span className={styles.spacer}/>
   <button type="button" id="theme-drafts-btn" className={`${styles.btn} ${styles.btnGhost}`}
    onClick={()=>{setImportErr('');setThemesOpen(true);}}
    title="Drafts & themes: draft themes, import, export, Make Live">
    <I d={TYPE_ICON.collections} size={15}/> Drafts &amp; themes{drafts.length?` (${drafts.length})`:''}</button>
   <div className={styles.toggle} role="group" aria-label="Preview device">
    <button type="button" aria-pressed={device==='desktop'}
     className={device==='desktop'?styles.on:''} onClick={()=>setDevice('desktop')}>
     <I d={ICON.monitor} size={15}/><span>Desktop</span></button>
    <button type="button" aria-pressed={device==='mobile'}
     className={device==='mobile'?styles.on:''} onClick={()=>setDevice('mobile')}>
     <I d={ICON.phone} size={15}/><span>Mobile</span></button>
   </div>
   <button type="button" className={`${styles.iconBtn} ${styles.undoBtn}`} aria-label="Undo" title="Undo (Ctrl+Z)"
    disabled={!past.current.length} onClick={undo}><I d={ICON.undo} size={16}/></button>
   <button type="button" className={`${styles.iconBtn} ${styles.undoBtn}`} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"
    disabled={!future.current.length} onClick={redo}><I d={ICON.redo} size={16}/></button>
   {dirty&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    disabled={!!busy} onClick={discard} title="Throw away unsaved edits — back to the last saved draft. Live store unchanged.">Discard edits</button>}
   {saveState==='error'&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    disabled={!!busy||libBusy} onClick={saveAsNewDraft}
    title="Keep every edit and save them as a brand-new draft (use if this draft was deleted or changed elsewhere)">
    Save as new draft</button>}
   {/* Autosave is the normal path (1.6s after an edit); this button only
       forces it now, and says so — no second "Save draft" mystery step. */}
   {/* Clean state is a status pill, not a disabled button that looks
       tappable (and was a dead tab stop). Button only when Save acts. */}
   {!dirty&&!detached&&busy!=='save'&&saveState!=='saving'
    ?<span role="status" title={activeId?'Draft autosaved — not Live until Make Live':'Live — shoppers see this'}
      style={{minHeight:44,display:'inline-flex',alignItems:'center',padding:'0 14px',borderRadius:999,background:'#ecfccb',border:'1px solid #65a30d',color:'#3f6212',fontWeight:800,whiteSpace:'nowrap'}}>{activeId?'Saved ✓':'Live ✓'}</span>
    :<button type="button" className={`${styles.btn} ${styles.btnSave} ${styles.saveBtn} ${showPublish?'':styles.saveClean}`}
    disabled={!!busy} onClick={()=>persist(false)}
    title="Edits autosave to a Draft. Tap to save right now (Ctrl+S). Live store changes only on Make Live.">
    {busy==='save'||saveState==='saving'?'Saving…'
     :<><I d={ICON.check} size={15}/> Save now</>}</button>}
   {showPublish&&<><input type={showPw?'text':'password'} data-editor-pw autoComplete="current-password" value={pw}
    onChange={e=>setPw(e.target.value)} placeholder="Password" title="Password — needed only for Make Live / delete. Press Enter / Go to Make Live"
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();persist(true)}}}
    aria-label="Password to Make Live or delete a theme"
    className={styles.pwInput}
    style={{minHeight:44,boxSizing:'border-box',padding:'9px 12px',borderRadius:12,border:'1px solid rgba(101,163,13,.45)',font:'inherit',fontSize:16}}/>
   <button type="button" className={styles.pwShowBtn} aria-pressed={showPw}
    aria-label={showPw?'Hide password':'Show password'}
    title={showPw?'Hide password':'Show password — check for typos before Make Live'}
    onClick={()=>setShowPw(v=>!v)}>{showPw?'Hide':'Show'}</button>
   <button type="button" className={`${styles.btn} ${styles.btnPublish} ${styles.publishBtn}`}
    disabled={!!busy} onClick={()=>persist(true)}
    aria-label={`Make draft ${themeLabel} Live`}
    title="Make this Draft Live on your store">
    {busy==='publish'?'Making Live…':'Make Live'}</button></>}
  </div>

  <div className={styles.body}>
   {/* Backdrop only: as a labelled button it was a second
       "Close sections panel" tab stop duplicating the rail X. */}
   {railOpen&&<button type="button" className={styles.railScrim} aria-hidden="true" tabIndex={-1}
    onClick={()=>setRailOpen(false)}/>}
   <aside id="theme-rail" className={`${styles.rail} ${railOpen?styles.railOpen:''}`} aria-label="Theme sections"
    onDragOver={e=>{if(dragId)e.preventDefault();
     const r=e.currentTarget.getBoundingClientRect();
     if(e.clientY<r.top+48)e.currentTarget.scrollBy(0,-14);
     else if(e.clientY>r.bottom-48)e.currentTarget.scrollBy(0,14);}}
    onDrop={e=>{if(!dragId||(e.target as HTMLElement).closest('[data-rail-id]'))return;
     e.preventDefault();const last=sections[sections.length-1];
     if(last)dropOn(last.id,true);setDragId(null);setOver(null);}}>
    <div className={styles.railCloseRow}>
     <b>Sections</b>
     <button type="button" className={styles.iconBtn} aria-label="Close sections panel"
      onClick={()=>setRailOpen(false)}><I d={ICON.x} size={16}/></button>
    </div>
    <div className={styles.groupLabel}><span>Header</span></div>
    {pinnedRow('announcement','Announcement bar',
     /* First message only, as shoppers see it (annMsgs): raw
        split[0] showed the English platform default, a blank
        first message, and comma-joined arrays — the rail disagreed
        with the preview bar beside it. */
     annOff(theme.announcementOn)?'Hidden':(annMsgs[0]||'No message'),
     TYPE_ICON.newsletter)}
    {pinnedRow('header','Header',header.logoText||storeName,ICON.list)}

    <div className={styles.groupLabel}><span>Template · Home page</span>
     <span>{sections.filter(s=>s.enabled).length}/{sections.length} visible</span></div>
    {sections.map((s,i)=>{
     const def=sectionDef(s.type);const isSel=panel?.kind==='section'&&panel.id===s.id;
     return <div key={s.id} id={`rail-sec-${s.id}`} data-rail-id={s.id}
      className={`${styles.row} ${isSel?styles.rowSel:''} ${s.enabled?'':styles.rowHidden} ${
       dragId===s.id?styles.rowDragging:''} ${
       over?.id===s.id?(over.after?styles.rowOverAfter:styles.rowOverBefore):''}`}
      onDragOver={e=>{if(!dragId||dragId===s.id)return;e.preventDefault();
       const r=e.currentTarget.getBoundingClientRect();
       const after=e.clientY>r.top+r.height/2;
       setOver(o=>o&&o.id===s.id&&o.after===after?o:{id:s.id,after});}}
      onDragLeave={()=>setOver(o=>o?.id===s.id?null:o)}
      onDrop={e=>{e.preventDefault();
       const r=e.currentTarget.getBoundingClientRect();
       dropOn(s.id,e.clientY>r.top+r.height/2);
       setDragId(null);setOver(null);}}>
      <span className={styles.grip} draggable title="Drag to reorder" aria-hidden="true"
       onPointerDown={e=>gripPointerDown(e,s.id)}
       onDragStart={e=>{setDragId(s.id);e.dataTransfer.effectAllowed='move';
        try{e.dataTransfer.setData('text/plain',s.id);
         const row=document.getElementById(`rail-sec-${s.id}`);
         if(row)e.dataTransfer.setDragImage(row,24,20);}catch{}}}
       onDragEnd={()=>{setDragId(null);setOver(null);}}><Grip/></span>
      <button type="button" className={styles.rowMain} aria-current={isSel||undefined}
       aria-label={`Edit ${s.title||def?.label||s.type}, section ${i+1} of ${sections.length}${s.enabled?'':' (hidden)'}`}
       onClick={()=>{setPanel({kind:'section',id:s.id});setRailOpen(false);reveal(s.id);}}>
       <span className={styles.rowIcon}><I d={TYPE_ICON[s.type]||TYPE_ICON.text} size={16}/></span>
       <span style={{minWidth:0}}>
        <span className={styles.rowTitle}>{s.title||def?.label||s.type}</span>
        <span className={styles.rowSub}>{def?.label||s.type}{s.enabled?'':' · hidden'}</span>
       </span>
      </button>
      <span className={styles.rowActions}>
       <button type="button" className={styles.miniBtn} disabled={i===0}
        aria-label={`Move ${s.title||s.type} up, section ${i+1} of ${sections.length}`} title="Move up"
        onClick={()=>move(s.id,-1)}><I d={ICON.up} size={14}/></button>
       <button type="button" className={styles.miniBtn} disabled={i===sections.length-1}
        aria-label={`Move ${s.title||s.type} down, section ${i+1} of ${sections.length}`} title="Move down"
        onClick={()=>move(s.id,1)}><I d={ICON.down} size={14}/></button>
       <button type="button" className={styles.miniBtn}
        aria-label={`${s.enabled?'Hide':'Show'} ${s.title||s.type}, section ${i+1} of ${sections.length}`}
        title={s.enabled?'Hide section':'Show section'}
        onClick={()=>patchSection(s.id,{enabled:!s.enabled})}>
        <I d={s.enabled?ICON.eye:ICON.eyeOff} size={15}/></button>
       <button type="button" className={styles.miniBtn}
        aria-label={`Duplicate ${s.title||s.type}, section ${i+1} of ${sections.length}`} title="Duplicate"
        onClick={()=>duplicate(s.id)}><I d={ICON.copy} size={14}/></button>
       <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
        aria-label={`Delete ${s.title||s.type}, section ${i+1} of ${sections.length}`} title="Delete"
        onClick={()=>removeSection(s.id)}><I d={ICON.trash} size={14}/></button>
      </span>
     </div>;})}
    {sections.length===0&&<div className={styles.railNote}>
     No sections yet — your home page is empty. Add your first section below.</div>}
    <button type="button" id="theme-add-section" className={styles.addBtn}
     disabled={sections.length>=MAX_SECTIONS} onClick={()=>setPicker(true)}>
     <I d={ICON.plus} size={16}/> Add section
     {sections.length>=MAX_SECTIONS?` (max ${MAX_SECTIONS})`:''}</button>

    <div className={styles.groupLabel}><span>Footer</span></div>
    {pinnedRow('footer','Footer',footer.about||storeDescription||storeName,ICON.list)}

    <div className={styles.railFoot}>
     <button type="button" id="theme-settings-btn" className={`${styles.btn} ${
       panel?.kind==='theme'?styles.btnPublish:styles.btnGhost}`}
      style={{width:'100%'}} onClick={()=>{setPanel({kind:'theme'});setRailOpen(false);}}>
      <I d={ICON.gear} size={16}/> Theme settings</button>
     {/* Plain hint, not a bordered box that reads as a tappable card. */}
     <div className={styles.railNote} style={{background:'none',border:'none',padding:'2px 4px'}}>Drag grip or use ↑ ↓ to reorder.</div>
    </div>
   </aside>

   <main className={styles.canvas} aria-label="Live preview">
    <div className={styles.previewBar}>
     {/* A real link, not a dead pill: it looked tappable and did
        nothing. It opens the Live store (not this draft), new tab,
        so unsaved editor work is never lost by tapping it. */}
     <a className={styles.url} href={`/s/${slug}`} target="_blank" rel="noreferrer"
      aria-label="View Live store (opens in a new tab)"
      title="View Live store (new tab)">Live store ↗</a>
     <span role="status">{saveState==='error'?'Autosave failed — tap Save now, edits are kept here'
      :detached?'Draft deleted — this is not Live'
      :dirty?'Unsaved — autosaves in a moment'
      :activeId?'Draft autosaved — not Live until Make Live'
      :device==='mobile'?'Mobile preview · tap a section to edit':'Desktop preview · click a section to edit'}</span>
    </div>
    <div className={`${styles.device} ${device==='mobile'?styles.deviceMobile:styles.deviceDesktop}`}>
     <div className={styles.frame}>
      <div className={styles.store} style={{background:theme.background,color:theme.text,
       fontFamily:theme.font,fontSize:theme.bodySize??16,
       ['--sv-radius' as any]:`${Number(theme.radius??18)}px`,
       ['--sv-accent' as any]:theme.accent}}
       onClickCapture={e=>{const a=(e.target as HTMLElement).closest('a');
        if(a)e.preventDefault();}}>
       <style>{`.sv-te-store h1,.sv-te-store h2,.sv-te-store h3{font-family:${theme.headingFont||theme.font};font-weight:${theme.headingWeight??800}}`}</style>
       <div className={`sv-te-store sv-storefront theme-${theme.preset||'minimal'}`}>
        {!annOff(theme.announcementOn)&&annMsgs.length>0&&
         <div className={`announce ${styles.announcePreview} ${styles.secWrap} ${
           panel?.kind==='announcement'?styles.secSel:''}`}
          style={{background:theme.announcementBg||theme.primary,
           color:theme.announcementFg||'#fff'}}
          onClick={()=>setPanel({kind:'announcement'})}>
          <span className={styles.secChip}>Announcement bar</span>
          <span key={annI%annMsgs.length}>{annMsgs[annI%annMsgs.length]}</span>
          {annMsgs.length>1&&<span aria-hidden="true" style={{display:'inline-flex',gap:5,marginInlineStart:10,verticalAlign:'middle'}}>
           {annMsgs.map((_:string,d:number)=><span key={d} style={{width:6,height:6,borderRadius:99,
            background:'currentColor',opacity:d===annI%annMsgs.length?1:.35}}/>)}</span>}</div>}
        <div className={`header ${styles.headerPreview} ${styles.secWrap} ${
          panel?.kind==='header'?styles.secSel:''}`}
         style={{position:'relative',background:headerBg,color:headerFg,
          flexDirection:theme.headerStyle==='centered'?'column':undefined,
          textAlign:theme.headerStyle==='centered'?'center':undefined}}
         onClick={()=>setPanel({kind:'header'})}>
         <span className={styles.secChip}>Header</span>
         {header.logoImage
          ?<img src={header.logoImage} alt={header.logoText||storeName}
            style={{width:Math.min(Number(header.logoWidth)||140,220),maxHeight:52,objectFit:'contain'}}/>
          :<b className="logo" style={{fontSize:21}}>{header.logoText||storeName}</b>}
         <nav className="nav">{(()=>{const nav=(header.nav||[]).length?header.nav
           :[{label:'Home'},{label:'Shop'},{label:'Blog'},{label:'Track'}];
          return <>{nav.slice(0,6).map((l:any,i:number)=>
           <a key={i} href="#" onClick={e=>e.preventDefault()}>{l.label}</a>)}
           {nav.length>6&&<span title={nav.slice(6).map((l:any)=>l.label).join(' · ')}
            style={{fontWeight:800,opacity:.75,whiteSpace:'nowrap'}}>+{nav.length-6} more</span>}</>})()}</nav>
         <span style={{flex:1}}/>
         <span style={{fontWeight:600,fontSize:14}}>Account</span>
         {header.showCart!==false&&<span style={{display:'inline-flex',alignItems:'center',gap:6,fontWeight:700}}>
          <I d={ICON.cart} size={18}/> Cart</span>}
        </div>
        <div className={styles.storeMain}>
         {sections.map(s=>
          <div key={s.id} id={`preview-sec-${s.id}`}
           className={`${styles.secWrap} ${panel?.kind==='section'&&panel.id===s.id?styles.secSel:''}`}
           style={s.enabled?undefined:{opacity:.45}}
           onClick={()=>setPanel({kind:'section',id:s.id})}>
           <span className={styles.secChip}>{sectionDef(s.type)?.label||s.type}{s.enabled?'':' · hidden'}</span>
           <SectionRenderer section={s} storeSlug={slug} storeName={storeName}
            theme={theme} currency={currency} products={cleanProducts}
            collections={cleanCollections} preview/>
           {s.type==='video'&&<span aria-hidden="true"
            style={{position:'absolute',inset:0,zIndex:5}}/>}
          </div>)}
         {sections.length===0&&
          placeholder('Your home page is empty','Add a section from the left panel.')}
        </div>
        <div className={`footer ${styles.footerPreview} ${styles.secWrap} ${
          panel?.kind==='footer'?styles.secSel:''}`}
         style={{marginTop:10,background:footer.background||theme.primary,
          color:footer.textColor||'rgba(255,255,255,.85)'}}
         onClick={()=>setPanel({kind:'footer'})}>
         <span className={styles.secChip}>Footer</span>
         <div style={{display:'flex',gap:36,flexWrap:'wrap',alignItems:'flex-start'}}>
          <div style={{maxWidth:340}}>
           <b style={{color:footer.textColor||'#fff',fontSize:19}}>{storeName}</b>
           <p style={{lineHeight:1.65}}>{footer.about||storeDescription||''}</p>
           {footer.showNewsletter&&<><b style={{color:footer.textColor||'#fff'}}>
            {footer.newsletterTitle||'Get offers first'}</b>
            <div className="row" style={{marginTop:8}}>
             <input className="input" placeholder="Your email" readOnly
              aria-label="Footer newsletter email (preview)" style={{maxWidth:220}}/>
             <span className="btn" style={{background:theme.accent}}>Subscribe</span></div></>}
          </div>
          {((footer.columns||[]).length?footer.columns
            :[{title:'Help',links:[{label:'Blog'},{label:'Track order'}]}]).map((col:any,i:number)=><div key={i}>
           <b style={{color:footer.textColor||'#fff'}}>{col.title}</b>
           <div style={{display:'grid',gap:8,marginTop:10}}>
            {(col.links||[]).map((l:any,j:number)=><span key={j}>{l.label}</span>)}</div>
          </div>)}
         </div>
         <p style={{marginTop:18,display:'flex',gap:16,flexWrap:'wrap',fontSize:13.5}}>
          <span>Policies</span><span>Track order</span><span>Unsubscribe</span><span>Accessibility</span></p>
         <p style={{marginTop:14,fontSize:13.5}}>
          {footer.copyright||`© ${new Date().getFullYear()} ${storeName}`}
          {footer.showPoweredBy!==false?' · Powered by Storvia':''}</p>
        </div>
       </div>
      </div>
     </div>
    </div>
   </main>

   {panel&&<aside className={styles.inspector} aria-label="Settings">{inspector()}</aside>}
  </div>

  {picker&&<div className={styles.pickerOverlay} role="dialog" aria-modal="true"
    aria-label="Add a section" onClick={closePicker}>
   <div className={styles.picker} onClick={e=>e.stopPropagation()}>
    <div className={styles.inspHead}>
     <div style={{flex:1}}><h2>Add section</h2>
      <p>Added {panel?.kind==='section'?'below the selected section':'at the end'}.</p></div>
     <button type="button" className={styles.iconBtn} aria-label="Close section picker"
      onClick={closePicker}><I d={ICON.x} size={16}/></button>
    </div>
    <div style={{position:'relative'}}>
     {/* autoFocus: the dialog opened with focus still on Add section
         behind the overlay, so typing went nowhere / Tab walked the
         hidden editor. Land in search, ready to type. */}
     <input ref={pickerSearchRef} autoFocus className={styles.input} type="search" value={pickerQ}
      onChange={e=>setPickerQ(e.target.value)} aria-label="Search section types"
      placeholder="Search sections — hero, faq, logos, sale…"
      style={{paddingLeft:38,paddingRight:pickerQ?52:undefined}}/>
     <span style={{position:'absolute',left:12,top:11,color:'#7d8f66'}}>
      <I d={ICON.search} size={16}/></span>
     {/* Clear in place: the only clear was inside the no-match line,
         so a wrong search with results meant backspacing by hand. */}
     {pickerQ&&<button type="button" aria-label="Clear section search"
      onClick={()=>{setPickerQ('');setTimeout(()=>pickerSearchRef.current?.focus(),50);}}
      style={{position:'absolute',right:2,top:0,minWidth:44,minHeight:44,
       background:'none',border:'none',cursor:'pointer',fontSize:16}}>✕</button>}
    </div>
    {showCustomCard&&<>
     <button type="button" className={styles.aiPickerCard}
      onClick={()=>addSection('custom')}>
      <span className={styles.rowIcon}><I d={TYPE_ICON.custom} size={18}/></span>
      <span><b>Custom section (AI / code)</b>
       <small>Paste AI HTML or upload .html. JavaScript is stripped.</small></span>
     </button>
     {customLib.length>0&&<div className={styles.libBox}>
      <div className={styles.groupLabel} style={{margin:'4px 2px 8px'}}>
       <span>My custom sections</span><span>saved to your account</span></div>
      {customLib.filter(item=>!pickerQ.trim()||String(item.name||'').toLowerCase().replace(/\s+/g,' ').includes(pickerQ.trim().toLowerCase().replace(/\s+/g,' '))).slice(0,24).map(item=><div key={item.id} className={styles.libRow}>
       <button type="button" className={styles.rowMain}
        aria-label={`Add saved section ${nameOf(item.name,'Untitled section')}, saved ${fmtWhenAria(item.createdAt)}`}
        onClick={()=>insertSavedCustom(item)}>
        <span className={styles.rowIcon}><I d={TYPE_ICON.custom} size={15}/></span>
        <span style={{minWidth:0}}><span className={styles.rowTitle}>{nameOf(item.name,'Untitled section')}</span>
         <span className={styles.rowSub}>Tap to add it to your home page</span></span>
       </button>
       <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
        aria-label={`Delete saved section ${nameOf(item.name,'Untitled section')}, saved ${fmtWhenAria(item.createdAt)}`} title="Delete from library"
        onClick={()=>deleteSavedCustom(item)}>
        <I d={ICON.trash} size={14}/></button>
      </div>)}
     </div>}
    </>}
    {/* The announcement bar is not a section — searching it here
        dead-ended at "No section matches" with no pointer to the
        Announcement row in the left rail where it is edited. */}
    {pickerPointer&&<p role="status" style={{color:'#365314',fontWeight:700,margin:'4px 2px 10px'}}>
      {pickerPointer}</p>}
    {/* Not when the Custom card above matched: "custom" showed that
        card AND "No section matches custom" underneath it. */}
    {pickerDefs.length===0&&!showCustomCard&&!pickerPointer
     &&<p style={{color:'#5b6b4a'}}>
     No section matches “{pickerQ}”. <button type="button"
      className={`${styles.btn} ${styles.btnGhost}`} style={{minHeight:44}}
      onClick={()=>{setPickerQ('');setTimeout(()=>pickerSearchRef.current?.focus(),50);}}>Clear search</button></p>}
    <div className={styles.pickerGrid}>
     {pickerDefs.map((d:any)=><button key={d.type} type="button"
       className={styles.pickerCard} onClick={()=>addSection(d.type)}>
      <span className={styles.rowIcon}><I d={TYPE_ICON[d.type]||TYPE_ICON.text} size={17}/></span>
      <span><b>{d.label}</b><small>{d.desc}</small></span>
     </button>)}
    </div>
   </div>
  </div>}
  {themesOpen&&<div className={styles.pickerOverlay} role="dialog" aria-modal="true"
    aria-label="Theme library" onClick={closeLibrary}>
   <div className={`${styles.picker} ${styles.themesModal}`}
    onClick={e=>e.stopPropagation()}>
    <div className={styles.inspHead}>
     <div style={{flex:1}}><h2>Drafts &amp; themes</h2>
      <p>Drafts are not Live. Editing a draft never changes shoppers' store — only Make Live does.</p></div>
     <button type="button" id="theme-library-close" className={styles.iconBtn} aria-label="Close theme library"
      onClick={closeLibrary}><I d={ICON.x} size={16}/></button>
    </div>
    {importErr&&<div className={styles.warnBox} role="alert">{importErr}</div>}

    <div className={styles.groupLabel}><span>Current theme</span></div>
    <div className={styles.themeRow}>
     <span className={styles.rowIcon}><I d={TYPE_ICON.hero} size={16}/></span>
     <span style={{flex:1,minWidth:0}}>
      <span className={styles.rowTitle}>{liveTheme?.name||themeLabel}
       {' '}<span className={styles.badge}>Live — shoppers see this</span>
       {activeId&&<span className={styles.badgeDraft+' '+styles.badge}> editing a draft</span>}</span>
      <span className={styles.rowSub}>{sections.length} sections in the editor now
       {whenDate(liveTheme?.publishedAt)?` · made Live ${whenDate(liveTheme?.publishedAt)?.toLocaleDateString()}`:''}</span>
     </span>
     {/* These two act on the EDITOR document, not the Live theme named
         above — while editing a draft the labels must say so, or the
         seller duplicates/exports their draft believing it is Live. */}
     <span className={styles.themeBtns}>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`} disabled={libBusy}
       onClick={async()=>{if(!beginLib())return;try{
         const row=await createServerDraft(`${themeLabel} copy`,docPayload(docRef.current));
         setBar({msg:`Draft “${row.name}” created from the editor.`});
        }catch(e:any){setBar({msg:e?.message||'Duplicate failed.',err:true});}
         finally{endLib();}}}>{(activeId||detached||dirty)?'Duplicate editor as draft':'Duplicate as draft'}</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>downloadJson(`${slug}-theme.json`,
        exportThemeJson(themeLabel,theme,sections,header,footer))}>{(activeId||detached||dirty)?'Export editor JSON':'Export JSON'}</button>
     </span>
    </div>

    <div className={styles.groupLabel}><span>Draft themes</span>
     <span>{drafts.length}/20 · saved to your account</span></div>
    {/* Password with the actions that need it (draft Make Live/Delete),
        not as the first field greeting the seller in this modal. */}
    <span style={{display:'flex',gap:8,margin:'4px 0 0'}}>
    <input type={showPw?'text':'password'} data-editor-pw autoComplete="current-password" value={pw}
     onChange={e=>setPw(e.target.value)} placeholder="Password for Make Live / Delete"
     aria-label="Password to Make Live or delete a theme, in Drafts and themes"
     style={{flex:1,minWidth:0,boxSizing:'border-box',minHeight:44,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(101,163,13,.45)',font:'inherit',fontSize:16}}/>
    <button type="button" aria-pressed={showPw} onClick={()=>setShowPw(v=>!v)}
     aria-label={showPw?'Hide password in Drafts and themes':'Show password in Drafts and themes'}
     title={showPw?'Hide password':'Show password — check for typos'}
     style={{minHeight:44,minWidth:64,flex:'none',borderRadius:12,border:'1px solid rgba(101,163,13,.45)',background:'#fff',fontWeight:700,cursor:'pointer'}}>{showPw?'Hide':'Show'}</button>
    </span>
    <a href="/forgot-password" target="_blank" rel="noreferrer"
     style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Forgot password?</a>
    {drafts.length===0&&<div className={styles.railNote}>No drafts yet — duplicate
     the current theme, create a blank one, or add a theme below.</div>}
    {drafts.map((d:any,di:number)=><div key={String(d.id)+'-'+di} className={styles.themeRow}>
     <span className={styles.rowIcon}><I d={TYPE_ICON.collections} size={16}/></span>
     {/* flexBasis floor: six action buttons squeezed the rename
         input to 34px wide on desktop — name unreadable, target
         under 44px. Buttons wrap below instead. */}
     <span style={{flex:'1 1 200px',minWidth:0}}>
      <input key={`${d.id}:${d.name}`} className={styles.renameInput} defaultValue={d.name} maxLength={80}
       aria-label={`Rename draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title="Rename draft"
       onBlur={async e=>{const name=e.target.value.trim();const input=e.target;
        /* Failed rename kept the typed name on screen, reading as
           saved. Put the real name back. */
        if(name&&name!==d.name){if(!await renameServerDraft(d,name))input.value=d.name;}
        else input.value=d.name;}}
       onKeyDown={e=>{const input=e.target as HTMLInputElement;
        if(e.key==='Enter')input.blur();
        /* Escape must cancel: it did nothing, so the typed (wrong)
           name then saved on blur — no way to back out. */
        if(e.key==='Escape'){input.value=d.name;input.blur();}}}/>
      <span className={styles.rowSub}>{d.payload?.sections?.length??0} sections · draft
       {activeId===d.id?' · editing now':''} · updated{' '}
       {fmtWhen(d.updatedAt)}{copyTag(drafts,d,(x:any)=>x.updatedAt)}</span>
     </span>
     <span className={styles.themeBtns}>
      {/* Named per draft, with time: date alone left two same-name
          drafts saved the same day identical (themes-home already
          dates+times its rows; this library did not).
          With several drafts every row read
          Edit/Make Live/Copy/Duplicate/Export/Delete identically —
          a screen reader (or audit) could not tell which draft a
          Make Live or Delete would act on. */}
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       aria-label={`Edit draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Edit draft “${nameOf(d.name,'Untitled draft')}”`}
       onClick={()=>previewDraft(d)}>Edit draft</button>
      <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
       aria-label={`Make draft ${nameOf(d.name,'Untitled draft')} Live, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Make draft “${nameOf(d.name,'Untitled draft')}” Live on your store`}
       disabled={!!busy} onClick={()=>publishDraft(d)}>Make Live</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       aria-label={`Copy preview link for draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Copy a preview link for draft “${nameOf(d.name,'Untitled draft')}”`}
       onClick={()=>copyPreviewLink(d)}>Copy preview link</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`} disabled={libBusy}
       aria-label={`Duplicate draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Duplicate draft “${nameOf(d.name,'Untitled draft')}”`}
       onClick={()=>duplicateServerTheme(d)}>Duplicate</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       aria-label={`Export draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Export draft “${nameOf(d.name,'Untitled draft')}” as JSON`}
       onClick={()=>downloadJson(`${nameOf(d.name,'theme').toLowerCase().replace(/[^a-z0-9]+/g,'-')||'theme'}.json`,
        exportThemeJson(nameOf(d.name,'Untitled draft'),d.payload?.theme||{},d.payload?.sections||[],d.payload?.header,d.payload?.footer))}>Export</button>
      <button type="button" className={`${styles.btn} ${styles.dangerBtn}`}
       aria-label={`Delete draft ${nameOf(d.name,'Untitled draft')}, updated ${fmtWhenAria(d.updatedAt)}${copyTag(drafts,d,(x:any)=>x.updatedAt)}`} title={`Delete draft “${nameOf(d.name,'Untitled draft')}”`}
       onClick={()=>deleteServerDraft(d)}>Delete</button>
     </span>
    </div>)}

    {snapshots.length>0&&<>
     <div className={styles.groupLabel}><span>Backups</span>
      <span>auto-saved before each Make Live · newest {snapshots.length}</span></div>
     {snapshots.map((snap:any,si:number)=><div key={String(snap.id)+'-'+si} className={styles.themeRow}>
      <span className={styles.rowIcon}><I d={ICON.undo} size={16}/></span>
      <span style={{flex:1,minWidth:0}}>
       <span className={styles.rowTitle}>{nameOf(snap.name,'Previous Live theme')}</span>
       <span className={styles.rowSub}>Backup · {fmtWhen(snap.createdAt)}{copyTag(snapshots,snap,(x:any)=>x.createdAt)}</span>
      </span>
      <span className={styles.themeBtns}>
       <button type="button" className={`${styles.btn} ${styles.btnGhost}`} disabled={libBusy}
        aria-label={`Restore backup ${nameOf(snap.name,'Previous Live theme')} from ${fmtWhenAria(snap.createdAt)}${copyTag(snapshots,snap,(x:any)=>x.createdAt)} as draft`}
        title={`Restore backup “${nameOf(snap.name,'Previous Live theme')}” as a draft`}
        onClick={()=>restoreSnapshot(snap)}>Restore as draft</button>
      </span>
     </div>)}
    </>}
    <div className={styles.groupLabel}><span>Add a theme</span></div>
    <div className={styles.aiBtns} style={{marginBottom:12}}>
     <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
      onClick={()=>copyText(AI_THEME_PROMPT,'Theme AI prompt copied — give it to any AI, then paste its JSON below.')}>
      Copy AI prompt for a full theme</button>
     <button type="button" className={`${styles.btn} ${styles.btnGhost}`} disabled={libBusy}
      onClick={async()=>{if(!beginLib())return;try{
        const row=await createServerDraft('Blank theme',
         {theme:{...defaultTheme,themeName:'Blank theme',preset:'custom'},
          sections:[newSection('hero'),newSection('products'),newSection('newsletter')],
          header,footer});
        setBar({msg:`Blank draft “${row.name}” created — Edit draft to start (not Live until Make Live).`});
       }catch(e:any){setBar({msg:e?.message||'Could not create draft.',err:true});}
        finally{endLib();}}}>
      Create blank theme</button>
     <button type="button" className={`${styles.btn} ${styles.btnGhost}`} disabled={zipBusy}
      onClick={()=>zipFileRef.current?.click()}>{zipBusy?'Uploading zip…':'Upload theme .zip'}</button>
     <input ref={zipFileRef} type="file" accept=".zip,application/zip" hidden disabled={zipBusy}
      aria-label="Upload a theme zip (Storvia theme.json or Shopify theme)"
      onChange={e=>{const f=e.target.files?.[0];e.target.value='';
       if(f)uploadThemeZip(f);}}/>
     <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
      onClick={()=>jsonFileRef.current?.click()}>Upload theme .json</button>
     <input ref={jsonFileRef} type="file" accept=".json,application/json" hidden
      aria-label="Upload a Storvia theme JSON file"
      onChange={async e=>{const f=e.target.files?.[0];e.target.value='';
       if(f){if(f.size>1024*1024){setImportErr('Theme JSON is too large (max 1 MB).');return;}
        importThemeData(await f.text(),`file “${f.name}”`);}}}/>
    </div>
    <p className={styles.hintText}>Zip imports become server drafts (max 25 MB). Liquid cannot run here — sections are converted and anything unmapped is reported.</p>
    <F label="Or paste theme JSON (from any AI)"
     hint="Saved as a Draft to your account. Make Live applies it.">
     <textarea className={styles.input} rows={6} value={importText}
      placeholder={'{\n  "name": "My Theme",\n  "theme": { "primary": "#111827", "accent": "#65a30d", … },\n  "sections": [ { "type": "hero", "title": "Welcome", … } ]\n}'}
      onChange={e=>{setImportText(e.target.value);if(importErr)setImportErr('');}}/></F>
    <div className={styles.aiBtns} style={{marginTop:10}}>
     <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
      disabled={!importText.trim()}
      onClick={()=>importThemeData(importText,'pasted JSON')}>
      Import JSON as draft &amp; edit</button>
    </div>
   </div>
  </div>}
  {bar&&<div className={`${styles.toastBar} ${bar.err?styles.toastErr:''}`}
   role={bar.err?'alert':'status'}>{bar.msg}</div>}
 </div>;
}
