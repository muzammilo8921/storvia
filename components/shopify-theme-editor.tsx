'use client';
import CustomSelect from './custom-select';
/**
 * Shopify-like theme editor (fullscreen takeover of the dashboard theme page).
 * Left rail: Header group, Template sections (drag / up-down / eye / duplicate /
 * delete), Add-section picker, Footer group, Theme settings. Center: live
 * preview reusing the real storefront section components where possible.
 * Right: settings inspector for the selected section / header / footer /
 * announcement / theme. Undo/redo history, unsaved dot, Save + Publish.
 *
 * Persistence is the existing API — no new schema:
 *  - POST /api/dashboard/[slug]/theme {theme, sections}  (owner/admin only)
 *  - POST /api/dashboard/[slug]/header-footer {header, footer}
 * Publish additionally stamps theme.published / theme.publishedAt. There is
 * no draft version in the DB, so Save and Publish both write the live store
 * (same behaviour as the previous editor); Publish is the explicit go-live.
 */
import {memo,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import styles from './shopify-theme-editor.module.css';
import '../app/s/[storeSlug]/full-themes.css';
import {FullThemeHome} from './full-theme-home';
import {SECTION_CATALOG,sectionDef,newSection,duplicateSection,normalizeSections,
 MAX_SECTIONS,setting,sectionLimit,sectionAlign,sectionPadding,sectionBg,
 safeSectionLink,type Section} from '@/lib/sections';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {sanitizeColorsFonts,googleFontsHref} from '@/lib/theme-editor';
import {sanitizeHtml,scopeCss,customSectionClass} from '@/lib/sanitize';
import {applyStoreVars,extractSectionCode,AI_SECTION_PROMPT,AI_THEME_PROMPT,
 exportThemeJson,validateThemeJson,type ThemeDraft,type SavedCustomSection}
 from '@/lib/custom-theme';
import {defaultTheme} from '@/lib/utils';
import {HeroSection} from '@/components/hero-section';
import {FeaturedCollectionSection} from '@/components/featured-collection';
import {CategoriesSection} from '@/components/categories-section';
import {TestimonialsSection} from '@/components/testimonials-section';
import {CountdownTimer} from '@/components/countdown-timer';
import {ProductCard} from '@/components/product-card';
import {ThemeColorsFonts} from '@/components/theme-colors-fonts';
import {ShopifyImport} from '@/components/theme-editor';
import {useConfirm} from '@/components/modal-drawer';

type Doc={theme:any;sections:Section[];header:any;footer:any};
type Panel={kind:'section';id:string}|{kind:'theme'|'header'|'footer'|'announcement'}|null;
export type EditorProduct={id:string;title:string;price:number;compareAt?:number|null;
 image?:string;stock:number;featured?:boolean;collectionSlug?:string;createdAt?:string};
export type EditorCollection={id:string;title:string;slug:string;description?:string;
 image?:string;count?:number};

const PICKER_ORDER=['hero','featured-collection','banner','richtext','multicolumn',
 'newsletter','faq','testimonials','custom','countdown','logo-list',
 'featured','products','collections','slideshow','text'];
const BUTTON_TYPES=['hero','banner','slideshow','countdown','richtext','text',
 'multicolumn','faq','testimonials','logo-list'];
const IMAGE_TYPES=['hero','banner','slideshow','richtext','text','multicolumn'];
const LIMIT_TYPES=['featured','products','collections'];
const LINES_HINT:Record<string,string>={
 multicolumn:'One column per line: Heading — description',
 faq:'One question per line: Question — answer',
 testimonials:'One review per line: Name, City — review text (only real customer reviews)',
 'logo-list':'One logo per line: Name, or Name | https://image-url',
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
};
const Grip=()=><svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden="true">
 {[3,10,17].map(y=><g key={y}><circle cx="4" cy={y} r="1.7"/><circle cx="10" cy={y} r="1.7"/></g>)}</svg>;

/* Inspector field primitives (outside the editor so inputs never remount). */
function F({label,hint,children}:{label:string;hint?:string;children:React.ReactNode}){
 return <div className={styles.field}><label>{label}</label>{children}
  {hint&&<div className={styles.hint}>{hint}</div>}</div>;
}
function ColorField({label,value,onChange,clearable}:{label:string;value:string;
 onChange:(v:string)=>void;clearable?:boolean}){
 const valid=/^#[0-9a-fA-F]{6}$/.test(value||'');
 return <F label={label}><div className={styles.colorRow}>
  <input type="color" aria-label={label} value={valid?value:'#ffffff'} onChange={e=>onChange(e.target.value)}/>
  <input className={styles.input} placeholder={clearable?'Theme default':'#111827'} value={value||''}
   onChange={e=>onChange(e.target.value)}/>
  {clearable&&value&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
   style={{height:38,padding:'0 12px'}} onClick={()=>onChange('')}>Clear</button>}
 </div></F>;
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
 return <F label={label}><div className={styles.rangeRow}>
  <input type="range" min={min} max={max} value={value} aria-label={label}
   onChange={e=>onChange(Number(e.target.value))}/>
  <output>{value}{unit||''}</output></div></F>;
}

const CustomPreview=memo(function CustomPreview({s,storeName,currency,wrap,placeholder}:{
 s:Section;storeName:string;currency:string;wrap:any;placeholder:React.ReactNode}){
 const cls=customSectionClass(s.id);
 const css=useMemo(()=>s.css?scopeCss(s.css,cls):'',[s.css,cls]);
 const html=useMemo(()=>s.html?sanitizeHtml(applyStoreVars(s.html,{name:storeName,currency})):'',
  [s.html,storeName,currency]);
 return <section className={`custom-section ${cls}`} style={wrap}>
  {css&&<style dangerouslySetInnerHTML={{__html:css}}/>}
  {html?<div dangerouslySetInnerHTML={{__html:html}}/>:placeholder}</section>;
});

export function ShopifyThemeEditor({slug,storeName,storeDescription,initialTheme,
 initialSections,initialHeader,initialFooter,products,collections,presets}:{
 slug:string;storeName:string;storeDescription?:string;initialTheme:any;
 initialSections:any[];initialHeader:any;initialFooter:any;
 products:EditorProduct[];collections:EditorCollection[];
 presets?:{key:string;name:string;desc:string;version?:number;theme:any}[]}){
 const themePresets=presets?.length?presets:THEME_PRESETS;
 const router=useRouter();const confirmDialog=useConfirm();
 const [doc,setDoc]=useState<Doc>(()=>({theme:initialTheme,
  sections:normalizeSections(initialSections),header:initialHeader,footer:initialFooter}));
 const [saved,setSaved]=useState(()=>JSON.stringify(doc));
 const [panel,setPanel]=useState<Panel>(null);
 const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
 const [picker,setPicker]=useState(false);const [pickerQ,setPickerQ]=useState('');
 const [railOpen,setRailOpen]=useState(false);
 const [busy,setBusy]=useState<''|'save'|'publish'>('');
 const [bar,setBar]=useState<{msg:string;err?:boolean}|null>(null);
 const [dragId,setDragId]=useState<string|null>(null);
 /* Custom AI sections library + theme drafts. No DB table/field exists for
    these, so they live in localStorage per store (this browser only) and
    the UI says so; publishing still writes via the existing save API. */
 const [customLib,setCustomLib]=useState<SavedCustomSection[]>([]);
 const [drafts,setDrafts]=useState<ThemeDraft[]>([]);
 const [themesOpen,setThemesOpen]=useState(false);
 const [importText,setImportText]=useState('');
 const [importErr,setImportErr]=useState('');
 const [zipBusy,setZipBusy]=useState(false);
 const htmlFileRef=useRef<HTMLInputElement>(null);
 const zipFileRef=useRef<HTMLInputElement>(null);
 const jsonFileRef=useRef<HTMLInputElement>(null);
 const libKey=`storvia:${slug}:custom-sections`;
 const draftKey=`storvia:${slug}:theme-drafts`;
 useEffect(()=>{try{
   const a=JSON.parse(localStorage.getItem(libKey)||'[]');
   if(Array.isArray(a))setCustomLib(a.filter(x=>x&&x.html));
   const b=JSON.parse(localStorage.getItem(draftKey)||'[]');
   if(Array.isArray(b))setDrafts(b.filter(x=>x&&x.theme&&Array.isArray(x.sections)));
  }catch{/* corrupt local data: start empty, editor itself is unaffected */}},[libKey,draftKey]);
 const persistLocal=(key:string,next:any[],label:string)=>{
  let items=next;let text=JSON.stringify(items);
  while(text.length>1_800_000&&items.length>1){items=items.slice(0,-1);text=JSON.stringify(items);}
  try{localStorage.setItem(key,text);
   if(items.length<next.length)setBar({msg:`${label} trimmed to fit this device’s storage.`});
  }catch{setBar({msg:`This device’s storage is full — ${label.toLowerCase()} could not be saved.`,err:true});}
  return items;};
 const saveCustomLib=(next:SavedCustomSection[])=>setCustomLib(persistLocal(libKey,next,'Section library'));
 const saveDrafts=(next:ThemeDraft[])=>setDrafts(persistLocal(draftKey,next,'Theme drafts'));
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
 const {theme,sections,header,footer}=doc;
 const dirty=useMemo(()=>JSON.stringify(doc)!==saved,[doc,saved]);
 const selected=panel?.kind==='section'?sections.find(s=>s.id===panel.id):undefined;
 const themeLabel=theme.themeName||THEME_PRESETS.find(p=>p.key===theme.preset)?.name||'Current theme';
 const fontHref=googleFontsHref(theme.font,theme.headingFont||theme.font);
 const featured=products.filter(p=>p.featured);

 useEffect(()=>{if(!bar)return;const t=setTimeout(()=>setBar(null),5200);return()=>clearTimeout(t)},[bar]);
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);

 /* Every edit flows through here so undo/redo + unsaved state stay truthful.
    Text typing coalesces into one history step per ~0.9s burst. */
 function update(fn:(d:Doc)=>Doc,coalesce=false){
  const now=Date.now();const cur=docRef.current;
  if(!coalesce||now-lastPush.current>900){
   past.current=[...past.current.slice(-59),cur];future.current=[];lastPush.current=now;bump(x=>x+1);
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

 function undo(){const prev=past.current[past.current.length-1];if(!prev)return;
  past.current=past.current.slice(0,-1);future.current=[...future.current,docRef.current];
  docRef.current=prev;setDoc(prev);bump(x=>x+1);
  if(panel?.kind==='section'&&!prev.sections.some(s=>s.id===panel.id))setPanel(null);}
 function redo(){const next=future.current[future.current.length-1];if(!next)return;
  future.current=future.current.slice(0,-1);past.current=[...past.current,docRef.current];
  docRef.current=next;setDoc(next);bump(x=>x+1);
  if(panel?.kind==='section'&&!next.sections.some(s=>s.id===panel.id))setPanel(null);}

 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){setRailOpen(false);setPicker(false);setThemesOpen(false);setPanel(null);return;}
   const mod=e.ctrlKey||e.metaKey;if(!mod)return;
   const t=e.target as HTMLElement;
   const typing=/INPUT|TEXTAREA|SELECT/.test(t?.tagName||'');
   if(e.key.toLowerCase()==='s'){e.preventDefault();if(!busy)persist(false);}
   else if(!typing&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
   else if(!typing&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
  };
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
 });

 async function persist(publish:boolean){
  if(busy)return;setBusy(publish?'publish':'save');
  const cur=docRef.current;
  const nextTheme={...cur.theme,radius:Number(cur.theme.radius??18),
   ...(publish?{published:true,publishedAt:new Date().toISOString()}:{})};
  const {header:_h,footer:_f,menus:_m,...themePayload}=nextTheme;
  try{
   const r=await fetch(`/api/dashboard/${slug}/theme`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({theme:sanitizeColorsFonts(themePayload),sections:cur.sections})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Theme could not be saved.');
   const r2=await fetch(`/api/dashboard/${slug}/header-footer`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({header:cur.header,footer:cur.footer})});
   const d2=await r2.json().catch(()=>({}));
   if(!r2.ok)throw new Error(`Theme saved, but header/footer failed: ${d2.error||'unknown error'}. Press Save again to retry.`);
   const nextDoc={...docRef.current,theme:nextTheme};
   docRef.current=nextDoc;setDoc(nextDoc);setSaved(JSON.stringify(nextDoc));
   const msg=publish?'Published — your storefront is live with this theme.'
    :'Saved — your storefront now shows these changes.';
   setBar({msg});router.refresh();
  }catch(e:any){
   const msg=e?.message||'Network error — nothing was saved. Try again.';
   setBar({msg,err:true});
  }finally{setBusy('');}
 }
 function discard(){try{const s=JSON.parse(saved) as Doc;
  past.current=[...past.current,docRef.current];future.current=[];
  docRef.current=s;setDoc(s);setPanel(null);bump(x=>x+1);
  setBar({msg:'Unsaved changes discarded.'});}catch{/* snapshot is our own JSON */}}
 async function goBack(){
  if(dirty&&!await confirmDialog({title:'Leave without saving?',
   description:'You have unsaved theme changes. Leave the editor and lose them?',
   confirmLabel:'Leave',danger:true}))return;
  router.push(`/dashboard/${slug}`);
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
 }
 function duplicate(id:string){
  if(sections.length>=MAX_SECTIONS){setBar({msg:`Maximum ${MAX_SECTIONS} sections reached.`,err:true});return;}
  const src=sections.find(s=>s.id===id);if(!src)return;
  const c=duplicateSection(src);
  update(d=>{const a=[...d.sections];a.splice(a.findIndex(x=>x.id===id)+1,0,c);
   return{...d,sections:a};});
  setPanel({kind:'section',id:c.id});reveal(c.id);
 }
 function removeSection(id:string){
  const s=sections.find(x=>x.id===id);
  update(d=>({...d,sections:d.sections.filter(x=>x.id!==id)}));
  if(panel?.kind==='section'&&panel.id===id)setPanel(null);
  setBar({msg:`Removed “${s?.title||s?.type||'section'}” — Ctrl+Z to undo.`});
 }
 function move(id:string,dir:number){
  update(d=>{const a=[...d.sections];const i=a.findIndex(x=>x.id===id);const j=i+dir;
   if(i<0||j<0||j>=a.length)return d;[a[i],a[j]]=[a[j],a[i]];return{...d,sections:a};});
  reveal(id);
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
  const onUp=()=>{window.removeEventListener('pointermove',onMove);
   window.removeEventListener('pointerup',onUp);window.removeEventListener('pointercancel',onUp);
   if(target)dropOn(target.id,target.after,id);
   setDragId(null);setOver(null);};
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',onUp);
  window.addEventListener('pointercancel',onUp);
 }
 async function applyPreset(p:any){
  if(dirty&&theme.preset!==p.key&&!await confirmDialog({title:`Apply the ${p.name} theme?`,
   description:'Applying a theme replaces your colors, fonts and hero image in the editor. Your sections stay. Nothing goes live until you Save or Publish, and undo can bring your edits back.',
   confirmLabel:'Apply theme'}))return;
  update(d=>({...d,theme:{...d.theme,...p.theme,themeName:p.name,themeVersion:p.version||1,
   ...(d.theme.heroImage&&!String(d.theme.heroImage).startsWith('/themes/')
    ?{heroImage:d.theme.heroImage}:{})}}));
 }
 /* ---------- custom AI sections ---------- */
 function insertSection(s:Section){
  if(sections.length>=MAX_SECTIONS){setBar({msg:`Maximum ${MAX_SECTIONS} sections reached.`,err:true});return false;}
  update(d=>{const a=[...d.sections];
   const at=panel?.kind==='section'?a.findIndex(x=>x.id===panel.id):-1;
   a.splice(at>=0?at+1:a.length,0,s);return{...d,sections:a};});
  setPicker(false);setPickerQ('');setPanel({kind:'section',id:s.id});
  setRailOpen(false);reveal(s.id);return true;
 }
 function insertSavedCustom(item:SavedCustomSection){
  const s=newSection('custom');
  insertSection({...s,title:item.name,html:item.html,css:item.css||'',
   settings:{...(item.settings||{})}});
 }
 function saveToLibrary(s:Section){
  if(!s.html?.trim()){setBar({msg:'Add some HTML first, then save it to your library.',err:true});return;}
  const item:SavedCustomSection={id:newId('lib'),name:s.title||'My section',
   html:s.html,css:s.css||'',settings:{...(s.settings||{})},
   createdAt:new Date().toISOString()};
  saveCustomLib([item,...customLib.filter(x=>!(x.name===item.name&&x.html===item.html))].slice(0,50));
  setBar({msg:`“${item.name}” saved (this device only). Find it in Add section.`});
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
  setBar({msg:`Section code loaded from ${source} — preview updated.${notes.length?' Note: '+notes.join('; ')+'.':''} Save to put it live.`});
 }

 /* ---------- theme library / drafts ---------- */
 const currentDraft=(name:string):ThemeDraft=>{const cur=docRef.current;
  return{id:newId('draft'),name:name.slice(0,80),createdAt:new Date().toISOString(),
   theme:JSON.parse(JSON.stringify(cur.theme)),
   sections:JSON.parse(JSON.stringify(cur.sections)),
   header:JSON.parse(JSON.stringify(cur.header)),
   footer:JSON.parse(JSON.stringify(cur.footer))};};
 function addDraft(d:ThemeDraft){saveDrafts([d,...drafts].slice(0,20));}
 function applyDraftToEditor(d:ThemeDraft){
  update(cur=>({theme:sanitizeColorsFonts({...cur.theme,...d.theme,
     published:cur.theme.published,publishedAt:cur.theme.publishedAt}),
   sections:normalizeSections(JSON.parse(JSON.stringify(d.sections))),
   header:d.header?{...cur.header,...d.header}:cur.header,
   footer:d.footer?{...cur.footer,...d.footer}:cur.footer}));
  setPanel(null);
 }
 async function previewDraft(d:ThemeDraft){
  if(dirty&&!await confirmDialog({title:`Preview “${d.name}” in the editor?`,
   description:'It replaces what is in the editor now (unsaved changes included). Nothing goes live until you Save/Publish, and Ctrl+Z can bring your edits back.',
   confirmLabel:'Preview draft'}))return;
  applyDraftToEditor(d);setThemesOpen(false);
  setBar({msg:`Previewing draft “${d.name}” — Publish to make it live, or Discard to go back.`});
 }
 async function publishDraft(d:ThemeDraft){
  if(!await confirmDialog({title:`Publish “${d.name}”?`,
   description:'This draft becomes your live storefront theme right away.',
   confirmLabel:'Publish'}))return;
  applyDraftToEditor(d);setThemesOpen(false);await persist(true);
 }
 function importThemeData(input:unknown,source:string){
  const r=validateThemeJson(input);
  if(!r.ok){setImportErr(r.error);return false;}
  setImportErr('');
  const d:ThemeDraft={id:newId('draft'),name:r.name,createdAt:new Date().toISOString(),
   theme:{...docRef.current.theme,...r.theme},sections:r.sections,
   header:r.header,footer:r.footer};
  addDraft(d);applyDraftToEditor(d);setThemesOpen(false);setImportText('');
  setBar({msg:`Imported “${r.name}” from ${source} as a draft and loaded it for preview — Publish to go live.${r.notes.length?' '+r.notes.join(' '):''}`});
  return true;
 }
 async function uploadThemeZip(file:File){
  if(zipBusy)return;
  if(!/\.zip$/i.test(file.name)){setImportErr('Upload a .zip file.');return}
  if(file.size>25*1024*1024){setImportErr('Theme zip is too large (max 25 MB).');return}
  if(!await confirmDialog({title:'Upload this theme .zip?',
   description:'Storvia or Shopify theme zip — added as a draft for preview. Your live theme stays until you Publish.',
   confirmLabel:'Upload zip'}))return;
  setZipBusy(true);setImportErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${slug}/theme-import`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(d.error||'Theme zip import failed.');
   if(d.storviaTheme){importThemeData(d.storviaTheme,'theme .zip');
    if(d.unmapped?.length)setBar({msg:`Draft ready — not converted: ${d.unmapped.join(', ')}. Preview, then Publish.`});
    return;}
  }catch(e:any){setImportErr(e?.message||'Theme zip import failed.');}
  finally{setZipBusy(false);}
 }
 const pickerDefs=useMemo(()=>{
  const q=pickerQ.trim().toLowerCase();
  /* 'custom' gets the prominent AI card + library above the grid instead. */
  return PICKER_ORDER.filter(t=>t!=='custom').map(t=>sectionDef(t)).filter(Boolean)
   .filter((d:any)=>!q||`${d.label} ${d.desc}`.toLowerCase().includes(q)) as any[];
 },[pickerQ]);

 /* ---------- live preview (mirrors app/s/[storeSlug]/page.tsx) ---------- */
 const currency=theme.currency||'Rs';
 const sampleCards=(label:string)=><div className={styles.sampleGrid}>
  {[1,2,3,4].map(i=><div key={i} className={styles.sampleCard}>
   <div className={styles.sampleImg}>{label}</div>
   <b style={{display:'block',marginTop:10}}>Sample product {i}</b>
   <span style={{color:theme.accent,fontWeight:800}}>{currency} {(999*i).toLocaleString()}</span>
  </div>)}</div>;
 const placeholder=(title:string,text:string)=>
  <div className={styles.placeholder}><b>{title}</b><p>{text}</p></div>;

 function renderSection(s:Section){
  const wrap:React.CSSProperties={marginBottom:44,textAlign:sectionAlign(s),
   background:sectionBg(s)||undefined,
   color:/^#[0-9a-fA-F]{3,8}$/.test(setting(s,'textColor'))?setting(s,'textColor'):undefined,
   padding:sectionPadding(s)?`${sectionPadding(s)}px 20px`:undefined,
   borderRadius:sectionBg(s)?18:undefined};
  const btnText=setting(s,'buttonText');
  const btnLink=safeSectionLink(setting(s,'buttonLink'),`/s/${slug}/shop`);
  const btn=btnText?<div style={{textAlign:sectionAlign(s),marginTop:18}}>
   <span className="btn" style={{background:theme.accent,color:theme.buttonText||'#fff'}}>{btnText}</span></div>:null;
  const img=s.image?<img src={s.image} alt="" loading="lazy"
   style={{width:'100%',maxHeight:340,objectFit:'cover',borderRadius:18,marginBottom:20}}/>:null;

  if(s.type==='hero'||s.type==='banner'||s.type==='slideshow')
   return <HeroSection section={s} theme={theme} storeSlug={slug}/>;
  if(s.type==='featured'||s.type==='products'){
   const list=(s.type==='featured'&&featured.length?featured:products)
    .slice(0,sectionLimit(s,s.type==='featured'?4:8));
   return <section style={wrap}><div className="row between"><div><h2>{s.title}</h2>
    {s.text&&<p className="muted">{s.text}</p>}</div>
    <span className="btn secondary">View all</span></div>
    {list.length?<div className="grid grid4">{list.map(p=>
     <ProductCard key={p.id} slug={slug} product={p} currency={currency} accent={theme.accent} quickView={false}/>)}
     </div>:<>{sampleCards('PRODUCT')}<p className="muted" style={{fontSize:12.5,marginTop:10}}>
      Preview placeholders — add products and they appear here automatically.</p></>}
   </section>;
  }
  if(s.type==='collections')
   return collections.length
    ?<CategoriesSection title={s.title} text={s.text} storeSlug={slug} style={wrap}
      limit={sectionLimit(s,24)} collections={collections}/>
    :<section style={wrap}><h2>{s.title}</h2>
      {placeholder('No collections yet','Create a collection in the dashboard and it will show here.')}</section>;
  if(s.type==='featured-collection'){
   const bound=products.filter(p=>p.collectionSlug&&p.collectionSlug===s.collectionSlug);
   if(s.collectionSlug&&!bound.length)
    return <section style={wrap}><h2>{s.title}</h2>
     {placeholder('This collection has no active products yet',
      'Pick another collection in the section settings, or add products to it. On the live store this section stays hidden until it has products.')}</section>;
   if(!products.length)
    return <section style={wrap}><h2>{s.title}</h2>{sampleCards('PRODUCT')}
     <p className="muted" style={{fontSize:12.5,marginTop:10}}>Preview placeholders — bind a collection and add products to see them here.</p></section>;
   return <FeaturedCollectionSection section={s} storeSlug={slug} currency={currency}
    accent={theme.accent} style={wrap} boundProducts={bound}
    fallbackProducts={featured.length?featured:products}
    collection={collections.find(c=>c.slug===s.collectionSlug)}/>;
  }
  if(s.type==='newsletter'){
   const st=s.settings||{};const style=st.style||'card';
   return <section className={style==='card'?'card':undefined} style={{...wrap,textAlign:'center',
    padding:44,borderRadius:20,...(style==='gradient'
     ?{color:'#fff',background:`linear-gradient(135deg,${theme.accent||'#6d28d9'},#111827)`}:{})}}>
    <h2 style={{marginTop:0}}>{s.title||'Newsletter'}</h2>
    {s.text&&<p className={style==='gradient'?undefined:'muted'}>{s.text}</p>}
    <div className="row" style={{justifyContent:'center',maxWidth:520,margin:'0 auto'}}>
     <input className="input" style={{flex:1,minWidth:200}} placeholder={st.placeholder||'Your email'}
      aria-label="Email address (preview)" readOnly/>
     <span className="btn" style={style!=='gradient'?{background:theme.accent}:undefined}>
      {st.buttonText||'Subscribe'}</span></div>
    <p style={{fontSize:12,opacity:.75}}>{st.note||'No spam — offers and new arrivals only.'}</p>
   </section>;
  }
  if(s.type==='custom')return <CustomPreview s={s} storeName={storeName} currency={currency}
   wrap={wrap} placeholder={placeholder('Custom section (AI / code)','Paste HTML in section settings.')}/>;
  if(s.type==='testimonials')
   return <div style={{...wrap,marginBottom:0}}>
    {s.text?.trim()? <TestimonialsSection section={s} accent={theme.accent}/>
     :<><h2 style={{textAlign:'center'}}>{s.title}</h2>
       {placeholder('No reviews yet','Add one review per line in the section settings: Name, City — review text.')}</>}
    {btn}</div>;
  if(s.type==='multicolumn'){
   const cols=String(s.text||'').split('\n').filter(Boolean);
   return <section style={wrap}>{img}<h2 style={{textAlign:'center'}}>{s.title}</h2>
    {cols.length?<div className="grid grid3">{cols.map((c,i)=>{const[h,...rest]=c.split(' — ');
     return <div className="card" key={i} style={{textAlign:'center'}}><h3>{h}</h3>
      <p className="muted">{rest.join(' — ')}</p></div>;})}</div>
     :placeholder('Multi-column','Add one column per line in the section settings.')}
    {btn}</section>;
  }
  if(s.type==='faq'){
   const rows=String(s.text||'').split('\n').filter(Boolean);
   return <section className="card" style={wrap}><h2>{s.title}</h2>
    {rows.length?rows.map((c,i)=>{const[q,...rest]=c.split(' — ');
     return <details key={i} style={{borderTop:'1px solid rgba(0,0,0,.07)',padding:'14px 0'}}>
      <summary style={{fontWeight:700,cursor:'pointer'}}>{q}</summary>
      <p className="muted">{rest.join(' — ')}</p></details>;})
     :placeholder('FAQ','Add one question per line in the section settings.')}
    {btn}</section>;
  }
  if(s.type==='countdown')
   return <section className="card" style={{textAlign:'center',padding:44,marginBottom:44,
    background:sectionBg(s)||theme.primary,color:setting(s,'textColor')||'#fff'}}>
    <h2>{s.title}</h2><p>{s.text||'Limited time offer — order today!'}</p>
    <CountdownTimer endsAt={setting(s,'endsAt')} evergreen={!setting(s,'endsAt')}
     expiredText={setting(s,'expiredText','Offer ended')}/>
    <span className="btn" style={{background:theme.accent}}>{btnText||'Shop the sale'}</span>
   </section>;
  if(s.type==='logo-list'){
   const logos=String(s.text||'').split('\n').map(l=>l.trim()).filter(Boolean).slice(0,12);
   return <section style={{...wrap,textAlign:'center'}}>{s.title&&<h2>{s.title}</h2>}
    {logos.length?<div style={{display:'flex',flexWrap:'wrap',gap:18,justifyContent:'center',
      alignItems:'center',marginTop:18}}>
     {logos.map((l,i)=>{const[name,src]=l.split('|').map(x=>x.trim());
      return src&&/^https:\/\//i.test(src)
       ?<img key={i} src={src} alt={name||'Logo'} loading="lazy"
         style={{height:44,maxWidth:160,objectFit:'contain',filter:'grayscale(1)',opacity:.75}}/>
       :<span key={i} style={{fontWeight:800,fontSize:20,letterSpacing:1,opacity:.55,
         textTransform:'uppercase'}}>{name}</span>;})}</div>
     :placeholder('Logo list','Add one brand per line in the section settings.')}
    {btn}</section>;
  }
  /* richtext / text / fallback */
  return <section style={{...wrap,
   textAlign:sectionAlign(s)==='left'?'center':sectionAlign(s),
   maxWidth:760,marginLeft:'auto',marginRight:'auto'}}>
   {img}<h2>{s.title}</h2>
   <p className="muted" style={{lineHeight:1.8,whiteSpace:'pre-line'}}>{s.text}</p>{btn}</section>;
 }

 /* ---------- inspector ---------- */
 function inspector(){
  if(!panel)return null;
  const head=(title:string,sub:string)=><div className={styles.inspHead}>
   <div style={{flex:1,minWidth:0}}><h2>{title}</h2><p>{sub}</p></div>
   <button type="button" className={styles.iconBtn} aria-label="Close settings"
    onClick={()=>setPanel(null)}><I d={ICON.x} size={16}/></button></div>;

  if(panel.kind==='announcement')return <>
   {head('Announcement bar','The strip above your header. Separate up to 5 messages with | — they rotate on your store.')}
   <CheckField label="Show announcement bar" checked={theme.announcementOn!==false}
    onChange={v=>{setTheme('announcementOn',v,false);setHeader('showAnnouncement',v,false);}}/>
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
   <F label="Logo image URL" hint="Blank uses the logo text.">
    <input className={styles.input} placeholder="https://…" value={header.logoImage||''}
     onChange={e=>setHeader('logoImage',e.target.value)}/></F>
   {header.logoImage&&<img className={styles.thumb} src={header.logoImage} alt="Logo preview"
    style={{height:70,objectFit:'contain',background:'#fff'}}/>}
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
       aria-label={`Remove menu link ${l.label||i+1}`}
       onClick={()=>setHeader('nav',(header.nav||[]).filter((_:any,j:number)=>j!==i),false)}>
       <I d={ICON.trash} size={15}/></button></div>)}
     {(header.nav||[]).length<12&&<button type="button" className={styles.addBtn}
      onClick={()=>setHeader('nav',[...(header.nav||[]),{label:'New link',href:'/shop'}],false)}>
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
    Footer link columns: <Link href={`/dashboard/${slug}/header-footer`}
     style={{fontWeight:800,color:'#365314'}}>open the full Header &amp; footer editor</Link>.</div>
  </>;

  if(panel.kind==='theme')return <>
   {head('Theme settings','Colours, fonts and shape for the whole store. Everything previews live.')}
   <F label="Theme name"><input className={styles.input} maxLength={80}
    placeholder={themeLabel} value={theme.themeName||''}
    onChange={e=>setTheme('themeName',e.target.value)}/></F>
   <F label="Theme presets"><div className={styles.presetGrid}>
    {themePresets.map(p=><button key={p.key} type="button" className={styles.preset}
     aria-pressed={theme.preset===p.key} onClick={()=>applyPreset(p)}
     style={{background:p.theme.background,color:p.theme.text,fontFamily:p.theme.font,
      border:theme.preset===p.key?'2px solid #65a30d':'1px solid rgba(0,0,0,.1)'}}>
     {<img src={themeImage(p.key).src} alt="" loading="lazy"
      style={{width:'100%',height:52,objectFit:'cover',borderRadius:8,display:'block',marginBottom:7}}/>}
     <b style={{fontSize:13}}>{p.name}{theme.preset===p.key?' ✓':''}</b>
    </button>)}</div></F>
   <ThemeColorsFonts theme={theme} set={(k,v)=>setTheme(k,v)}/>
   <RangeField label="Corner radius" value={Number(theme.radius??18)} min={0} max={40}
    unit="px" onChange={v=>setTheme('radius',v)}/>
   <SegField label="Product card style" value={theme.cardStyle||'soft'}
    options={[['soft','Soft'],['sharp','Sharp'],['round','Round'],['flat','Flat']]}
    onChange={v=>setTheme('cardStyle',v,false)}/>
   <div className={styles.grid2}>
    <F label="Currency"><input className={styles.input} maxLength={10}
     value={theme.currency||'Rs'} onChange={e=>setTheme('currency',e.target.value)}/></F>
   </div>
   <F label="Store hero title" hint="Used by a Hero section whose own heading is left as “Hero”.">
    <input className={styles.input} maxLength={200} value={theme.heroTitle||''}
     onChange={e=>setTheme('heroTitle',e.target.value)}/></F>
   <F label="Store hero text"><textarea className={styles.input} rows={2} maxLength={1000}
    value={theme.heroText||''} onChange={e=>setTheme('heroText',e.target.value)}/></F>
   <F label="Store hero image URL"><input className={styles.input}
    value={theme.heroImage||''} onChange={e=>setTheme('heroImage',e.target.value)}/></F>
   {theme.publishedAt&&<div className={styles.railNote} style={{marginTop:16}}>
    Last published {new Date(theme.publishedAt).toLocaleString()}.</div>}
   <div style={{marginTop:18}}><ShopifyImport slug={slug} onDone={()=>router.refresh()} onImported={(t,src)=>importThemeData(t,src)}/></div>
  </>;

  const s=selected;if(!s)return null;
  const def=sectionDef(s.type);const st=s.settings||{};
  const idx=sections.findIndex(x=>x.id===s.id);
  return <>
   {head(s.title||def?.label||s.type,def?.desc||'Section settings')}
   <CheckField label="Show this section on your store" checked={s.enabled}
    onChange={v=>patchSection(s.id,{enabled:v})}/>
   <F label={s.type==='custom'?'Section name':'Heading'}>
    <input className={styles.input} maxLength={200} value={s.title}
    onChange={e=>patchSection(s.id,{title:e.target.value},true)}/></F>
   {s.type!=='custom'&&<F label={LINES_HINT[s.type]?'Content':'Text'}
     hint={LINES_HINT[s.type]}>
    <textarea className={styles.input} rows={LINES_HINT[s.type]?5:3} maxLength={5000}
     value={s.text||''} onChange={e=>patchSection(s.id,{text:e.target.value},true)}/></F>}
   {IMAGE_TYPES.includes(s.type)&&<>
    <F label="Image URL" hint={s.type==='hero'?'Blank uses the store hero image from Theme settings.':undefined}>
     <input className={styles.input} placeholder="https://…" value={s.image||''}
      onChange={e=>patchSection(s.id,{image:e.target.value},true)}/></F>
    {s.image&&<img className={styles.thumb} src={s.image} alt="Section image preview"/>}
   </>}
   {(s.type==='hero'||s.type==='banner'||s.type==='slideshow')&&<>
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
    <CheckField label="Hide main button" checked={st.hideButton==='1'}
     onChange={v=>patchSetting(s.id,'hideButton',v?'1':'',false)}/>
   </>}
   {s.type==='featured-collection'&&<>
    <F label="Collection" hint={collections.length
      ?'Products from this collection show in the section.'
      :'You have no collections yet — create one from the dashboard, then bind it here.'}>
     <CustomSelect className={styles.input} value={s.collectionSlug||''}
      onChange={e=>patchSection(s.id,{collectionSlug:e.target.value})}>
      <option value="">No collection (show featured / newest)</option>
      {collections.map(c=><option key={c.id} value={c.slug}>{c.title} ({c.count??0} products)</option>)}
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
    <CheckField label="Show “View all” button" checked={st.showViewAll!=='false'}
     onChange={v=>patchSetting(s.id,'showViewAll',String(v),false)}/>
    <CheckField label="Hide sold-out products" checked={st.hideSoldOut==='true'}
     onChange={v=>patchSetting(s.id,'hideSoldOut',String(v),false)}/>
    <CheckField label="Show collection image" checked={st.showCollectionImage==='true'}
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
    <CheckField label="Show average rating badge" checked={st.showAverage!=='0'}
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
   {BUTTON_TYPES.includes(s.type)&&<div className={styles.grid2}>
    <F label="Button label"><input className={styles.input} maxLength={60}
     placeholder={s.type==='countdown'?'Shop the sale':'Shop now'} value={st.buttonText||''}
     onChange={e=>patchSetting(s.id,'buttonText',e.target.value)}/></F>
    <F label="Button link"><input className={styles.input} placeholder={`/s/${slug}/shop`}
     value={st.buttonLink||''} onChange={e=>patchSetting(s.id,'buttonLink',e.target.value)}/></F>
   </div>}
   <SegField label="Text alignment" value={st.align||'left'}
    options={[['left','Left'],['center','Center'],['right','Right']]}
    onChange={v=>patchSetting(s.id,'align',v,false)}/>
   <div className={styles.grid2}>
    <ColorField label="Background" clearable value={st.bg||''}
     onChange={v=>patchSetting(s.id,'bg',v)}/>
    <ColorField label="Text colour" clearable value={st.textColor||''}
     onChange={v=>patchSetting(s.id,'textColor',v)}/>
   </div>
   <RangeField label="Vertical padding" value={Number(st.paddingY)||0} min={0} max={120}
    unit="px" onChange={v=>patchSetting(s.id,'paddingY',String(v))}/>
   <div className={styles.inspActions}>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     disabled={idx<=0} onClick={()=>move(s.id,-1)}><I d={ICON.up} size={15}/> Move up</button>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     disabled={idx>=sections.length-1} onClick={()=>move(s.id,1)}>
     <I d={ICON.down} size={15}/> Move down</button>
    <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
     onClick={()=>duplicate(s.id)}><I d={ICON.copy} size={15}/> Duplicate</button>
    <button type="button" className={`${styles.btn} ${styles.dangerBtn}`}
     onClick={()=>removeSection(s.id)}><I d={ICON.trash} size={15}/> Delete</button>
   </div>
  </>;
 }

 /* ---------- shell ---------- */
 const pinnedRow=(kind:'announcement'|'header'|'footer',title:string,sub:string,icon:string)=>
  <div className={`${styles.row} ${panel?.kind===kind?styles.rowSel:''}`}>
   <button type="button" className={styles.rowMain}
    onClick={()=>{setPanel({kind});setRailOpen(false);}}>
    <span className={styles.rowIcon}><I d={icon} size={16}/></span>
    <span style={{minWidth:0}}><span className={styles.rowTitle}>{title}</span>
     <span className={styles.rowSub}>{sub}</span></span>
   </button></div>;

 const darkHeader=theme.headerStyle==='dark';
 const headerBg=header.background||(darkHeader?theme.primary:undefined);
 const headerFg=header.textColor||(darkHeader?'#fff':theme.text);

 return <div className={styles.root}>
  {fontHref&&<link rel="stylesheet" href={fontHref}/>}
  <div className={styles.topbar}>
   <button type="button" className={styles.iconBtn} aria-label="Back to dashboard"
    title="Back to dashboard" onClick={goBack}><I d={ICON.back}/></button>
   <button type="button" className={styles.iconBtn} aria-label="Toggle sections panel"
    aria-expanded={railOpen} aria-controls="theme-rail"
    title="Sections" onClick={()=>setRailOpen(o=>!o)}><I d={ICON.list}/></button>
   <div className={styles.themeName}>
    <span style={{minWidth:0}}>{themeLabel}
     <small>{storeName} · {dirty?'Unsaved changes':'All changes saved'}</small></span>
    {dirty&&<span className={styles.dot} role="status" aria-label="Unsaved changes"/>}
    <span className={`${styles.badge} ${theme.published?'':styles.badgeDraft}`}>
     {theme.published?'Published':'Not published yet'}</span>
   </div>
   <span className={styles.spacer}/>
   <span className={styles.templateSelect} title="Sections edit your store home page">Home page</span>
   <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    onClick={()=>{setImportErr('');setThemesOpen(true);}}
    title="Theme library: drafts, import, export, publish">
    <I d={TYPE_ICON.collections} size={15}/> Themes{drafts.length?` (${drafts.length})`:''}</button>
   <div className={styles.toggle} role="group" aria-label="Preview device">
    <button type="button" aria-pressed={device==='desktop'}
     className={device==='desktop'?styles.on:''} onClick={()=>setDevice('desktop')}>
     <I d={ICON.monitor} size={15}/> Desktop</button>
    <button type="button" aria-pressed={device==='mobile'}
     className={device==='mobile'?styles.on:''} onClick={()=>setDevice('mobile')}>
     <I d={ICON.phone} size={15}/> Mobile</button>
   </div>
   <button type="button" className={styles.iconBtn} aria-label="Undo" title="Undo (Ctrl+Z)"
    disabled={!past.current.length} onClick={undo}><I d={ICON.undo} size={16}/></button>
   <button type="button" className={styles.iconBtn} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"
    disabled={!future.current.length} onClick={redo}><I d={ICON.redo} size={16}/></button>
   <a className={styles.iconBtn} href={`/s/${slug}`} target="_blank" rel="noreferrer"
    aria-label="View live store" title="View live store"><I d={ICON.external} size={16}/></a>
   {dirty&&<button type="button" className={`${styles.btn} ${styles.btnGhost}`}
    disabled={!!busy} onClick={discard}>Discard</button>}
   <button type="button" className={`${styles.btn} ${styles.btnSave}`}
    disabled={!!busy||!dirty} onClick={()=>persist(false)} title="Save (Ctrl+S)">
    {busy==='save'?'Saving…':<><I d={ICON.check} size={15}/> Save</>}</button>
   <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
    disabled={!!busy} onClick={()=>persist(true)}>
    {busy==='publish'?'Publishing…':'Publish'}</button>
  </div>

  <div className={styles.body}>
   {railOpen&&<button type="button" className={styles.railScrim} aria-label="Close sections panel"
    onClick={()=>setRailOpen(false)}/>}
   <aside id="theme-rail" className={`${styles.rail} ${railOpen?styles.railOpen:''}`} aria-label="Theme sections"
    onDragOver={e=>{const r=e.currentTarget.getBoundingClientRect();
     if(e.clientY<r.top+48)e.currentTarget.scrollBy(0,-14);
     else if(e.clientY>r.bottom-48)e.currentTarget.scrollBy(0,14);}}>
    <div className={styles.railCloseRow}>
     <b>Sections</b>
     <button type="button" className={styles.iconBtn} aria-label="Close sections panel"
      onClick={()=>setRailOpen(false)}><I d={ICON.x} size={16}/></button>
    </div>
    <div className={styles.groupLabel}><span>Header</span></div>
    {pinnedRow('announcement','Announcement bar',
     theme.announcementOn===false?'Hidden':(String(theme.announcement||'').split('|')[0].trim()||'No message'),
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
      onDrop={e=>{e.preventDefault();dropOn(s.id,over?.after??false);
       setDragId(null);setOver(null);}}>
      <span className={styles.grip} draggable title="Drag to reorder" aria-hidden="true"
       onPointerDown={e=>gripPointerDown(e,s.id)}
       onDragStart={e=>{setDragId(s.id);e.dataTransfer.effectAllowed='move';
        try{e.dataTransfer.setData('text/plain',s.id);
         const row=document.getElementById(`rail-sec-${s.id}`);
         if(row)e.dataTransfer.setDragImage(row,24,20);}catch{}}}
       onDragEnd={()=>{setDragId(null);setOver(null);}}><Grip/></span>
      <button type="button" className={styles.rowMain} aria-current={isSel||undefined}
       onClick={()=>{setPanel({kind:'section',id:s.id});setRailOpen(false);reveal(s.id);}}>
       <span className={styles.rowIcon}><I d={TYPE_ICON[s.type]||TYPE_ICON.text} size={16}/></span>
       <span style={{minWidth:0}}>
        <span className={styles.rowTitle}>{s.title||def?.label||s.type}</span>
        <span className={styles.rowSub}>{def?.label||s.type}{s.enabled?'':' · hidden'}</span>
       </span>
      </button>
      <span className={styles.rowActions}>
       <button type="button" className={styles.miniBtn} disabled={i===0}
        aria-label={`Move ${s.title||s.type} up`} title="Move up"
        onClick={()=>move(s.id,-1)}><I d={ICON.up} size={14}/></button>
       <button type="button" className={styles.miniBtn} disabled={i===sections.length-1}
        aria-label={`Move ${s.title||s.type} down`} title="Move down"
        onClick={()=>move(s.id,1)}><I d={ICON.down} size={14}/></button>
       <button type="button" className={styles.miniBtn}
        aria-label={`${s.enabled?'Hide':'Show'} ${s.title||s.type}`}
        title={s.enabled?'Hide section':'Show section'}
        onClick={()=>patchSection(s.id,{enabled:!s.enabled})}>
        <I d={s.enabled?ICON.eye:ICON.eyeOff} size={15}/></button>
       <button type="button" className={styles.miniBtn}
        aria-label={`Duplicate ${s.title||s.type}`} title="Duplicate"
        onClick={()=>duplicate(s.id)}><I d={ICON.copy} size={14}/></button>
       <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
        aria-label={`Delete ${s.title||s.type}`} title="Delete"
        onClick={()=>removeSection(s.id)}><I d={ICON.trash} size={14}/></button>
      </span>
     </div>;})}
    {sections.length===0&&<div className={styles.railNote}>
     No sections yet — your home page is empty. Add your first section below.</div>}
    <button type="button" className={styles.addBtn}
     disabled={sections.length>=MAX_SECTIONS} onClick={()=>setPicker(true)}>
     <I d={ICON.plus} size={16}/> Add section
     {sections.length>=MAX_SECTIONS?` (max ${MAX_SECTIONS})`:''}</button>

    <div className={styles.groupLabel}><span>Footer</span></div>
    {pinnedRow('footer','Footer',footer.about||storeDescription||storeName,ICON.list)}

    <div className={styles.railFoot}>
     <button type="button" className={`${styles.btn} ${
       panel?.kind==='theme'?styles.btnPublish:styles.btnGhost}`}
      style={{width:'100%'}} onClick={()=>{setPanel({kind:'theme'});setRailOpen(false);}}>
      <I d={ICON.gear} size={16}/> Theme settings</button>
     <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
      style={{width:'100%'}} onClick={()=>{setImportErr('');setThemesOpen(true);setRailOpen(false);}}>
      <I d={TYPE_ICON.collections} size={16}/> Theme library — add / import theme</button>
     <div className={styles.railNote}>Drag grip or use ↑ ↓ to reorder.</div>
    </div>
   </aside>

   <main className={styles.canvas} aria-label="Live preview">
    <div className={styles.previewBar}>
     <span className={styles.url}>/s/{slug}</span>
     <span>{device==='mobile'?'Mobile preview · 390px':'Desktop preview'} · click any section to edit</span>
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
        {theme.announcementOn!==false&&theme.announcement&&
         <div className={`${styles.announcePreview} ${styles.secWrap} ${
           panel?.kind==='announcement'?styles.secSel:''}`}
          style={{background:theme.announcementBg||theme.primary,
           color:theme.announcementFg||'#fff'}}
          onClick={()=>setPanel({kind:'announcement'})}>
          <span className={styles.secChip}>Announcement bar</span>
          {String(theme.announcement).split('|')[0].trim()}</div>}
        <div className={`${styles.headerPreview} ${styles.secWrap} ${
          panel?.kind==='header'?styles.secSel:''}`}
         style={{background:headerBg,color:headerFg,
          flexDirection:theme.headerStyle==='centered'?'column':undefined,
          textAlign:theme.headerStyle==='centered'?'center':undefined}}
         onClick={()=>setPanel({kind:'header'})}>
         <span className={styles.secChip}>Header</span>
         {header.logoImage
          ?<img src={header.logoImage} alt={header.logoText||storeName}
            style={{width:Math.min(Number(header.logoWidth)||140,220),maxHeight:52,objectFit:'contain'}}/>
          :<b style={{fontSize:21,letterSpacing:-.4}}>{header.logoText||storeName}</b>}
         <nav>{(header.nav||[]).slice(0,6).map((l:any,i:number)=>
          <span key={i}>{l.label}</span>)}</nav>
         <span style={{flex:1}}/>
         <span style={{fontWeight:600,fontSize:14}}>Account</span>
         {header.showCart!==false&&<span style={{display:'inline-flex',alignItems:'center',gap:6,fontWeight:700}}>
          <I d={ICON.cart} size={18}/> Cart</span>}
        </div>
        <div className={styles.storeMain}>
         <div className={styles.secWrap}><span className={styles.secChip}>Full theme — {theme.preset||'minimal'}</span>
          <FullThemeHome preview storeSlug={slug} storeName={storeName} theme={theme}
           products={products} collections={collections} currency={theme.currency||'Rs'}/></div>
         {sections.filter(s=>s.enabled&&!['hero','featured','collections','products','newsletter','banner','slideshow'].includes(s.type)).map(s=>
          <div key={s.id} id={`preview-sec-${s.id}`}
           className={`${styles.secWrap} ${panel?.kind==='section'&&panel.id===s.id?styles.secSel:''}`}
           onClick={()=>setPanel({kind:'section',id:s.id})}>
           <span className={styles.secChip}>{sectionDef(s.type)?.label||s.type}</span>
           {renderSection(s)}
          </div>)}
         {sections.filter(s=>s.enabled).length===0&&
          placeholder('Your home page is empty','Add a section from the left panel, or un-hide a section with the eye button.')}
        </div>
        <div className={`${styles.footerPreview} ${styles.secWrap} ${
          panel?.kind==='footer'?styles.secSel:''}`}
         style={{background:footer.background||theme.primary,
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
          {(footer.columns||[]).map((col:any,i:number)=><div key={i}>
           <b style={{color:footer.textColor||'#fff'}}>{col.title}</b>
           <div style={{display:'grid',gap:8,marginTop:10}}>
            {(col.links||[]).map((l:any,j:number)=><span key={j}>{l.label}</span>)}</div>
          </div>)}
         </div>
         <p style={{marginTop:26,fontSize:13.5}}>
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
    aria-label="Add a section" onClick={()=>setPicker(false)}>
   <div className={styles.picker} onClick={e=>e.stopPropagation()}>
    <div className={styles.inspHead}>
     <div style={{flex:1}}><h2>Add section</h2>
      <p>Added {panel?.kind==='section'?'below the selected section':'at the end'}.</p></div>
     <button type="button" className={styles.iconBtn} aria-label="Close section picker"
      onClick={()=>setPicker(false)}><I d={ICON.x} size={16}/></button>
    </div>
    <div style={{position:'relative'}}>
     <input className={styles.input} type="search" autoFocus value={pickerQ}
      onChange={e=>setPickerQ(e.target.value)} aria-label="Search section types"
      placeholder="Search sections — hero, faq, logos, sale…"
      style={{paddingLeft:38}}/>
     <span style={{position:'absolute',left:12,top:11,color:'#7d8f66'}}>
      <I d={ICON.search} size={16}/></span>
    </div>
    {(!pickerQ.trim()||/custom|ai|code|html/.test(pickerQ.trim().toLowerCase()))&&<>
     <button type="button" className={styles.aiPickerCard}
      onClick={()=>addSection('custom')}>
      <span className={styles.rowIcon}><I d={TYPE_ICON.custom} size={18}/></span>
      <span><b>Custom section (AI / code)</b>
       <small>Paste AI HTML or upload .html. JavaScript is stripped.</small></span>
     </button>
     {customLib.length>0&&<div className={styles.libBox}>
      <div className={styles.groupLabel} style={{margin:'4px 2px 8px'}}>
       <span>My custom sections</span><span>this device only</span></div>
      {customLib.filter(item=>!pickerQ.trim()||item.name.toLowerCase().includes(pickerQ.trim().toLowerCase())).slice(0,8).map(item=><div key={item.id} className={styles.libRow}>
       <button type="button" className={styles.rowMain}
        onClick={()=>insertSavedCustom(item)}>
        <span className={styles.rowIcon}><I d={TYPE_ICON.custom} size={15}/></span>
        <span style={{minWidth:0}}><span className={styles.rowTitle}>{item.name}</span>
         <span className={styles.rowSub}>Click to add it to your home page</span></span>
       </button>
       <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
        aria-label={`Delete saved section ${item.name}`} title="Delete from library"
        onClick={()=>{saveCustomLib(customLib.filter(x=>x.id!==item.id));
         setBar({msg:`“${item.name}” removed from My custom sections.`});}}>
        <I d={ICON.trash} size={14}/></button>
      </div>)}
     </div>}
    </>}
    {pickerDefs.length===0&&<p style={{color:'#5b6b4a'}}>
     No section matches “{pickerQ}”. <button type="button"
      className={`${styles.btn} ${styles.btnGhost}`} style={{height:32}}
      onClick={()=>setPickerQ('')}>Clear search</button></p>}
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
    aria-label="Theme library" onClick={()=>setThemesOpen(false)}>
   <div className={`${styles.picker} ${styles.themesModal}`}
    onClick={e=>e.stopPropagation()}>
    <div className={styles.inspHead}>
     <div style={{flex:1}}><h2>Themes</h2>
      <p>Drafts are saved on this device only, until you Publish.</p></div>
     <button type="button" className={styles.iconBtn} aria-label="Close theme library"
      onClick={()=>setThemesOpen(false)}><I d={ICON.x} size={16}/></button>
    </div>
    {importErr&&<div className={styles.warnBox} role="alert">{importErr}</div>}

    <div className={styles.groupLabel}><span>Current theme</span></div>
    <div className={styles.themeRow}>
     <span className={styles.rowIcon}><I d={TYPE_ICON.hero} size={16}/></span>
     <span style={{flex:1,minWidth:0}}>
      <span className={styles.rowTitle}>{themeLabel}
       {' '}<span className={`${styles.badge} ${theme.published?'':styles.badgeDraft}`}>
        {theme.published?'Published (live)':'Not published yet'}</span>
       {dirty&&<span className={styles.badgeDraft+' '+styles.badge}> unsaved edits</span>}</span>
      <span className={styles.rowSub}>{sections.length} sections in the editor now</span>
     </span>
     <span className={styles.themeBtns}>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>{const d=currentDraft(`${themeLabel} copy`);addDraft(d);
        setBar({msg:`Draft “${d.name}” created from the current theme.`});}}>Duplicate as draft</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>downloadJson(`${slug}-theme.json`,
        exportThemeJson(themeLabel,theme,sections,header,footer))}>Export JSON</button>
     </span>
    </div>

    <div className={styles.groupLabel}><span>Draft themes · this device only</span>
     <span>{drafts.length} · this device only</span></div>
    {drafts.length===0&&<div className={styles.railNote}>No drafts yet — duplicate
     the current theme, create a blank one, or add a theme below.</div>}
    {drafts.map(d=><div key={d.id} className={styles.themeRow}>
     <span className={styles.rowIcon}><I d={TYPE_ICON.collections} size={16}/></span>
     <span style={{flex:1,minWidth:0}}>
      <input className={styles.renameInput} defaultValue={d.name} maxLength={80}
       aria-label={`Rename draft ${d.name}`} title="Rename draft"
       onBlur={e=>{const name=e.target.value.trim();
        if(name&&name!==d.name){saveDrafts(drafts.map(x=>x.id===d.id?{...x,name,
          theme:{...x.theme,themeName:name}}:x));
         setBar({msg:`Draft renamed to “${name}”.`});}
        else e.target.value=d.name;}}
       onKeyDown={e=>{if(e.key==='Enter')(e.target as HTMLInputElement).blur();}}/>
      <span className={styles.rowSub}>{d.sections.length} sections · draft ·{' '}
       {new Date(d.createdAt).toLocaleDateString()}</span>
     </span>
     <span className={styles.themeBtns}>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>previewDraft(d)}>Preview</button>
      <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
       disabled={!!busy} onClick={()=>publishDraft(d)}>Publish</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>{const c={...JSON.parse(JSON.stringify(d)),id:newId('draft'),
         name:`${d.name} copy`,createdAt:new Date().toISOString()};addDraft(c);}}>Duplicate</button>
      <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
       onClick={()=>downloadJson(`${d.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')||'theme'}.json`,
        exportThemeJson(d.name,d.theme,d.sections,d.header,d.footer))}>Export</button>
      <button type="button" className={`${styles.btn} ${styles.dangerBtn}`}
       onClick={async()=>{if(await confirmDialog({title:`Delete draft “${d.name}”?`,
         description:'Removed from this device. Live theme unchanged.',
         confirmLabel:'Delete draft',danger:true})){
         saveDrafts(drafts.filter(x=>x.id!==d.id));
         setBar({msg:`Draft “${d.name}” deleted.`});}}}>Delete</button>
     </span>
    </div>)}

    <div className={styles.groupLabel}><span>Add a theme</span></div>
    <div className={styles.aiBtns} style={{marginBottom:12}}>
     <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
      onClick={()=>copyText(AI_THEME_PROMPT,'Theme AI prompt copied — give it to any AI, then paste its JSON below.')}>
      Copy AI prompt for a full theme</button>
     <button type="button" className={`${styles.btn} ${styles.btnGhost}`}
      onClick={()=>{const d:ThemeDraft={id:newId('draft'),name:'Blank theme',
        createdAt:new Date().toISOString(),
        theme:{...defaultTheme,themeName:'Blank theme',preset:'custom'},
        sections:[newSection('hero'),newSection('products'),newSection('newsletter')]};
       addDraft(d);setBar({msg:'Blank theme draft created — Preview it to start editing.'});}}>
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
    <p className={styles.hintText}>Zip imports become drafts. Liquid cannot run here.</p>
    <F label="Or paste theme JSON (from any AI)"
     hint="Saved as a draft on this device. Publish to go live.">
     <textarea className={styles.input} rows={6} value={importText}
      placeholder={'{\n  "name": "My Theme",\n  "theme": { "primary": "#111827", "accent": "#65a30d", … },\n  "sections": [ { "type": "hero", "title": "Welcome", … } ]\n}'}
      onChange={e=>{setImportText(e.target.value);if(importErr)setImportErr('');}}/></F>
    <div className={styles.aiBtns} style={{marginTop:10}}>
     <button type="button" className={`${styles.btn} ${styles.btnPublish}`}
      disabled={!importText.trim()}
      onClick={()=>importThemeData(importText,'pasted JSON')}>
      Import JSON as draft &amp; preview</button>
    </div>
   </div>
  </div>}
  {bar&&<div className={`${styles.toastBar} ${bar.err?styles.toastErr:''}`}
   role={bar.err?'alert':'status'}>{bar.msg}</div>}
 </div>;
}
