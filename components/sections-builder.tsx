'use client';
import CustomSelect from './custom-select';
import {useState} from 'react';
import {FeaturedCollectionEditor} from '@/components/featured-collection-editor';
import styles from './sections-builder.module.css';
import {SECTION_CATALOG,sectionDef,newSection,duplicateSection,normalizeSections,MAX_SECTIONS,type Section} from '@/lib/sections';

const BUTTON_TYPES=['hero','banner','slideshow','countdown','richtext','text'];
const LIMIT_TYPES=['featured','products','featured-collection','collections'];
const IMAGE_TYPES=['banner','slideshow','hero'];
const LINES_TYPES=['multicolumn','testimonials','faq'];

/** Full sections builder: palette, drag/up-down reorder, duplicate,
 *  enable/disable, per-type settings. Controlled via value/onChange;
 *  persistence stays with the parent's Save (POST /theme). */
export function SectionsBuilder({value,onChange,storeSlug}:{value:Section[];onChange:(s:Section[])=>void;storeSlug?:string}){
 const sections=normalizeSections(value);
 const [open,setOpen]=useState<string|null>(sections[0]?.id??null);
 const [drag,setDrag]=useState<number|null>(null);
 const [over,setOver]=useState<number|null>(null);
 const [query,setQuery]=useState('');
 const [removed,setRemoved]=useState<{section:Section;index:number}|null>(null);
 const set=(next:Section[])=>onChange(next);
 const patch=(i:number,p:Partial<Section>)=>set(sections.map((s,j)=>j===i?{...s,...p}:s));
 const patchSetting=(i:number,k:string,v:string)=>patch(i,{settings:{...(sections[i].settings||{}),[k]:v}});
 function move(i:number,dir:number){const a=[...sections],j=i+dir;
  if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];set(a)}
 const reveal=(id:string)=>setTimeout(()=>document.getElementById(`sb-${id}`)
  ?.scrollIntoView({behavior:'smooth',block:'center'}),70);
 function add(type:string){if(sections.length>=MAX_SECTIONS)return;
  const s=newSection(type);set([...sections,s]);setOpen(s.id);reveal(s.id)}
 function remove(i:number){setRemoved({section:sections[i],index:i});
  set(sections.filter((_,j)=>j!==i))}
 function undoRemove(){if(!removed)return;const a=[...sections];
  a.splice(Math.min(removed.index,a.length),0,removed.section);
  set(a);setOpen(removed.section.id);setRemoved(null);reveal(removed.section.id)}
 const q=query.trim().toLowerCase();
 const catalog=q?SECTION_CATALOG.filter(d=>
  `${d.label} ${d.desc} ${d.group}`.toLowerCase().includes(q)):SECTION_CATALOG;
 const groups=[...new Set(catalog.map(d=>d.group))];
 const visible=sections.filter(s=>s.enabled).length;
 return <div className={styles.root}>
  <div className={styles.head}><h3 style={{margin:0}}>Sections</h3>
   <span className={styles.count}>{sections.length}/{MAX_SECTIONS} · {visible} visible</span>
   <span className="muted" style={{fontSize:13}}>Drag ⋮⋮ or use ↑ ↓ to reorder</span></div>
  {removed&&<div className={styles.undo} role="status">
   <span>Removed “{removed.section.title||removed.section.type}”.</span>
   <span className="row" style={{gap:6}}>
    <button type="button" className="btn small" onClick={undoRemove}>Undo</button>
    <button type="button" className="btn secondary small" onClick={()=>setRemoved(null)}>Dismiss</button>
   </span></div>}
  <div className={styles.list}>
  {sections.map((s,i)=>{const def=sectionDef(s.type);const isOpen=open===s.id;
   const st=s.settings||{};
   return <div key={s.id} id={`sb-${s.id}`}
     onDragOver={e=>{e.preventDefault();if(drag!==null&&drag!==i)setOver(i)}}
     onDragLeave={()=>setOver(o=>o===i?null:o)}
     onDrop={e=>{e.preventDefault();setOver(null);
       if(drag===null||drag===i)return;const a=[...sections];
       const [m]=a.splice(drag,1);a.splice(i,0,m);set(a);setDrag(null)}}
     className={`${styles.card}${isOpen?` ${styles.cardOpen}`:''}${s.enabled?'':` ${styles.cardDisabled}`}${drag===i?` ${styles.cardDragging}`:''}${over===i?` ${styles.cardOver}`:''}`}
     style={{animationDelay:`${Math.min(i,12)*35}ms`}}>
    <div className="row between" style={{flexWrap:'wrap',gap:8}}>
     <span className="row" style={{gap:8}}>
      <span className={styles.handle} draggable title="Drag to reorder" aria-hidden
       onDragStart={e=>{setDrag(i);e.dataTransfer.effectAllowed='move';
         try{e.dataTransfer.setData('text/plain',s.id)}catch{}}}
       onDragEnd={()=>{setDrag(null);setOver(null)}}>⋮⋮</span>
      <b>{s.title||def?.label||s.type}</b>
      <span className={styles.badge}>{def?.label||s.type}</span></span>
     <span className="row" style={{gap:6,flexWrap:'wrap'}}>
      <label style={{display:'flex',gap:4,alignItems:'center',fontSize:13}}>
       <input type="checkbox" checked={s.enabled} onChange={e=>patch(i,{enabled:e.target.checked})}/> Visible</label>
      <button type="button" className="btn secondary small" aria-label={`Move ${s.title||s.type} up`} disabled={i===0} onClick={()=>move(i,-1)}>↑</button>
      <button type="button" className="btn secondary small" aria-label={`Move ${s.title||s.type} down`} disabled={i===sections.length-1} onClick={()=>move(i,1)}>↓</button>
      <button type="button" className="btn secondary small" disabled={sections.length>=MAX_SECTIONS}
       onClick={()=>{const c=duplicateSection(s);const a=[...sections];a.splice(i+1,0,c);set(a);setOpen(c.id);reveal(c.id)}}>Duplicate</button>
      <button type="button" className="btn secondary small" aria-expanded={isOpen} onClick={()=>setOpen(isOpen?null:s.id)}>{isOpen?'Close':'Edit'}</button>
      <button type="button" className="btn danger small" onClick={()=>remove(i)}>Remove</button>
     </span>
    </div>
    {isOpen&&<div className={styles.panel}>
     <label>Section title</label>
     <input className="input" maxLength={200} value={s.title} onChange={e=>patch(i,{title:e.target.value})}/>
     <label>Section text{def?.hint?` — ${def.hint}`:''}</label>
     <textarea className="input" rows={LINES_TYPES.includes(s.type)?5:3} maxLength={5000}
      value={s.text||''} onChange={e=>patch(i,{text:e.target.value})}/>
     {IMAGE_TYPES.includes(s.type)&&<><label>Image URL{s.type==='hero'?' (blank = theme hero image)':''}</label>
      <input className="input" placeholder="https://…" value={s.image||''} onChange={e=>patch(i,{image:e.target.value})}/></>}
     {s.type==='featured-collection'&&(storeSlug
      ?<><label>Featured collection</label>
        <FeaturedCollectionEditor storeSlug={storeSlug} section={s} onChange={p=>patch(i,p)}/></>
      :<><label>Collection link name (shows its products)</label>
        <input className="input" placeholder="e.g. summer-sale" value={s.collectionSlug||''}
         onChange={e=>patch(i,{collectionSlug:e.target.value.trim()})}/></>)}
     {s.type==='custom'&&<><label>Custom HTML (scripts/iframes removed for safety)</label>
      <textarea className="input" rows={5} maxLength={20000} value={s.html||''} onChange={e=>patch(i,{html:e.target.value})}/>
      <label>Custom CSS (auto-scoped to this section)</label>
      <textarea className="input" rows={4} maxLength={10000} value={s.css||''} onChange={e=>patch(i,{css:e.target.value})}/></>}
     {s.type==='countdown'&&<><label>Sale ends at (blank = always-on evergreen timer)</label>
      <input className="input" type="datetime-local" value={(st.endsAt||'').slice(0,16)}
       onChange={e=>patchSetting(i,'endsAt',e.target.value)}/></>}
     <div className="form-grid">
      {LIMIT_TYPES.includes(s.type)&&!(s.type==='featured-collection'&&storeSlug)&&<div>
       <label htmlFor={`sb-${i}-limit`}>{s.type==='collections'?'Collections':'Products'} to show (1-24)</label>
       <input id={`sb-${i}-limit`} className="input" type="number" min={1} max={24} value={st.limit||''}
        placeholder={s.type==='featured'?'4':s.type==='collections'?'24':'8'}
        onChange={e=>patchSetting(i,'limit',e.target.value)}/></div>}
      {BUTTON_TYPES.includes(s.type)&&<>
       <div><label>Button label (blank = default)</label>
        <input className="input" maxLength={60} value={st.buttonText||''} onChange={e=>patchSetting(i,'buttonText',e.target.value)}/></div>
       <div><label>Button link (/path or https://…)</label>
        <input className="input" placeholder="/s/your-store/shop" value={st.buttonLink||''} onChange={e=>patchSetting(i,'buttonLink',e.target.value)}/></div></>}
      {IMAGE_TYPES.includes(s.type)&&<>
       <div><label>Eyebrow badge (small line above title)</label>
        <input className="input" maxLength={60} value={st.eyebrow||''} onChange={e=>patchSetting(i,'eyebrow',e.target.value)}/></div>
       <div><label>Height</label><CustomSelect className="input" value={st.height||'medium'} onChange={e=>patchSetting(i,'height',e.target.value)}>
        <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option><option value="full">Full screen</option></CustomSelect></div>
       <div><label>Dark overlay % (0-90)</label>
        <input className="input" type="number" min={0} max={90} value={st.overlay||''} placeholder="0" onChange={e=>patchSetting(i,'overlay',e.target.value)}/></div>
       <div><label>Second button label (optional)</label>
        <input className="input" maxLength={60} value={st.secondaryText||''} onChange={e=>patchSetting(i,'secondaryText',e.target.value)}/></div>
       <div><label>Second button link</label>
        <input className="input" value={st.secondaryLink||''} onChange={e=>patchSetting(i,'secondaryLink',e.target.value)}/></div>
       <div><label>Hide main button</label>
        <input type="checkbox" checked={st.hideButton==='1'} style={{width:22,height:22}} onChange={e=>patchSetting(i,'hideButton',e.target.checked?'1':'')}/></div></>}
      {s.type==='newsletter'&&<>
       <div><label htmlFor={`sb-${i}-nl-button`}>Subscribe button label</label>
        <input id={`sb-${i}-nl-button`} className="input" maxLength={60} placeholder="Subscribe"
         value={st.buttonText||''} onChange={e=>patchSetting(i,'buttonText',e.target.value)}/></div>
       <div><label htmlFor={`sb-${i}-nl-placeholder`}>Email placeholder</label>
        <input id={`sb-${i}-nl-placeholder`} className="input" maxLength={80} placeholder="Your email"
         value={st.placeholder||''} onChange={e=>patchSetting(i,'placeholder',e.target.value)}/></div>
       <div><label htmlFor={`sb-${i}-nl-success`}>Success message</label>
        <input id={`sb-${i}-nl-success`} className="input" maxLength={160} placeholder="Subscribed. Welcome!"
         value={st.successText||''} onChange={e=>patchSetting(i,'successText',e.target.value)}/></div>
       <div><label htmlFor={`sb-${i}-nl-note`}>Small note under the form</label>
        <input id={`sb-${i}-nl-note`} className="input" maxLength={160}
         placeholder="No spam — offers and new arrivals only."
         value={st.note||''} onChange={e=>patchSetting(i,'note',e.target.value)}/></div>
       <div><label htmlFor={`sb-${i}-nl-style`}>Newsletter style</label>
        <CustomSelect id={`sb-${i}-nl-style`} className="input" value={st.style||'card'}
         onChange={e=>patchSetting(i,'style',e.target.value)}>
         <option value="card">Card</option><option value="minimal">Minimal</option>
         <option value="gradient">Gradient</option></CustomSelect></div></>}
      {s.type==='testimonials'&&<>
       <div><label htmlFor={`sb-${i}-tm-layout`}>Reviews layout</label>
        <CustomSelect id={`sb-${i}-tm-layout`} className="input" value={st.layout||'grid'}
         onChange={e=>patchSetting(i,'layout',e.target.value)}>
         <option value="grid">Grid</option><option value="carousel">Carousel</option>
         <option value="list">List</option></CustomSelect></div>
       <div><label htmlFor={`sb-${i}-tm-limit`}>Reviews to show (1-24)</label>
        <input id={`sb-${i}-tm-limit`} className="input" type="number" min={1} max={24}
         value={st.limit||''} placeholder="12" onChange={e=>patchSetting(i,'limit',e.target.value)}/></div>
       <div><label htmlFor={`sb-${i}-tm-avg`}>Show average rating badge</label>
        <input id={`sb-${i}-tm-avg`} type="checkbox" checked={st.showAverage!=='0'}
         style={{width:22,height:22}} onChange={e=>patchSetting(i,'showAverage',e.target.checked?'1':'0')}/></div></>}
      {s.type==='countdown'&&<div><label htmlFor={`sb-${i}-cd-expired`}>Message after sale ends</label>
       <input id={`sb-${i}-cd-expired`} className="input" maxLength={160} placeholder="Offer ended"
        value={st.expiredText||''} onChange={e=>patchSetting(i,'expiredText',e.target.value)}/></div>}
      <div><label>Text alignment</label>
       <CustomSelect className="input" value={st.align||'left'} onChange={e=>patchSetting(i,'align',e.target.value)}>
        <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></CustomSelect></div>
      <div><label>Background color (blank = theme)</label>
       <div className="row"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(st.bg||'')?st.bg:'#ffffff'}
         onChange={e=>patchSetting(i,'bg',e.target.value)} style={{width:52,height:44,border:0,background:'none'}}/>
        <input className="input" style={{flex:1}} placeholder="#f5f3ff" value={st.bg||''} onChange={e=>patchSetting(i,'bg',e.target.value)}/>
        {st.bg&&<button type="button" className="btn secondary small" onClick={()=>patchSetting(i,'bg','')}>Clear</button>}</div></div>
      <div><label>Vertical padding px (0-120)</label>
       <input className="input" type="number" min={0} max={120} value={st.paddingY||''} placeholder="0"
        onChange={e=>patchSetting(i,'paddingY',e.target.value)}/></div>
     </div>
    </div>}
   </div>})}
  </div>
  {sections.length===0&&<p className={styles.empty}>No sections yet — your storefront homepage will be empty. Add one below.</p>}
  <h4 style={{marginBottom:8}}>Add a section</h4>
  <input className={`input ${styles.search}`} type="search" value={query}
   onChange={e=>setQuery(e.target.value)} aria-label="Search section types"
   placeholder="Search sections — try “faq”, “sale”, “products”…"/>
  {catalog.length===0&&<p className="muted" style={{fontSize:13.5}}>
   No section matches “{query}”. <button type="button" className="btn secondary small"
   onClick={()=>setQuery('')}>Clear search</button></p>}
  {groups.map(g=><div key={g} style={{marginBottom:10}}>
   <div className="muted" style={{fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:1,marginBottom:6}}>{g}</div>
   <div className={styles.palette}>
    {catalog.filter(d=>d.group===g).map(d=>
     <button key={d.type} type="button" className={`btn secondary small ${styles.addBtn}`}
      disabled={sections.length>=MAX_SECTIONS} onClick={()=>add(d.type)}>
      <span>+ {d.label}</span><small>{d.desc}</small></button>)}
   </div></div>)}
 </div>;
}
