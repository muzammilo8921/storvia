'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ShopifyThemeEditor} from './shopify-theme-editor';
import {THEME_PRESETS} from '@/lib/themes';
import {themeImage} from '@/lib/theme-images';
import {defaultTheme} from '@/lib/utils';
import {currencySymbol} from '@/lib/countries';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import styles from './themes-home.module.css';

type Props=React.ComponentProps<typeof ShopifyThemeEditor>&{canManage?:boolean};
/* Wrong-type fields (name/heroTitle:{...}) crashed Themes ERROR 500
   or rendered "[object Object]" (next44 probe). Only text survives. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
/* error:{...} toasted "[object Object]" (next46 probe); 200
   {ok:false} read as success. One shape check for every call. */
const errOf=(d:any,fb:string)=>txt(d?.error)||fb;
const failed=(r:any,d:any)=>!r.ok||d?.ok===false;
type LiveDoc={theme:any;sections:any[];header:any;footer:any};

/** Themes home: sidebar list (9) → Make Live (non-live; disabled on the
 *  active one) → Customize (active only) → editor. The live document is
 *  kept in state and updated on every Make Live/publish, so Customize
 *  always opens the theme that is actually live — never the stale
 *  server props from before a Make Live (which Publish would revert to). */

/** Layout preview, not a stock photo: header / hero / product grid drawn
 *  from the preset's own colours, font, radius and header style, so the
 *  seller sees the layout they are about to Make Live. The hero art sits
 *  inside the hero block only. */
/* Sample products per preset (local art) — grey "Product 1" blocks made
   every theme look unfinished and identical in the grid. */
