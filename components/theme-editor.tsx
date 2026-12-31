'use client';
import CustomSelect from './custom-select';
import {PhoneInput,CurrencySelect} from './country-select';
import {useEffect,useState} from 'react';
import {useConfirm} from '@/components/modal-drawer';
import {toast} from '@/components/toast';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {themeImage} from '@/lib/theme-images';
import {THEME_PRESETS} from '@/lib/themes';
import {sanitizeHtml,scopeCss,customSectionClass} from '@/lib/sanitize';
import {SectionsBuilder} from '@/components/sections-builder';
import {normalizeSections} from '@/lib/sections';
import {ThemeColorsFonts} from '@/components/theme-colors-fonts';
import {sanitizeColorsFonts} from '@/lib/theme-editor';
export function ThemeEditor({slug,initialTheme,initialSections,storeName}:{slug:string;initialTheme:any;initialSections:any[];storeName:string}){
 const router=useRouter();const confirmDialog=useConfirm();const [theme,setTheme]=useState(initialTheme);const [sections,setSections]=useState(()=>normalizeSections(initialSections));
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const [previewMobile,setPreviewMobile]=useState(false);
 const [saved,setSaved]=useState(()=>JSON.stringify({theme,sections}));
 const dirty=JSON.stringify({theme,sections})!==saved;
 const set=(k:string,v:any)=>setTheme((t:any)=>({...t,[k]:v}));
 const color=(k:string,label:string)=><div><label>{label}</label><span className="row" style={{gap:8}}><input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(theme[k]||'')?theme[k]:'#111827'} onChange={e=>set(k,e.target.value)} style={{width:48,height:42,padding:2,border:'1px solid #e5e7eb',borderRadius:10,background:'#fff',cursor:'pointer'}}/><input className="input" placeholder="#111827" value={theme[k]||''} onChange={e=>set(k,e.target.value)}/></span></div>;
 async function save(){
  if(busy||!dirty)return;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/theme`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:sanitizeColorsFonts(theme),sections})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d?.ok===true){setSaved(JSON.stringify({theme,sections}));setMsg('Theme saved. Open your store to see it.');toast.success('Theme saved. Open your store to see it.');router.refresh()}
   else{const m=typeof d?.error==='string'&&d.error.trim()?d.error.trim().slice(0,200):'Theme not saved.';setErr(m);toast.error(m)}
  }catch{setErr('Network error — theme not saved. Try again.');toast.error('Network error — theme not saved. Try again.')}finally{setBusy(false)}
 }
 // Unsaved-work protection: warn on tab close/refresh, Ctrl/Cmd+S saves, and
 // Discard (in the save bar) restores the last saved snapshot.
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)});
 function discard(){try{const s=JSON.parse(saved);setTheme(s.theme);setSections(s.sections);setMsg('');setErr('')}catch{/* snapshot always our own JSON */}}
 async function applyPreset(p:any){
  // A preset replaces colors/fonts/hero in the editor; if the merchant has
  // unsaved edits that would silently throw them away, so confirm first.
  // Sections and a custom (non-preset) hero image are kept either way.
  if(dirty&&theme.preset!==p.key&&!await confirmDialog({title:`Apply the ${p.name} theme?`,description:'You have unsaved changes. Applying this theme replaces your unsaved colors, fonts and hero text (your sections and custom hero image stay). Nothing is saved until you press Save theme, and Discard can bring back the last saved version.',confirmLabel:'Apply theme'}))return;
  setTheme((t:any)=>({...t,...p.theme,...(t.heroImage&&!String(t.heroImage).startsWith('/themes/')?{heroImage:t.heroImage}:{})}));
 }
 return <div className="grid sv-theme-editor" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start',marginTop:24}}>
  <div className="card sv-te-panel">
   {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
   <h3 style={{marginTop:0}}>Themes</h3>
   <p className="muted">Pick a full theme, then customize. <Link href="/docs" style={{color:'#6d28d9',fontWeight:700}}>Developer docs</Link></p>
   <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(150px,100%),1fr))',marginBottom:20}}>
    {THEME_PRESETS.map(p=><button key={p.key} type="button" className={'sv-te-preset'+(theme.preset===p.key?' is-active':'')} aria-pressed={theme.preset===p.key} onClick={()=>applyPreset(p)}
      style={{textAlign:'left',border:theme.preset===p.key?'2px solid #6d28d9':'1px solid #e5e7eb',borderRadius:14,padding:12,background:p.theme.background,color:p.theme.text,cursor:'pointer',fontFamily:p.theme.font}}>
      {<img src={themeImage(p.key).src} alt={p.name+' theme preview'} loading="lazy" style={{width:'100%',height:84,objectFit:'cover',borderRadius:10,marginBottom:8,display:'block'}}/>}<span className="row" style={{gap:6}}><span style={{width:18,height:18,borderRadius:6,background:p.theme.primary,display:'inline-block'}}/><span style={{width:18,height:18,borderRadius:6,background:p.theme.accent,display:'inline-block'}}/></span>
      <b style={{display:'block',marginTop:8}}>{p.name}</b><span style={{fontSize:13,opacity:.75}}>{p.desc}</span>
     </button>)}
   </div>
   <ShopifyImport slug={slug} onDone={()=>router.refresh()}/>
   <ThemeColorsFonts theme={theme} set={set}/>
   <div className="form-grid">
    <div><label>Header style</label><CustomSelect className="input" value={theme.headerStyle||'classic'} onChange={e=>set('headerStyle',e.target.value)}>
     <option value="classic">Classic</option><option value="dark">Dark</option><option value="centered">Centered</option><option value="minimal">Minimal</option></CustomSelect></div>
    <div><label>Product card style</label><CustomSelect className="input" value={theme.cardStyle||'soft'} onChange={e=>set('cardStyle',e.target.value)}>
     <option value="soft">Soft</option><option value="sharp">Sharp</option><option value="round">Round</option><option value="flat">Flat (Minimal)</option></CustomSelect></div>
    <div><label>Corner radius</label><input className="input" type="text" inputMode="numeric" autoComplete="off" value={theme.radius??18} onChange={e=>set('radius',e.target.value)}/></div>
   </div>
   <label>Announcement bar</label>
   <label className="row" style={{gap:8,alignItems:'center'}}><input type="checkbox" checked={theme.announcementOn!==false} onChange={e=>set('announcementOn',e.target.checked)} style={{width:20,height:20}}/> Show announcement bar</label>
   <input className="input" placeholder="Free delivery over Rs 5,000 | COD available | Sale ends Friday" value={theme.announcement||''} onChange={e=>set('announcement',e.target.value)}/>
   <p className="muted" style={{margin:'4px 0'}}>Separate up to 5 messages with | — they rotate automatically on your store.</p>
   <label>Announcement link (optional)</label><input className="input" placeholder="/s/your-store/shop or https://…" value={theme.announcementLink||''} onChange={e=>set('announcementLink',e.target.value)}/>
   <div className="form-grid">{color('announcementBg','Bar background')}{color('announcementFg','Bar text')}</div>
   <label>Hero title</label><input className="input" value={theme.heroTitle||''} onChange={e=>set('heroTitle',e.target.value)}/>
   <label>Hero text</label><textarea className="input" rows={3} value={theme.heroText||''} onChange={e=>set('heroText',e.target.value)}/>
   <label>Hero image URL</label><input className="input" value={theme.heroImage||''} onChange={e=>set('heroImage',e.target.value)}/>
   <label>Currency</label><CurrencySelect value={theme.currency||'PKR'} onChange={v=>set('currency',v)}/>
   <SectionsBuilder value={sections} onChange={setSections} storeSlug={slug}/>
   <div className="sv-te-savebar"><div className="row" style={{gap:8}}><button className="btn" style={{flex:1,justifyContent:'center'}} onClick={save} disabled={busy||!dirty} title="Save theme (Ctrl+S)">{busy?'Saving…':dirty?<><span className="sv-te-dirty-dot"/> Unsaved changes — Save theme</>:'✓ Saved'}</button>{dirty&&!busy&&<button type="button" className="btn secondary" onClick={discard} title="Throw away unsaved changes and go back to the last saved theme">Discard</button>}</div></div>
  </div>
  <div className="card sv-te-preview" style={{background:theme.background,color:theme.text,fontFamily:theme.font,fontSize:theme.bodySize??16,padding:0,overflow:'hidden',width:'100%',...(previewMobile?{maxWidth:390,justifySelf:'center'}:{})}}>
   <div className="sv-te-previewbar"><span>Live preview</span><span className="sv-te-previewtoggle" role="group" aria-label="Preview width">
    <button type="button" aria-pressed={!previewMobile} className={!previewMobile?'is-active':''} onClick={()=>setPreviewMobile(false)}>Desktop</button>
    <button type="button" aria-pressed={previewMobile} className={previewMobile?'is-active':''} onClick={()=>setPreviewMobile(true)}>Mobile</button></span></div>
   {theme.announcementOn!==false&&theme.announcement&&<div className="announce" style={{background:theme.announcementBg||theme.primary,color:theme.announcementFg||undefined}}>{String(theme.announcement).split('|')[0].trim()}</div>}
   <div style={{padding:20}}><b style={{fontSize:20}}>{storeName}</b>
    {theme.heroImage&&<img src={theme.heroImage} alt="" style={{width:'100%',height:previewMobile?160:220,objectFit:'cover',borderRadius:16,marginTop:14}}/>}
    <h2 style={{fontSize:theme.headingSize??34,letterSpacing:-1,fontFamily:theme.headingFont||theme.font,fontWeight:theme.headingWeight??800}}>{theme.heroTitle}</h2><p style={{color:theme.muted||'#6b7280'}}>{theme.heroText}</p>
    <span className="btn" style={{background:theme.accent,color:theme.buttonText||'#fff'}}>Shop now</span>
    <div style={{background:theme.surface||'#fff',border:'1px solid #eee',borderRadius:theme.radius??18,padding:14,marginTop:18}}><b>Sample product</b><div style={{color:theme.muted||'#6b7280'}}>Card surface + muted text</div><b style={{color:theme.accent}}>{theme.currency||'Rs'} 1,299</b></div>
    <div style={{marginTop:24}}>{sections.filter(s=>s.enabled).map(s=><div key={s.id} style={{borderTop:'1px solid #eee',padding:`${Math.min(60,Number(s.settings?.paddingY)||12)}px 8px`,background:s.settings?.bg||'transparent',textAlign:(s.settings?.align as any)||'left',borderRadius:8}}>{s.type==='custom'?<div className={customSectionClass(s.id)}>{s.css&&<style dangerouslySetInnerHTML={{__html:scopeCss(s.css,customSectionClass(s.id))}}/>}<div dangerouslySetInnerHTML={{__html:sanitizeHtml(s.html||'')}}/></div>:<><b>{s.title}</b><div className="muted" style={{whiteSpace:'pre-line'}}>{s.text||s.type}</div></>}{s.settings?.buttonText&&<span className="btn small" style={{background:theme.accent,marginTop:8}}>{s.settings.buttonText}</span>}</div>)}</div>
   </div>
  </div>
 </div>
}
export function SettingsForm({slug,name,description,initial}:{slug:string;name:string;description:string;initial:any}){
 const router=useRouter();const [storeName,setStoreName]=useState(name);const [desc,setDesc]=useState(description);const [s,setS]=useState(initial);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const set=(k:string,v:any)=>setS({...s,[k]:v});
 return <form className="card" style={{marginTop:20,maxWidth:760}} onSubmit={async e=>{e.preventDefault();setMsg('');setErr('');
  const settings={...s,shippingFee:Math.max(0,Number(s.shippingFee)||0),freeShippingOver:Math.max(0,Number(s.freeShippingOver)||0),taxPercent:Math.min(100,Math.max(0,Number(s.taxPercent)||0))};
  const r=await fetch(`/api/dashboard/${slug}/settings`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:storeName,description:desc,settings})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d?.ok===true){setMsg('Settings saved.');router.refresh()}else setErr(typeof d?.error==='string'&&d.error.trim()?d.error.trim().slice(0,200):'Failed to save.')}}>
  {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <label>Store name</label><input className="input" value={storeName} onChange={e=>setStoreName(e.target.value)}/>
  <label>Description</label><textarea className="input" rows={3} value={desc} onChange={e=>setDesc(e.target.value)}/>
  <div className="form-grid">
   <div><label>Email</label><input className="input" value={s.email||''} onChange={e=>set('email',e.target.value)}/></div>
   <div><label>Phone</label><PhoneInput value={s.phone||''} onChange={v=>set('phone',v)}/></div>
   <div><label>Address</label><input className="input" value={s.address||''} onChange={e=>set('address',e.target.value)}/></div>
   <div><label>Currency</label><CurrencySelect value={s.currency||'PKR'} onChange={v=>set('currency',v)}/></div>
   <div><label>Shipping fee</label><input className="input" type="text" inputMode="decimal" autoComplete="off" value={s.shippingFee??250} onChange={e=>set('shippingFee',e.target.value)}/></div>
   <div><label>Free shipping over</label><input className="input" type="text" inputMode="decimal" autoComplete="off" value={s.freeShippingOver??5000} onChange={e=>set('freeShippingOver',e.target.value)}/></div>
   <div><label>Tax %</label><input className="input" type="text" inputMode="decimal" autoComplete="off" value={s.taxPercent??0} onChange={e=>set('taxPercent',e.target.value)}/></div>
   <div><label>Cash on Delivery</label><input type="checkbox" checked={!!s.codEnabled} onChange={e=>set('codEnabled',e.target.checked)} style={{width:22,height:22}}/></div>
  </div>
  <h3 style={{marginTop:28}}>Pixels &amp; analytics</h3>
  <p className="muted">Connect your ad pixels. They load only on your storefront, and a Purchase event fires on order confirmation.</p>
  <div className="form-grid">
   <div><label>Meta (Facebook) Pixel ID</label><input className="input" placeholder="123456789012345" value={s.metaPixelId||''} onChange={e=>set('metaPixelId',e.target.value)}/></div>
   <div><label>TikTok Pixel ID</label><input className="input" placeholder="CXXXXXXXXXXXXXXXXXXX" value={s.tiktokPixelId||''} onChange={e=>set('tiktokPixelId',e.target.value)}/></div>
   <div><label>Google Analytics ID (GA4)</label><input className="input" placeholder="G-XXXXXXXXXX" value={s.gaId||''} onChange={e=>set('gaId',e.target.value)}/></div>
   <div><label>Google Tag Manager ID</label><input className="input" placeholder="GTM-XXXXXXX" value={s.gtmId||''} onChange={e=>set('gtmId',e.target.value)}/></div>
  </div>
  <button className="btn" style={{marginTop:20}}>Save settings</button>
 </form>
}

export function CustomSectionBuilder({onAdd}:{onAdd:(s:any)=>void}){
 const [title,setTitle]=useState('My section');const [html,setHtml]=useState('<h2>Welcome</h2><p>Write anything here.</p>');
 const [css,setCss]=useState('h2{color:#6d28d9}');
 return <div style={{border:'1px dashed #c4b5fd',borderRadius:14,padding:16,marginTop:20}}>
  <h3 style={{marginTop:0}}>Build your own section</h3>
  <p className="muted">Your own HTML + CSS section, like Shopify custom sections. Scripts/iframes are removed for safety and CSS is scoped to this section only.</p>
  <label>Section title</label><input className="input" value={title} onChange={e=>setTitle(e.target.value)}/>
  <label>HTML</label><textarea className="input" rows={5} value={html} onChange={e=>setHtml(e.target.value)}/>
  <label>CSS</label><textarea className="input" rows={3} value={css} onChange={e=>setCss(e.target.value)}/>
  <button type="button" className="btn secondary" style={{marginTop:14}} onClick={()=>onAdd({id:'custom-'+Date.now().toString(36),type:'custom',title,text:'',enabled:true,html,css})}>Add my section</button>
 </div>
}
export function ShopifyImport({slug:slugRaw,onDone,onImported}:{slug:string;onDone:()=>void;onImported?:(theme:any,source:string)=>void|boolean|Promise<void|boolean>}){
 const slug=typeof slugRaw==='string'?slugRaw.trim():'';
 const [busy,setBusy]=useState(false);const [report,setReport]=useState<any>(null);const [err,setErr]=useState('');
 return <div style={{border:'1px solid #eceaf4',borderRadius:14,padding:16,marginBottom:20}}>
  <h3 style={{marginTop:0}}>Import a Shopify theme</h3>
  <p className="muted">Converted to a draft for preview — your live theme stays. Only home-page sections convert;
  Liquid, theme CSS/JS, header/footer and other templates do not. The report lists what was skipped.</p>
  {err&&<div className="error" role="alert">{err}</div>}
  {report&&<div className="success" role="status" style={{overflowWrap:'anywhere'}}>Draft ready
   {typeof report.themeName==='string'&&report.themeName.trim()?`: “${report.themeName.trim().slice(0,80)}”`:''}
   {Array.isArray(report.mapped)&&report.mapped.length>0?` · ${report.mapped.length} section${report.mapped.length===1?'':'s'} mapped`:''}
   {Array.isArray(report.unmapped)&&report.unmapped.filter((x:any)=>typeof x==='string'&&x.trim()).length>0?` · not converted: ${report.unmapped.filter((x:any)=>typeof x==='string'&&x.trim()).slice(0,12).map((x:string)=>x.trim().slice(0,80)).join(', ')}`:''}
   {report.colorsApplied===true?' · colours applied':''}{report.fontApplied===true?' · font applied':''}. Preview it, then Make Live.
   {Array.isArray(report.report?.notes)&&report.report.notes.filter((n:any)=>typeof n==='string'&&n.trim()).length>0&&<ul style={{margin:'8px 0 0',paddingLeft:18}}>
    {report.report.notes.filter((n:any)=>typeof n==='string'&&n.trim()).slice(0,12).map((n:string,i:number)=><li key={i}>{n.trim().slice(0,160)}</li>)}</ul>}</div>}
  <input type="file" accept=".zip" disabled={busy} aria-label="Upload a Shopify theme zip" onChange={async e=>{
   const f=e.target.files?.[0];e.target.value='';if(!f)return;
   if(!/\.zip$/i.test(f.name)){setErr('Upload a .zip file.');return}
   if(f.size>25*1024*1024){setErr('Theme zip is too large (max 25 MB).');return}
   setBusy(true);setErr('');setReport(null);
   const fd=new FormData();fd.append('file',f);
   /* Corrupt report (mapped:"abcde", unmapped/notes as strings,
      themeName/error objects, colorsApplied:"false") crashed the
      panel or invented "5 sections mapped · colours applied"
      (next52 probe). Only a real ok object theme counts. */
   try{const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/theme-import`,{method:'POST',body:fd});
    const d=await r.json().catch(()=>({}));
    /* Conversion echo with theme:"corrupt" read "Draft ready"
       though the editor rejected it and no draft arrived
       (next80 probe) — a real theme document, and the
       editor's own import result, must confirm first. */
    if(r.ok&&d?.ok===true&&d.storviaTheme&&typeof d.storviaTheme==='object'&&!Array.isArray(d.storviaTheme)
     &&d.storviaTheme.theme&&typeof d.storviaTheme.theme==='object'&&!Array.isArray(d.storviaTheme.theme)
     &&Array.isArray(d.storviaTheme.sections)){
     const imported=onImported?await onImported(d.storviaTheme,'Shopify theme .zip'):undefined;
     if(imported===false)setErr('Import failed — your live theme is unchanged.');
     else{setReport(d);if(!onImported)onDone();}}
    else setErr(typeof d?.error==='string'&&d.error.trim()?d.error.trim().slice(0,200):'Import failed — your live theme is unchanged.');
   }catch{setErr('Network error — import failed.');}
   finally{setBusy(false);}
  }}/>
  {busy&&<p className="muted" role="status">Converting theme…</p>}
 </div>
}
