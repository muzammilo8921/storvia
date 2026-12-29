'use client';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {FEATURED_COLLECTION_DEFAULTS} from '@/lib/featured-collection';

// Theme-editor controls for a featured-collection section: real collection
// picker (fetched from the dashboard API, with product counts) instead of a
// free-text slug, plus display settings stored in section.settings.
/* Corrupt stored section/settings/collections crashed the editor
   ERROR 500 (null collection, object slug/title/settings values,
   next52 probe); a 200 {ok:false} list was used as real, so the
   bound collection read "no longer exists". Normalise every field;
   only a real ok list counts. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
const yes=(v:any)=>v===true||v===1
 ||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()));
const intIn=(v:any,min:number,max:number,fb:number)=>{
 const n=typeof v==='boolean'||v==null||typeof v==='object'?NaN:Number(v);
 return Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):fb;};
type Coll={slug:string;title:string;count:number|null};
const normCollections=(v:any):Coll[]=>{
 const seen=new Set<string>();const out:Coll[]=[];
 for(const c of Array.isArray(v)?v:[]){
  if(!c||typeof c!=='object')continue;
  const slug=txt(c.slug).trim();
  if(!slug||seen.has(slug))continue;seen.add(slug);
  const n=c._count?.products;
  out.push({slug,title:txt(c.title).trim()||slug,
   count:typeof n==='number'&&Number.isFinite(n)&&n>=0?Math.round(n):null});}
 return out;};
const countLabel=(c:Coll)=>c.count==null?''
 :` (${c.count} product${c.count===1?'':'s'})`;
export function FeaturedCollectionEditor({storeSlug:storeSlugRaw,section:sectionRaw,onChange}:{
 storeSlug:string;section:any;onChange:(patch:any)=>void;
}){
 const storeSlug=txt(storeSlugRaw).trim();
 const section=sectionRaw&&typeof sectionRaw==='object'&&!Array.isArray(sectionRaw)?sectionRaw:{};
 const rawSettings=section.settings&&typeof section.settings==='object'
  &&!Array.isArray(section.settings)?section.settings:{};
 const [collections,setCollections]=useState<Coll[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;
  fetch(`/api/dashboard/${encodeURIComponent(storeSlug)}/collections`)
   .then(r=>r.ok?r.json():Promise.reject())
   .then(d=>{if(!live)return;
    if(d?.ok===false||!Array.isArray(d?.data)){setFailed(true);return;}
    setCollections(normCollections(d.data));})
   .catch(()=>{if(live)setFailed(true)});
  return()=>{live=false};
 },[storeSlug]);
 const settings={...FEATURED_COLLECTION_DEFAULTS,
  productsToShow:String(intIn(rawSettings.productsToShow??rawSettings.limit,2,24,8)),
  columns:String([2,3,4,5].includes(intIn(rawSettings.columns,0,99,4))
   ?intIn(rawSettings.columns,0,99,4):4),
  sort:['newest','oldest','featured-first','price-asc','price-desc','title']
   .includes(txt(rawSettings.sort).trim().toLowerCase())
   ?txt(rawSettings.sort).trim().toLowerCase():'newest',
  layout:['grid','carousel'].includes(txt(rawSettings.layout).trim().toLowerCase())
   ?txt(rawSettings.layout).trim().toLowerCase():'grid',
  showViewAll:yes(rawSettings.showViewAll??FEATURED_COLLECTION_DEFAULTS.showViewAll)?'true':'false',
  hideSoldOut:yes(rawSettings.hideSoldOut)?'true':'false',
  showCollectionImage:yes(rawSettings.showCollectionImage)?'true':'false',
  viewAllText:txt(rawSettings.viewAllText,FEATURED_COLLECTION_DEFAULTS.viewAllText)};
 const setSetting=(k:string,v:string)=>onChange({settings:{...settings,[k]:v}});
 const slug=txt(section.collectionSlug).trim();
 const bound=(collections||[]).find(c=>c.slug===slug);
 const orphan=!!slug&&collections!==null&&!bound;
 return <div style={{width:'100%',display:'grid',gap:8}}>
  {failed||collections===null&&slug
   ?<input className="input" placeholder="Collection slug (bind products)" value={slug}
      aria-label="Collection slug"
      onChange={e=>onChange({collectionSlug:e.target.value.trim()})}/>
   :<CustomSelect className="input" value={slug} onChange={e=>onChange({collectionSlug:e.target.value})}
      aria-label="Featured collection">
     <option value="">— Choose a collection —</option>
     {orphan&&<option value={slug}>{slug} (not found)</option>}
     {(collections||[]).map(c=><option key={c.slug} value={c.slug}>
      {c.title}{countLabel(c)}</option>)}
    </CustomSelect>}
  {failed&&<p className="error" style={{margin:0}}>Collections could not be loaded — type the collection slug above, or reload the page.</p>}
  {collections!==null&&collections.length===0&&
   <p className="muted" style={{margin:0}}>No collections yet. <Link href={`/dashboard/${encodeURIComponent(storeSlug)}/collections`} style={{fontWeight:700}}>Create a collection</Link>, add products to it, then bind it here.</p>}
  {orphan&&<p className="error" style={{margin:0}}>Collection “{slug}” no longer exists — this section is hidden on your store until you pick another collection.</p>}
  {bound&&<p className="muted" style={{margin:0}}>Showing products from <b>{bound.title}</b>{countLabel(bound)}, live-synced. “View all” opens <code>/collections/{bound.slug}</code>.</p>}
  {!slug&&collections!==null&&collections.length>0&&
   <p className="muted" style={{margin:0}}>No collection bound yet — your featured/latest products show until you choose one.</p>}
  <div className="form-grid">
   <div><label>Products to show</label>
    <input className="input" type="number" min={2} max={24} value={settings.productsToShow}
     aria-label="Products to show"
     onChange={e=>setSetting('productsToShow',e.target.value)}/></div>
   <div><label>Columns (desktop)</label>
    <CustomSelect className="input" value={settings.columns} onChange={e=>setSetting('columns',e.target.value)}
     aria-label="Columns (desktop)">
     {[2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</CustomSelect></div>
   <div><label>Sort by</label>
    <CustomSelect className="input" value={settings.sort} onChange={e=>setSetting('sort',e.target.value)}
     aria-label="Sort by">
     <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
     <option value="featured-first">Featured first</option>
     <option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option>
     <option value="title">Title A–Z</option></CustomSelect></div>
   <div><label>Layout</label>
    <CustomSelect className="input" value={settings.layout} onChange={e=>setSetting('layout',e.target.value)}
     aria-label="Layout">
     <option value="grid">Grid</option><option value="carousel">Carousel (swipe)</option></CustomSelect></div>
  </div>
  <div className="row" style={{gap:18,flexWrap:'wrap'}}>
   <label className="row" style={{gap:6}}><input type="checkbox" checked={settings.showViewAll==='true'}
    onChange={e=>setSetting('showViewAll',String(e.target.checked))}/> “View all” button</label>
   <label className="row" style={{gap:6}}><input type="checkbox" checked={settings.hideSoldOut==='true'}
    onChange={e=>setSetting('hideSoldOut',String(e.target.checked))}/> Hide sold out</label>
   <label className="row" style={{gap:6}}><input type="checkbox" checked={settings.showCollectionImage==='true'}
    onChange={e=>setSetting('showCollectionImage',String(e.target.checked))}/> Collection image banner</label>
  </div>
  {settings.showViewAll==='true'&&<input className="input" placeholder="View-all button text"
   aria-label="View-all button text"
   value={settings.viewAllText} maxLength={60} onChange={e=>setSetting('viewAllText',e.target.value)}/>}
 </div>;
}