const SP=(img:string,name:string,price:string)=>({img:`/products/${img}.webp`,name,price});
const SAMPLE_PRODUCTS:Record<string,ReturnType<typeof SP>[]> = {
 minimal:[SP('classic-t-shirt','Classic Tee','Rs 1,499'),SP('denim-jacket','Denim Jacket','Rs 4,999'),SP('leather-wallet','Leather Wallet','Rs 2,299'),SP('smart-watch','Smart Watch','Rs 8,999')],
 bold:[SP('wireless-headphones','Bass Headphones','Rs 6,499'),SP('classic-t-shirt','Heavy Tee','Rs 1,899'),SP('yoga-mat','Training Mat','Rs 2,499'),SP('sports-bottle','Gym Bottle','Rs 1,299')],
 elegant:[SP('leather-wallet','Leather Wallet','Rs 4,299'),SP('scented-candle','Scented Candle','Rs 1,899'),SP('chocolate-box','Chocolate Box','Rs 2,499'),SP('led-table-lamp','Table Lamp','Rs 5,999')],
 fresh:[SP('organic-honey','Organic Honey','Rs 899'),SP('coffee-beans','Coffee Beans','Rs 1,499'),SP('mixed-dry-fruits','Dry Fruits','Rs 1,999'),SP('chocolate-box','Dark Chocolate','Rs 899')],
 luxe:[SP('luxury-perfume','Noir Perfume','Rs 9,999'),SP('smart-watch','Noir Watch','Rs 24,999'),SP('scented-candle','Noir Candle','Rs 3,499'),SP('leather-wallet','Leather Wallet','Rs 6,999')],
 rose:[SP('vitamin-c-serum','Vitamin C Serum','Rs 1,799'),SP('matte-lipstick','Matte Lipstick','Rs 999'),SP('hydrating-moisturiser','Moisturiser','Rs 1,499'),SP('scented-candle','Rose Candle','Rs 1,499')],
 zero:[SP('wireless-headphones','Pulse Headphones','Rs 9,999'),SP('usb-c-charger','Fast Charger','Rs 2,499'),SP('smart-watch','Pulse Watch','Rs 14,999'),SP('bluetooth-speaker','Pulse Speaker','Rs 5,499')],
 market:[SP('wireless-headphones','Headphones','Rs 3,999'),SP('classic-t-shirt','Classic Tee','Rs 999'),SP('usb-c-charger','USB-C Charger','Rs 1,299'),SP('sports-bottle','Steel Bottle','Rs 799')],
 studio:[SP('cotton-throw-blanket','Cotton Throw','Rs 2,999'),SP('led-table-lamp','Table Lamp','Rs 3,499'),SP('ceramic-vase-set','Ceramic Vases','Rs 2,499'),SP('scented-candle','Scented Candle','Rs 999')],
};
function LayoutPreview({preset,liveTheme,storeName,contentTheme,sections}:any){
 const base={...defaultTheme,...(preset?.custom?liveTheme:preset?.theme)};
 /* Seller words carry over on Make Live (hero/announcement), so the
    preview must show THEIR words in the preset's styling — it showed
    the generic "Welcome to our store" + default announcement even
    after the seller had customised both. Draft preview passes the
    draft's own theme as contentTheme. */
 const c=contentTheme||liveTheme||{};
 /* Seller's own uploaded hero carries over on Make Live (activatePreset
    keeps it), so the preview must show it too — it showed preset art,
    and the seller could not tell their photo would stay. Preset art
    from the old theme does NOT carry over, so only a custom upload
    (not a preset/default image) overlays the new preset. */
 const customHero=typeof c.heroImage==='string'&&c.heroImage
  &&!THEME_PRESETS.some((x:any)=>x.theme?.heroImage===c.heroImage)
  &&!c.heroImage.startsWith('/themes/')?c.heroImage:null;
 /* Hero words exactly as shoppers get them (hero-section.tsx): the
    seller's hero section title/text/button win, and the platform
    English defaults render Roman on the store — the preview used to
    invent "Shop now" + English defaults the store never shows. */
 const heroSec=(Array.isArray(sections)?sections:[]).find((x:any)=>x?.type==='hero');
 const rawTitle=(txt(heroSec?.title)&&heroSec.title!=='Hero')?txt(heroSec.title):(txt(c.heroTitle)||txt(base.heroTitle));
 /* Cleared hero text ('') stays cleared, as on the storefront —
    || base.heroText invented the default line in the preview. */
 const rawText=txt(heroSec?.text)||txt(c.heroText??base.heroText);
 const rawBtn=txt(heroSec?.settings?.buttonText).trim();
 const heroCta=!rawBtn||rawBtn==='Shop now'?'Abhi shopping karein':rawBtn;
 const t={...base,
  heroTitle:!rawTitle||rawTitle==='Welcome'||rawTitle==='Welcome to our store'
   ?'Hamari dukaan mein khush aamdeed':rawTitle,
  heroText:rawText==='Quality products, honest prices.'
   ||rawText==='Quality products, honest prices, fast delivery.'
   ?'Achhi cheezein, sahi qeematein, tez delivery.':rawText,
  ...(customHero?{heroImage:customHero}:{}),
  announcement:(typeof c.announcement==='string'||Array.isArray(c.announcement))?c.announcement:base.announcement,
  announcementOn:c.announcementOn??base.announcementOn};
 /* Sample prices in the seller's currency, not always Rs. */
 /* currency:{...} printed "[object Object] 1,499" sample prices. */
 const cur=currencySymbol(typeof c.currency==='string'&&c.currency?c.currency
  :typeof liveTheme?.currency==='string'&&liveTheme.currency?liveTheme.currency:'Rs');
 const dark=t.headerStyle==='dark',centered=t.headerStyle==='centered';
 /* Preview CTA text was always white: on Bold yellow / Pulse lime /
    Luxe gold accents "Shop now" was near-invisible, so those themes
    looked broken in the preview though Make Live sets dark button
    text for them. Pick by accent luminance, like the real button. */
 const lum=(hex:string)=>{const m=/^#([0-9a-f]{6})$/i.exec(String(hex||''));
  if(!m)return 0;const n=parseInt(m[1],16);
  return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255;};
 const ctaFg=(lum(t.accent)>0.6
  ||['bold','zero','fresh'].includes(preset?.key))?'#111111':'#ffffff';
 /* Announcement exactly as shoppers get it (announcement-bar.tsx):
    first NON-EMPTY |/newline message, array joined, exact platform
    default in Roman. The preview took split()[0] raw, so
    " | Free delivery…" rendered a blank bar and the default read
    English — neither is what the store shows. */
 const annRaw=Array.isArray(t.announcement)
  ?t.announcement.filter((x:any)=>typeof x==='string').join(' | ')
  :typeof t.announcement==='string'?t.announcement:'';
 const annFirst=annRaw.split(/[|\n]/).map((s:string)=>s.trim()).filter(Boolean)[0]||'';
 const annMsg=annFirst==='Free delivery on orders over Rs 5,000'
  ?'Rs 5,000 se baray order par delivery muft':annFirst;
 const radius=typeof t.radius==='boolean'||t.radius==null||!Number.isFinite(Number(t.radius))?14:Math.min(Math.max(Number(t.radius),0),34);
 /* Object colours/font reached styles raw (owner preview already
    sanitizes; seller preview did not — next47 corrupt probe). */
 const hex=(v:any,fb:string)=>/^#[0-9a-fA-F]{6}$/.test(String(v||''))?v:fb;
 t.background=hex(t.background,'#ffffff');t.text=hex(t.text,'#111111');
 t.primary=hex(t.primary,'#111827');t.accent=hex(t.accent,'#0058a3');
 if(typeof t.font!=='string'||!t.font)t.font='Inter, system-ui, sans-serif';
 if(typeof t.announcementBg!=='string')t.announcementBg=undefined;
 if(typeof t.announcementFg!=='string')t.announcementFg=undefined;
 const headBg=dark?t.primary:t.background,headFg=dark?'#fff':t.text;
 /* Draft preset " Bold " previewed as Minimal (key never matched
    a sample/chip set) — trim/case-normalise like the Live key. */
 const key=preset?.custom?'custom':(typeof preset?.key==='string'&&preset.key.trim()?preset.key.trim().toLowerCase():'minimal');
 const chips:Record<string,string[]>={minimal:['New','Women','Men'],bold:['Drops','Shoes','Sale'],
  elegant:['Bags','Perfume','Gifts'],fresh:['Fruit','Veg','Bakery'],luxe:['Perfume','Watches','Leather'],
  rose:['Skincare','Makeup','Bath'],zero:['Audio','Wearables','Gaming'],
  market:['Deals','Phones','Home','Grocery'],studio:['Living','Bedroom','Lighting']};
 return <div className={styles.layout} data-preset={key} role="img"
  aria-label={`${txt(preset?.name,'Theme')} layout preview — header, hero and product grid`}
  style={{background:t.background,color:t.text,fontFamily:t.font}}>
  {/* announcementOn:"FALSE" still showed the bar (next49 probe). */}
  {!(t.announcementOn===false||t.announcementOn===0||(typeof t.announcementOn==='string'&&['false','0'].includes(t.announcementOn.trim().toLowerCase())))&&annMsg&&<div className={styles.layoutAnn} style={{background:t.announcementBg||t.primary,color:t.announcementFg||'#fff'}}>{annMsg}</div>}
  <div className={styles.layoutHead} style={{background:headBg,color:headFg,
   justifyContent:centered?'center':'space-between',textAlign:centered?'center':'left'}}>
   <b>{txt(storeName,'Your store')||'Your store'}</b>
   {key==='market'&&<span className={styles.layoutSearch}>Search products…</span>}
   {!centered&&<span className={styles.layoutNav}>Home&nbsp;&nbsp;Shop&nbsp;&nbsp;Blog&nbsp;&nbsp;Track&nbsp;&nbsp;Account&nbsp;&nbsp;Cart</span>}
  </div>
  {centered&&<div className={styles.layoutNavRow} style={{background:headBg,color:headFg}}>Home&nbsp;&nbsp;·&nbsp;&nbsp;Shop&nbsp;&nbsp;·&nbsp;&nbsp;Blog&nbsp;&nbsp;·&nbsp;&nbsp;Track&nbsp;&nbsp;·&nbsp;&nbsp;Account&nbsp;&nbsp;·&nbsp;&nbsp;Cart</div>}
  <div className={styles.layoutHero}>
   <div className={styles.layoutHeroText}>
    {/* No preset-style eyebrow ("Streetwear · neo-brutalist"): it
        looked like storefront text, but Make Live never puts it on
        the store — the seller's own hero eyebrow (a section setting)
        is what shoppers see. Preview must not invent live words. */}
    <strong>{t.heroTitle||'Hamari dukaan mein khush aamdeed'}</strong>
    {/* Cleared hero text stays cleared, as on the storefront — the
        preview invented the English default line shoppers never see. */}
    {t.heroText?<span>{t.heroText}</span>:null}
    <span className={styles.layoutCta} style={{background:t.accent,color:ctaFg,borderRadius:radius}}>{heroCta}</span>
   </div>
   <img src={txt(t.heroImage)||themeImage(preset?.key).src} alt="" loading="lazy"
    style={{borderRadius:radius}}/>
  </div>
  {key!=='studio'&&<div className={styles.layoutChips}>{(chips[key]||chips.minimal).map(c=><span key={c}>{c}</span>)}</div>}
  <div className={styles.layoutGridTitle}>{key==='market'?'Deal of the day':key==='studio'?'Featured':key==='bold'?'Latest drop':'New arrivals'}</div>
  <div className={styles.layoutGrid}>
   {(SAMPLE_PRODUCTS[key]||SAMPLE_PRODUCTS.minimal).map((p,i)=><div key={p.name} className={styles.layoutCard}
     style={{borderRadius:radius,borderColor:t.accent+'55'}}>
    <span className={styles.layoutCardArt} style={{borderRadius:Math.max(radius-4,0)}}>
     <img src={p.img} alt="" loading="lazy"/>
     {(key==='market'||key==='bold')&&<em className={styles.layoutBadge}>-{20+(i+1)*4}%</em>}</span>
    <b>{p.name}</b><span className={styles.layoutPrice} style={{color:t.accent}}>{p.price.replace(/^Rs /,cur+' ')}</span>
   </div>)}
  </div>
 </div>;
}
function LayoutThumb({preset,liveTheme}:any){
 const t={...defaultTheme,...(preset?.custom?liveTheme:preset?.theme)};
 const hex=(v:any,fb:string)=>/^#[0-9a-fA-F]{6}$/.test(String(v||''))?v:fb;
 t.background=hex(t.background,'#ffffff');t.primary=hex(t.primary,'#111827');
 t.accent=hex(t.accent,'#0058a3');
 return <span className={styles.thumb} data-preset={preset?.custom?'custom':(preset?.key||'minimal')} aria-hidden="true" style={{background:t.background}}>
  <span style={{background:t.headerStyle==='dark'?t.primary:t.accent}}/>
  <span style={{background:`linear-gradient(90deg,${t.accent}66 55%,${t.primary}33 55%)`}}/>
  <span className={styles.thumbGrid}><i style={{background:t.accent+'55'}}/><i style={{background:t.accent+'55'}}/><i style={{background:t.accent+'55'}}/></span>
 </span>;
}


