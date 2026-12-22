'use client';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {FEATURED_COLLECTION_DEFAULTS} from '@/lib/featured-collection';

// Theme-editor controls for a featured-collection section: real collection
// picker (fetched from the dashboard API, with product counts) instead of a
// free-text slug, plus display settings stored in section.settings.
export function FeaturedCollectionEditor({storeSlug,section,onChange}:{
 storeSlug:string;section:any;onChange:(patch:any)=>void;
}){
 const [collections,setCollections]=useState<any[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;
  fetch(`/api/dashboard/${storeSlug}/collections`).then(r=>r.ok?r.json():Promise.reject())
   .then(d=>{if(live)setCollections(Array.isArray(d.data)?d.data:[])})
   .catch(()=>{if(live)setFailed(true)});
  return()=>{live=false};
 },[storeSlug]);
 const settings={...FEATURED_COLLECTION_DEFAULTS,...(section.settings||{})};
 if(!section.settings?.productsToShow&&section.settings?.limit)settings.productsToShow=section.settings.limit;
 const setSetting=(k:string,v:string)=>onChange({settings:{...settings,[k]:v}});
 const slug=section.collectionSlug||'';
 const bound=(collections||[]).find(c=>c.slug===slug);
 const orphan=!!slug&&collections!==null&&!bound;
 return <div style={{width:'100%',display:'grid',gap:8}}>
  {failed||collections===null&&slug
   ?<input className="input" placeholder="Collection slug (bind products)" value={slug}
      onChange={e=>onChange({collectionSlug:e.target.value.trim()})}/>
   :<CustomSelect className="input" value={slug} onChange={e=>onChange({collectionSlug:e.target.value})}
      aria-label="Featured collection">
     <option value="">— Choose a collection —</option>
     {orphan&&<option value={slug}>{slug} (not found)</option>}
     {(collections||[]).map(c=><option key={c.id} value={c.slug}>
      {c.title} ({c._count?.products??0} products)</option>)}
    </CustomSelect>}
  {collections!==null&&collections.length===0&&
   <p className="muted" style={{margin:0}}>No collections yet. <Link href={`/dashboard/${storeSlug}/collections`} style={{fontWeight:700}}>Create a collection</Link>, add products to it, then bind it here.</p>}
  {orphan&&<p className="error" style={{margin:0}}>Collection “{slug}” no longer exists — this section is hidden on your store until you pick another collection.</p>}
  {bound&&<p className="muted" style={{margin:0}}>Showing products from <b>{bound.title}</b> ({bound._count?.products??0} products), live-synced. “View all” opens <code>/shop?collection={bound.slug}</code>.</p>}
  {!slug&&collections!==null&&collections.length>0&&
   <p className="muted" style={{margin:0}}>No collection bound yet — your featured/latest products show until you choose one.</p>}
  <div className="form-grid">
   <div><label>Products to show</label>
    <input className="input" type="number" min={2} max={24} value={settings.productsToShow}
     onChange={e=>setSetting('productsToShow',e.target.value)}/></div>
   <div><label>Columns (desktop)</label>
    <CustomSelect className="input" value={settings.columns} onChange={e=>setSetting('columns',e.target.value)}>
     {[2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</CustomSelect></div>
   <div><label>Sort by</label>
    <CustomSelect className="input" value={settings.sort} onChange={e=>setSetting('sort',e.target.value)}>
     <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
     <option value="featured-first">Featured first</option>
     <option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option>
     <option value="title">Title A–Z</option></CustomSelect></div>
   <div><label>Layout</label>
    <CustomSelect className="input" value={settings.layout} onChange={e=>setSetting('layout',e.target.value)}>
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
   value={settings.viewAllText} maxLength={60} onChange={e=>setSetting('viewAllText',e.target.value)}/>}
 </div>;
}