/* Missing/bogus saved dates rendered "Invalid Date" in the draft
   rows and every aria-label; same-minute same-name drafts had
   identical labels (minute precision). Visible stays minute-short;
   aria carries seconds; unknown dates say so. */
/* updatedAt:true rendered "Saved Jan 1, 1970" (next47 probe). */
const savedDate=(v:any)=>{if(v==null||v===''||typeof v==='boolean'||typeof v==='object')return null;
 const d=new Date(v);return isNaN(d.getTime())||d.getUTCFullYear()<2000
  ||d.getTime()>Date.now()+366*86400_000?null:d;}; /* 9999 draft/backup dates printed as fact (next49) */
const fmtSaved=(v:any)=>{const d=savedDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{dateStyle:'medium',timeStyle:'short'});};
const fmtSavedAria=(v:any)=>{const d=savedDate(v);
 return !d?'date unknown'
  :d.toLocaleString([],{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});};

export function ThemesHome(props:Props){
 const router=useRouter();const confirmDialog=useConfirm();
 /* busy is set only after the confirm, so a double-tap on Make Live /
    Delete queued two dialogs; confirming both ran it twice (second
    Make Live on the now-Live theme, delete on a gone draft). */
 const confirmingRef=useRef(false);
 const confirmOnce=async(opts:any)=>{if(confirmingRef.current)return false;
  confirmingRef.current=true;
  try{return await confirmDialog(opts)}finally{confirmingRef.current=false}};
 /* canManage "false" (string) is truthy: view-only staff saw
    Import/Make Live/Delete (next45 probe). Only true manages;
    omitted keeps the old manage default. */
 /* " TRUE "/1/'1' read as view-only though managing was granted
    (next50 probe: Customize/Make Live vanished). */
 const canManage=(props as any).canManage==null?true
  :(props as any).canManage===true||(props as any).canManage===1
  ||(typeof (props as any).canManage==='string'
   &&['true','1'].includes((props as any).canManage.trim().toLowerCase()));
 /* A null preset entry crashed the whole page on p.key (next43
    probe, ERROR 500) — drop non-object entries, keep real ones. */
 /* Duplicate preset keys rendered TWO "Live now" rows for one
    live theme (next45 probe) — first entry per key wins. */
 const seenKeys=new Set<string>();
 /* A second preset keyed "Studio" (case variant) rendered TWO
    Studio rows, the copy offering Make Live on the already-Live
    theme (next49 probe) — dedupe trimmed/lowercased, keep the
    first entry's exact key. */
 const cleanPresets=(Array.isArray(props.presets)?props.presets:[])
  .filter((p:any)=>p&&typeof p==='object'&&typeof p.key==='string'&&p.key.trim()
   &&!seenKeys.has(p.key.trim().toLowerCase())&&!!seenKeys.add(p.key.trim().toLowerCase()))
  .map((p:any)=>({...p,key:p.key.trim(),name:txt(p.name).trim()?txt(p.name):p.key.trim(),desc:txt(p.desc)}));
 const presets=cleanPresets.length?cleanPresets:THEME_PRESETS;
 /* A list arriving as a non-array crashed the page on .find/.map
    (drafts {} = ERROR 500, next42 probe). Normalise every list. */
 /* Null draft/backup entries crashed on d.id/snap.id the same way. */
 /* Duplicate draft/backup ids rendered two rows acting on one
    draft (next47 probe) — first per id wins, like presets. */
 const arrOf=(v:any)=>{const seen=new Set<string>();
  /* Ids normalised to text: a draft selected as id 5 vanished from
     preview when a refresh returned the same draft as id "5". */
  return Array.isArray(v)?v.filter((x:any)=>x&&typeof x==='object'
   &&(typeof x.id==='string'||typeof x.id==='number')&&String(x.id)
   &&!seen.has(String(x.id))&&!!seen.add(String(x.id)))
   .map((x:any)=>({...x,id:String(x.id)})):[];};
 const normLib=(l:any)=>l?{...l,drafts:arrOf(l.drafts),snapshots:arrOf(l.snapshots)}:l;
 const [view,setView]=useState<'list'|'editor'>('list');
 const [live,setLive]=useState<LiveDoc>({theme:props.initialTheme,
  sections:props.initialSections,header:props.initialHeader,footer:props.initialFooter});
 const [library,setLibrary]=useState<any>(normLib(props.initialLibrary)||null);
 const [editorKey,setEditorKey]=useState(0);
 /* preset:" Studio " (spaces/case from stored JSON) showed TWO
    Studio rows — a custom "Live now" one plus the real Studio with
    Make Live on the already-Live theme (next48 probe). Trim, and
    match a known preset key case-insensitively; custom keys keep
    their exact spelling. */
 const rawPreset=typeof live.theme?.preset==='string'?live.theme.preset.trim():'';
 const activeKey:string=presets.find((p:any)=>p.key.toLowerCase()===rawPreset.toLowerCase())?.key||rawPreset;
 const [selected,setSelected]=useState<string>(activeKey||presets[0]?.key||'');
 const [drafts,setDrafts]=useState<any[]>(arrOf(props.initialLibrary?.drafts));
 const [busy,setBusy]=useState('');const [pw,setPw]=useState('');const [showPw,setShowPw]=useState(false);
 const [err,setErr]=useState('');
 const [selDraftId,setSelDraftId]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const pwRef=useRef<HTMLInputElement>(null);
 const mainRef=useRef<HTMLElement>(null);const sideRef=useRef<HTMLElement>(null);
 /* Every scroll here was smooth even for reduced-motion sellers
    (the editor's reveal already checks). One helper for all. */
 const scrollBehavior=():ScrollBehavior=>typeof window!=='undefined'
  &&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 /* Mobile: the list sits BELOW the preview, so tapping a theme changed
    only the highlight — the preview it selected was off-screen above.
    Take the seller to the preview they just picked. Desktop already
    shows both side by side, so no scroll there. */
 function selectTheme(key:string){
  /* A stale alert (copy-link URL, already-Live, failed Make Live)
     stayed pinned above every theme picked afterwards, reading as
     if it belonged to the new selection. */
  setErr('');
  setSelected(key);setSelDraftId('');
  if(typeof window!=='undefined'&&window.innerWidth<=820)
   requestAnimationFrame(()=>mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'}));
 }
 /* Draft rows used to be dead text: tapping a draft did nothing, so the
    only way to see it was Make Live blind or copy a preview link.
    Tapping now previews it in the main pane (still not Live). */
 function selectDraft(d:any){
  setErr('');
  setSelDraftId(d.id);
  if(typeof window!=='undefined'&&window.innerWidth<=820)
   requestAnimationFrame(()=>mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'}));
 }
 /* Mobile: password sits below the preview, so a missing-password
    Make Live must take the seller to the field, not just error above. */
 function needPw(action='Make Live'){setErr(`Enter your password to ${action} — we took you to the field. Then tap ${action} again.`);toast.error(`Enter your password to ${action}.`);pwRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'center'});setTimeout(()=>pwRef.current?.focus({preventScroll:true}),350);}
 /* Active theme may be custom/imported or owner-disabled, so it is not in
    the picker list: still show it (first) with its Customize button. */
 const activeEntry=activeKey&&!presets.some((p:any)=>p.key===activeKey)
  ?{key:activeKey,name:txt(live.theme?.themeName).trim()?txt(live.theme.themeName):'Current theme',
    desc:'Live — shoppers see this',theme:live.theme,custom:true}:null;
 /* Live first at every width — the seller's current theme must not sit
    last (Studio) below the fold; the rest keep picker order. */
 const base=activeEntry?[activeEntry,...presets]:presets;
 const list=[...base].sort((a:any,b:any)=>
  (b.key===activeKey?1:0)-(a.key===activeKey?1:0));
 const sel=list.find((p:any)=>p.key===selected)
  ||list.find((p:any)=>p.key===activeKey)||list[0];
 const selDraft=drafts.find((d:any)=>d.id===selDraftId)||null;
 /* Whitespace-only draft/backup names rendered as blank rows and
    a nameless Make Live; same-name drafts saved the same SECOND
    still had identical visible rows + aria-labels (seconds were
    the last distinguisher). Fallback name + copy number only
    when name AND timestamp collide. */
 const nameOf=(n:any,fb:string)=>txt(n).trim()?txt(n):fb;
 const draftName=(d:any)=>nameOf(d?.name,'Untitled draft');
 const copyTag=(list:any[],item:any,dateOf:(x:any)=>any)=>{
  const same=list.filter((x:any)=>nameOf(x.name,'')===nameOf(item.name,'')
   &&String(dateOf(x)||'')===String(dateOf(item)||''));
  /* Duplicate ids both read "copy 1" (findIndex by id) — index
     by identity so same-name/same-second rows stay distinct. */
  return same.length>1?`, copy ${same.indexOf(item)+1}`:'';};
 const draftTag=(d:any)=>copyTag(drafts,d,(x:any)=>x.updatedAt||x.createdAt);
 const backupTag=(snap:any)=>copyTag(library?.snapshots||[],snap,(x:any)=>x.createdAt);

 async function refreshLibrary(){
  const lib=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes`)
   .then(x=>x.ok?x.json():null).catch(()=>null);
  /* 200 {ok:false} wiped Drafts/Backups silently and counted as a
     good refresh, so refreshOrWarn never warned (next47 probe). */
  if(!lib||typeof lib!=='object'||Array.isArray(lib)||lib.ok===false
   ||!Array.isArray(lib.drafts))return null;
  const n=normLib(lib);setLibrary(n);setDrafts(n.drafts);
  return lib;
 }
 /* A failed refresh after a successful Make Live/Delete/Restore/
    Import left the stale Drafts/Backups list tappable with no
    warning — the just-Live theme still read as a draft, a deleted
    draft could be deleted again. Say the list may be out of date
    (owner-billing got the same guard in next38). */
 async function refreshOrWarn(){
  const lib=await refreshLibrary();
  if(!lib){const m='Done — but the Drafts/Backups list could not refresh and may be out of date. Reload this page before acting on a draft or backup.';
   setErr(m);toast.warning(m);}
  return lib;
 }
 function applyLive(payload:any):boolean{
  /* Publish answered payload.theme:"corrupt" — Customize vanished
     (0 buttons) under a success toast (next47 probe). Only a real
     theme object with a preset may replace the Live document. */
  const thRaw=payload?.theme;
  if(!thRaw||typeof thRaw!=='object'||Array.isArray(thRaw)
   ||typeof thRaw.preset!=='string'||!thRaw.preset.trim())return false;
  const presetKey=presets.find((p:any)=>p.key.toLowerCase()===thRaw.preset.trim().toLowerCase())?.key
   ||thRaw.preset.trim();
  const th={...thRaw,preset:presetKey};
  setLive({theme:th,sections:Array.isArray(payload.sections)?payload.sections:live.sections,
   header:payload.header&&typeof payload.header==='object'&&!Array.isArray(payload.header)?payload.header:live.header,
   footer:payload.footer&&typeof payload.footer==='object'&&!Array.isArray(payload.footer)?payload.footer:live.footer});
  setSelected(presetKey);setSelDraftId('');
  return true;
 }
 async function publishDraftId(id:string){
  const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${id}/publish`,
   {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:pw})});
  const d=await r.json().catch(()=>({}));
  if(failed(r,d))throw new Error(errOf(d,'Make Live failed.'));
  setPw('');setShowPw(false);return d;
 }
 async function activatePreset(p:any){
  if(busy||!canManage||p.key===activeKey)return;
  if(!pw){needPw();return;}
  if(!await confirmOnce({title:`Make ${p.name} Live?`,
   description:'Shoppers will see this theme right away. Your sections stay, and a backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Make Live'}))return;
  setBusy(p.key);setErr('');
  try{
   /* Start from the preset, NOT {...live.theme,...p.theme}: custom
      colours/fonts/radius/header style from the previous theme used to
      leak into the new one, so Make Live looked half-old. Only seller
      CONTENT carries over (words, currency, announcement, uploaded hero);
      every styling field comes from the preset/defaults. */
   const sellerHero=live.theme?.heroImage
    &&!list.some((x:any)=>x.theme?.heroImage===live.theme.heroImage)
    &&!String(live.theme.heroImage).startsWith('/themes/')
    ?live.theme.heroImage:null;
   const payload={theme:{...defaultTheme,...p.theme,themeName:p.name,
     themeVersion:p.version||1,preset:p.key,
     headingFont:p.theme?.font||defaultTheme.headingFont,
     buttonText:['bold','zero','fresh'].includes(p.key)?'#111111':'#ffffff',
     currency:live.theme?.currency||defaultTheme.currency,
     /* ?? not ||: a seller who cleared the announcement text (bar on,
        message blank — preview correctly shows no bar) got the default
        "Free delivery…" message resurrected on their store by Make
        Live. Blank is a choice; only a missing value defaults. */
     announcement:live.theme?.announcement??defaultTheme.announcement,
     announcementOn:live.theme?.announcementOn,
     announcementLink:live.theme?.announcementLink,
     /* ?? not ||: cleared hero words must not resurrect on Make Live. */
     heroTitle:live.theme?.heroTitle??defaultTheme.heroTitle,
     heroText:live.theme?.heroText??defaultTheme.heroText,
     ...(sellerHero?{heroImage:sellerHero}:{})},
    sections:live.sections,header:live.header,footer:live.footer};
   /* Orphan-draft guard: a failed Make Live (e.g. wrong password) used
      to leave a fresh draft behind on every retry until the 20-draft
      cap blocked Make Live entirely. Reuse the leftover draft for this
      preset (refresh its payload first) instead of creating another. */
   /* Only reuse a draft that IS that leftover: a seller draft
      renamed to the preset name ("Bold") with their own sections
      matched name+preset, and the PATCH below overwrote their
      edits with the fresh preset payload. The leftover carries
      the Live sections/header/footer it was created with. */
   const orphan=drafts.find((d:any)=>d.name===p.name
    &&d.payload?.theme?.preset===p.key
    &&d.payload?.theme?.themeName===p.name
    &&JSON.stringify(d.payload?.sections||[])===JSON.stringify(live.sections||[])
    &&JSON.stringify(d.payload?.header||{})===JSON.stringify(live.header||{})
    &&JSON.stringify(d.payload?.footer||{})===JSON.stringify(live.footer||{}));
   let draftId:string;
   if(orphan){
    const pr=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${orphan.id}`,
     {method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({payload,baseVersion:orphan.version})});
    const pd=await pr.json().catch(()=>({}));
    if(failed(pr,pd))throw new Error(errOf(pd,'Make Live failed.'));
    draftId=orphan.id;
   }else{
    const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes`,{method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({name:p.name,payload})});
    const d=await r.json().catch(()=>({}));
    if(failed(r,d))throw new Error(errOf(d,'Make Live failed.'));
    /* 200 {} crashed on d.theme.id — "Cannot read properties of
       undefined" was the seller-facing error (next46 probe). */
    if(!(typeof d.theme?.id==='string'||typeof d.theme?.id==='number')||!String(d.theme.id))
     throw new Error('Make Live could not be confirmed — your Live theme is unchanged. Try again.');
    draftId=String(d.theme.id);
   }
   const pub=await publishDraftId(draftId);
   const applied=applyLive(pub.theme?.payload||payload);
   await refreshOrWarn(); // previous live is now a draft in the list
   if(!applied){const m=`${p.name} was made Live, but this page could not confirm it — reload before customizing.`;
    setErr(m);toast.warning(m);}
   else toast.success(`${p.name} is now Live — shoppers see it.`);
   focusCustomize();
   router.refresh();
  }catch(e:any){await refreshLibrary();
   const msg=(e?.message||'Make Live failed.')
    +' Live theme unchanged — any draft left behind is under Drafts below; retrying reuses it, or delete it there.';
   setErr(msg);toast.error(e?.message||'Make Live failed.')}
  finally{setBusy('')}
 }
 async function deleteDraft(d:any){
  if(busy||!canManage)return;
  if(!pw){needPw('Delete');return;}
  if(!await confirmOnce({title:`Delete Draft “${draftName(d)}”?`,
   description:'Removed from your account. Your Live theme is unchanged.',
   confirmLabel:'Delete draft',danger:true}))return;
  setBusy('delete-'+d.id);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${d.id}`,
    {method:'DELETE',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({password:pw})});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Could not delete that draft.'));
   setPw('');setShowPw(false);await refreshOrWarn();
   /* Deleting the draft being previewed silently swapped the main
      pane to whatever preset was selected before it — land on Live. */
   if(selDraftId===d.id){setSelDraftId('');if(activeKey)setSelected(activeKey);}
   toast.success(`Draft “${draftName(d)}” deleted. Live theme unchanged.`);
   focusCustomize();
  }catch(e:any){await refreshLibrary();
   setErr(e?.message||'Could not delete that draft.');
   toast.error(e?.message||'Could not delete that draft.')}
  finally{setBusy('')}
 }
 async function activateDraft(d:any){
  if(busy||!canManage)return;
  if(!pw){needPw();return;}
  if(!await confirmOnce({title:`Make “${draftName(d)}” Live?`,
   description:'Shoppers will see this draft right away. A backup of the current Live theme is saved first — you can restore it from Backups.',
   confirmLabel:'Make Live'}))return;
  setBusy(d.id);setErr('');
  try{
   const pub=await publishDraftId(d.id);
   const applied=applyLive(pub.theme?.payload||d.payload);
   await refreshOrWarn();
   if(!applied){const m=`“${draftName(d)}” was made Live, but this page could not confirm it — reload before customizing.`;
    setErr(m);toast.warning(m);}
   else toast.success(`“${draftName(d)}” is now Live — shoppers see it.`);
   focusCustomize();
   router.refresh();
  }catch(e:any){setErr(e?.message||'Make Live failed.');toast.error(e?.message||'Make Live failed.')}
  finally{setBusy('')}
 }
 const previewingRef=useRef(false);
 async function previewDraft(d:any){
  /* busy is state: a same-tick double-tap ran this twice and minted
     two preview links (confirm-guarded actions already ref-guard). */
  if(busy||!canManage||previewingRef.current)return;
  previewingRef.current=true;
  setBusy('preview-'+d.id);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/${d.id}/preview-link`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Preview link failed.'));
   /* Ok with no url copied "…undefined"; url:{...} copied
      "…[object Object]" and claimed success (next46 probe). */
   if(typeof data.url!=='string'||!/^\/(?![\/\\])/.test(data.url))
    throw new Error('Preview link failed — no link came back. Try again.');
   const url=window.location.origin+data.url;
   try{await navigator.clipboard.writeText(url);
    toast.success('Preview link copied — anyone with it can view this draft for 7 days. Shoppers still see the Live theme.');}
   catch{setErr('Copy this preview link: '+url);
    /* err renders at the top of the preview pane — on a phone the
       draft row tapped is far below it, so the link looked lost. */
    toast.error('Copy failed — the preview link is at the top of the preview.');
    mainRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'});}
  }catch(e:any){setErr(e?.message||'Preview link failed.');toast.error(e?.message||'Preview link failed.')}
  finally{setBusy('');previewingRef.current=false;}
 }
 async function restoreBackup(snap:any){
  if(busy||!canManage)return;
  if(!await confirmOnce({title:`Restore “${nameOf(snap.name,'Backup')}”?`,
   description:'It comes back as a draft. Your Live theme does not change until you Make the draft Live.',
   confirmLabel:'Restore as draft'}))return;
  setBusy('restore-'+snap.id);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/themes/snapshots/${snap.id}/restore`,{method:'POST'});
   const data=await r.json().catch(()=>({}));
   if(failed(r,data))throw new Error(errOf(data,'Restore failed.'));
   /* 200 {ok:true} with no restored draft read "Backup restored"
      over an unchanged list (next49 probe; editor restore got
      this guard in next48, Themes home did not). */
   if(!data.theme||typeof data.theme!=='object'||Array.isArray(data.theme)
    ||!(typeof data.theme.id==='string'||typeof data.theme.id==='number')||!String(data.theme.id))
    throw new Error('Restore could not be confirmed — check Drafts below before restoring again. Your Live theme is unchanged.');
   await refreshOrWarn();
   toast.success('Backup restored as a draft — preview it, then Make Live. Live theme unchanged.');
   setTimeout(()=>document.getElementById('themes-drafts')
    ?.scrollIntoView({behavior:scrollBehavior(),block:'start'}),350);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Restore failed.');toast.error(e?.message||'Restore failed.')}
  finally{setBusy('')}
 }
 async function importZip(file:File){
  if(!canManage||busy)return; // picker opened before a Make Live started
  if(!/\.zip$/i.test(file.name)){setErr('Upload a .zip file.');toast.error('Upload a .zip file.');return}
  if(!file.size){setErr('That .zip file is empty — pick the theme zip again.');toast.error('That .zip file is empty — pick the theme zip again.');return}
  if(file.size>25*1024*1024){setErr('Theme zip is too large (max 25 MB).');toast.error('Theme zip is too large (max 25 MB).');return}
  setBusy('import');setErr('');
  try{
   const fd=new FormData();fd.append('file',file);
   const r=await fetch(`/api/dashboard/${encodeURIComponent(props.slug)}/theme-import`,{method:'POST',body:fd});
   const d=await r.json().catch(()=>({}));
   if(failed(r,d))throw new Error(errOf(d,'Import failed.'));
   /* 200 {ok:true} with no imported theme read "Theme imported"
      though no draft arrived (next49 probe). */
   if(!(typeof d.themeName==='string'&&d.themeName.trim())
    &&!(d.storviaTheme&&typeof d.storviaTheme==='object'))
    throw new Error('Import could not be confirmed — check Drafts below before importing again. Your Live theme is unchanged.');
   toast.success('Theme imported as a draft — shoppers still see the Live theme. Preview it, then Make Live.');
   await refreshOrWarn();
   /* The new draft lands below 9 themes, off-screen: take the seller
      to it instead of leaving them hunting for what they imported. */
   setTimeout(()=>document.getElementById('themes-drafts')
    ?.scrollIntoView({behavior:scrollBehavior(),block:'start'}),350);
   router.refresh();
  }catch(e:any){setErr(e?.message||'Import failed.');
   /* err renders in the main pane, which may be off-screen from the
      sidebar Import button on a phone — toast where the tap was. */
   toast.error(e?.message||'Import failed.')}
  finally{setBusy('')}
 }
 /* Make Live / Delete unmount the tapped button (the theme becomes
    Live, the draft row goes), so keyboard focus fell to <body> and
    the next Tab restarted from the page top. Land on Customize —
    the one action that is always there afterwards. */
 const focusCustomize=()=>setTimeout(()=>{
  [...document.querySelectorAll<HTMLButtonElement>('button')]
   .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
    &&b.getBoundingClientRect().width>0)?.focus();
 },80);
 function openEditor(){
  if(!canManage||busy)return;
  setEditorKey(k=>k+1); // fresh editor on the current live document
  setView('editor');
 }
 /* Returning from the editor unmounted the Customize button that
    opened it, so keyboard focus fell to <body> at the top of the
    page. Land back on the (one visible) Customize button. */
 function closeEditor(){
  setView('list');
  setTimeout(()=>{
   [...document.querySelectorAll<HTMLButtonElement>('button')]
    .find(b=>b.getAttribute('aria-label')?.startsWith('Customize ')
     &&b.getBoundingClientRect().width>0)?.focus();
  },50);
 }

 /* The editor is a fixed fullscreen takeover: a bar above it here was
    hidden underneath (yet still keyboard-focusable) and its ← Themes
    button unreachable. The editor's own back arrow returns via onBack
    after its unsaved-draft check. Customize opens only for the active
    theme (actions() below); drafts get Make Live only. */
 if(view==='editor')return <ShopifyThemeEditor key={editorKey} {...props}
   onBack={closeEditor}
   initialTheme={live.theme} initialSections={live.sections}
   initialHeader={live.header} initialFooter={live.footer}
   initialLibrary={library}
   onPublished={(payload:any)=>{applyLive(payload);refreshLibrary();}}/>;

 const actions=(p:any,big=false)=>{
  const isActive=p.key===activeKey;
  return <>
   {/* View-only staff: no disabled Make Live buttons to tap at — the
       owner/admin note in the main pane says why. */}
   {!isActive&&canManage&&<button type="button" className={big?styles.activateBig:styles.activate}
      disabled={!!busy||!canManage}
      /* Named, not nine identical "Make Live" buttons: with a draft
         present the count is 8 presets + 1 draft = 9, and neither a
         screen reader nor an audit could tell which was which. */
      aria-label={big?`Make ${p.name} Live from preview`:`Make ${p.name} Live`}
      title={`Make ${p.name} Live on your store`}
      onClick={()=>activatePreset(p)}>
      {busy===p.key?'Making Live…':'Make Live'}</button>}
   {/* Customize only on the Live theme — in the sidebar row AND as the
       big preview button. When the Live theme is the selected one, CSS
       hides its sidebar copy (.item.sel) so exactly one shows; when
       another theme is selected, the Live row keeps Customize so the
       seller never has to re-select Live just to edit it. */}
   {isActive&&canManage&&<button type="button" disabled={!!busy}
    aria-label={`Customize ${p.name}, the Live theme`}
    className={big?styles.customizeBig:styles.customize}
    /* While a Make Live/delete/import is in flight the Live document
       is about to change: opening the editor then loaded the OLD live
       theme, and publishing from it could revert the new one. */
    title={busy?'Wait for the current change to finish':'Edit the Live theme — sections, colours, text'}
    onClick={openEditor}>{busy&&big?'Wait…':'Customize'}</button>}
  </>;
 };

 return <div className={styles.wrap}>
  <aside ref={sideRef} className={styles.side} aria-label="Themes">
   <div className={styles.sideHead}><h2>Themes</h2>
    {canManage&&<><button type="button" className={styles.importBtn} disabled={!!busy}
     title="Import a theme .zip — it arrives as a Draft, shoppers keep seeing the Live theme"
     onClick={()=>fileRef.current?.click()}>{busy==='import'?'Importing…':'Import theme (.zip)'}</button>
    <input ref={fileRef} type="file" accept=".zip" hidden aria-label="Import theme zip"
     onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)importZip(f)}}/></>}
   </div>
   {/* Steps only for who can do them: view-only staff read
       "Make a theme Live" with no Make Live button anywhere. */}
   {canManage&&<p className={styles.note} style={{margin:'0 4px 8px'}}>
    <b>1.</b> Make a theme Live &nbsp;·&nbsp; <b>2.</b> Customize the Live one</p>}
   <nav className={styles.list}>
    {list.map((p:any)=>{
     const isActive=p.key===activeKey;
     return <div key={p.key} className={styles.item+(sel?.key===p.key&&!selDraft?' '+styles.sel:'')+(isActive?' '+styles.isActive:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={sel?.key===p.key&&!selDraft}
       onClick={()=>selectTheme(p.key)}>
       <LayoutThumb preset={p} liveTheme={live.theme}/>
       <span className={styles.itemText}><b>{p.name}</b>
        {isActive?<span className={styles.activePill}>● Live now</span>
         :<span className={styles.desc}>{p.desc}</span>}</span>
      </button>
      {actions(p)}
     </div>})}
    {drafts.length>0&&<><div id="themes-drafts" className={styles.group+' '+styles.groupDraft}>Drafts — shoppers do not see these</div>
     {drafts.map((d:any,di:number)=><div key={String(d.id)+'-'+di} className={styles.item+' '+styles.draftItem+(selDraft?.id===d.id?' '+styles.sel:'')}>
      <button type="button" className={styles.itemMain} aria-pressed={selDraft?.id===d.id}
       aria-label={`Preview draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
       title="Preview this draft here — shoppers still see the Live theme"
       onClick={()=>selectDraft(d)}><span className={styles.draftIcon}>◐</span>
       <span className={styles.itemText}><b>{draftName(d)}</b><span className={styles.desc}>{(d.updatedAt||d.createdAt)?'Saved '+fmtSaved(d.updatedAt||d.createdAt):'Draft'}{draftTag(d)} · tap to preview</span></span></button>
      {canManage&&<span className={styles.rowBtns}>
       {/* Make Live first + filled: it is the draft's main action;
           copy/delete are secondary and read that way now. */}
       <button type="button" className={styles.activate+' '+styles.activatePrimary} disabled={!!busy||!canManage}
        aria-label={`Make draft ${draftName(d)} Live, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`} title={`Make draft “${draftName(d)}” Live on your store`}
        onClick={()=>activateDraft(d)}>{busy===d.id?'Making Live…':'Make Live'}</button>
       <button type="button" className={styles.previewBtn} disabled={!!busy||!canManage}
        aria-label={`Copy preview link for draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
        title="Copy a preview link for this draft (works 7 days) — it does not open here"
        onClick={()=>previewDraft(d)}>{busy==='preview-'+d.id?'Copying…':'Copy preview link'}</button>
       <button type="button" className={styles.deleteBtn} disabled={!!busy||!canManage}
        aria-label={`Delete draft ${draftName(d)}, saved ${fmtSavedAria(d.updatedAt||d.createdAt)}${draftTag(d)}`}
        onClick={()=>deleteDraft(d)}>{busy==='delete-'+d.id?'Deleting…':'Delete'}</button>
      </span>}
     </div>)}</>}
    {(library?.snapshots?.length>0)&&<><div className={styles.group+' '+styles.groupBackup}>Backups — saved before each change</div>
     {library.snapshots.map((snap:any,si:number)=><div key={String(snap.id)+'-'+si} className={styles.item+' '+styles.draftItem+' '+styles.backupItem}>
      <span className={styles.itemMain}><span className={styles.draftIcon}>↺</span>
       <span className={styles.itemText}><b>{nameOf(snap.name,'Backup')}</b>
        <span className={styles.desc}>Backup · {fmtSaved(snap.createdAt)}{backupTag(snap)} · restore as draft to preview it</span></span></span>
      {canManage&&<button type="button" className={styles.previewBtn} disabled={!!busy}
       aria-label={`Restore backup ${nameOf(snap.name,'Backup')} from ${fmtSavedAria(snap.createdAt)}${backupTag(snap)} as draft`}
       onClick={()=>restoreBackup(snap)}>{busy==='restore-'+snap.id?'Restoring…':'Restore as draft'}</button>}
     </div>)}</>}
   </nav>
   {/* Password last: a first-time seller meets the themes first, not a
       password demand. needPw() scrolls here on a Make Live tap. */}
   {canManage&&<div style={{marginTop:14,borderTop:'1px solid rgba(63,98,18,.18)',paddingTop:12}}>
    <label htmlFor="themes-pw" className={styles.note}
     style={{display:'block',margin:'0 4px 4px'}}>Password — only for Make Live or Delete{selDraft?`. Press Enter / Go to Make “${draftName(selDraft)}” Live`:sel&&sel.key!==activeKey?`. Press Enter / Go to Make ${sel.name} Live`:''}</label>
    <span style={{display:'flex',gap:8}}>
    <input ref={pwRef} id="themes-pw" type={showPw?'text':'password'} autoComplete="current-password" value={pw}
     onChange={e=>setPw(e.target.value)} placeholder="Password"
     onKeyDown={e=>{if(e.key!=='Enter')return;if(selDraft){e.preventDefault();activateDraft(selDraft)}else if(sel&&sel.key!==activeKey){e.preventDefault();activatePreset(sel)}
     /* Enter with the Live theme selected did nothing at all —
        the seller could not tell if the password was accepted. */
     else{e.preventDefault();setErr('This theme is already Live — pick another theme or a draft to Make Live.');toast.success('This theme is already Live.');}}}
     aria-label="Password to Make Live a theme"
     style={{flex:1,minWidth:0,boxSizing:'border-box',minHeight:44,margin:0,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(63,98,18,.35)',font:'inherit',fontSize:16}}/>
    <button type="button" aria-pressed={showPw} aria-label={showPw?'Hide password':'Show password'} onClick={()=>setShowPw(v=>!v)}
     style={{minHeight:44,minWidth:64,flex:'none',borderRadius:12,border:'1px solid rgba(63,98,18,.4)',background:'#fff',fontWeight:700,cursor:'pointer'}}>{showPw?'Hide':'Show'}</button>
    </span>
    <a href="/forgot-password" target="_blank" rel="noreferrer"
     style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Forgot password?</a></div>}
  </aside>
  <main ref={mainRef} className={styles.main}>
   {/* overflowWrap: the copy-failed preview link is one long
       unbreakable URL — it pushed the pane sideways on a phone. */}
   {err&&<p role="alert" className={styles.err} style={{overflowWrap:'anywhere'}}>{err}</p>}
   {sel&&<>
    <div className={styles.mainHead}>
     {/* "Draft —" in the title: a draft often shares the Live
         theme's name (orphan/backup of Studio), so the preview read
         as the Live theme itself until the status line below. */}
     <div><h2>{selDraft?`Draft — ${draftName(selDraft)}`:sel.name}</h2>
      {/* No draft line here: the status line below already says
          "Draft preview — not Live" — saying it twice read as clutter. */}
      {!selDraft&&<p>{sel.desc}</p>}</div>
     {selDraft?<span style={{display:'flex',gap:8,flexWrap:'wrap'}}>
       {/* Way back: previewing a draft left no exit in the main pane —
           on a phone the Live row is far below, so sellers were stuck
           looking at a not-Live theme. */}
       <button type="button" className={styles.activateBig}
        aria-label={`Stop previewing draft ${draftName(selDraft)}, saved ${fmtSavedAria(selDraft.updatedAt||selDraft.createdAt)}${draftTag(selDraft)} — back to the Live theme`}
        title="Stop previewing this draft — back to your Live theme"
        onClick={()=>selectTheme(activeKey||sel.key)}>← Live theme</button>
       {canManage&&<button type="button" className={styles.activateBig}
       disabled={!!busy} aria-label={`Make draft ${draftName(selDraft)} Live from preview, saved ${fmtSavedAria(selDraft.updatedAt||selDraft.createdAt)}${draftTag(selDraft)}`}
       title={`Make draft “${draftName(selDraft)}” Live on your store`}
       onClick={()=>activateDraft(selDraft)}>
       {busy===selDraft.id?'Making Live…':'Make Live'}</button>}</span>:actions(sel,true)}
    </div>
    <div style={{display:'flex',gap:8,alignItems:'stretch',marginBottom:12}}>
     <p className={styles.statusLine} role="status" style={{flex:1,margin:0,display:'flex',alignItems:'center'}}>{selDraft
      ?(canManage?'Draft preview — not Live. Make Live (needs password) to show shoppers.'
        :'Draft preview — not Live. Owner/admin can Make it Live.')
      :sel.key===activeKey
      ?(canManage?'● Live now — edits save as a draft first':'● Live now')
      :(canManage?'Not Live — Make Live (needs password), then Customize'
        :'Not Live — owner/admin can Make it Live, then Customize')}</p>
     <button type="button" className={styles.browseBtn}
      onClick={()=>sideRef.current?.scrollIntoView({behavior:scrollBehavior(),block:'start'})}>
      All {list.length} themes ↓</button>
    </div>
    {!canManage&&<p className={styles.note} style={{margin:'0 0 10px'}}>
      Owner/admin only — you can view themes, not change them.</p>}
    {/* Above the picture, not below it: the seller taps "Shop now" in
        the preview long before scrolling to a note underneath. */}
    <p className={styles.note} style={{margin:'0 0 8px'}}>Preview only — picture buttons don't work. Sample products and labels; yours stay yours.</p>
    <LayoutPreview preset={selDraft?{name:draftName(selDraft),style:'Draft preview',
      key:selDraft.payload?.theme?.preset,theme:selDraft.payload?.theme||live.theme}:sel}
     liveTheme={live.theme} storeName={(props as any).storeName}
     sections={selDraft?selDraft.payload?.sections:live.sections}
     contentTheme={selDraft?selDraft.payload?.theme:live.theme}/>
   </>}
  </main>
 </div>;
}
