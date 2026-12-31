'use client';
import {useId} from 'react';
/** Shared "Search listing" block (FEATURE-PARITY §12): slug, SEO title /
 * description with counters + Google-style preview, social image, hide from
 * search engines. Used by page + blog editors. Minimal text. */
export type SeoValue={slug:string;seoTitle:string;seoDescription:string;ogImage:string;noindex:boolean};
export const emptySeo:SeoValue={slug:'',seoTitle:'',seoDescription:'',ogImage:'',noindex:false};
export function SeoFields({value,onChange,fallbackTitle,fallbackDescription,urlPrefix,slugLocked}:
 {value:SeoValue;onChange:(v:SeoValue)=>void;fallbackTitle:string;fallbackDescription?:string;
  urlPrefix:string;slugLocked?:boolean}){
 const uid=useId().replace(/:/g,'');
 // Corrupt saved SEO (null/object fields, noindex:"FALSE") crashed the
 // editor on .trim() or hid a live page from search. Normalise first;
 // only a real true hides, text fields are text or blank.
 const txt=(x:any)=>typeof x==='string'?x:typeof x==='number'&&Number.isFinite(x)?String(x):'';
 value={slug:txt(value?.slug),seoTitle:txt(value?.seoTitle),seoDescription:txt(value?.seoDescription),
  ogImage:txt(value?.ogImage),noindex:value?.noindex===true};
 fallbackTitle=txt(fallbackTitle);fallbackDescription=txt(fallbackDescription);urlPrefix=txt(urlPrefix);
 const set=(p:Partial<SeoValue>)=>onChange({...value,...p});
 const title=value.seoTitle.trim()||fallbackTitle||'Untitled';
 // Reserved link names + a social image that is not an image address
 // saved silently, then the page never opened / share preview was
 // blank (next95). Reserved set mirrors lib/redirects RESERVED_SLUGS.
 const reserved=['shop','blog','pages','policies','cart','checkout','account','track','search','product','api','wishlist','recover','confirmation','unsubscribe'].includes(value.slug);
 const og=value.ogImage.trim();
 const ogBad=!!og&&(og.length>2000||/[\s<>"'\\]/.test(og)||og.startsWith('//')
  ||!(og.startsWith('/')||/^https?:\/\/[^/]+/i.test(og)));
 const desc=value.seoDescription.trim()||(fallbackDescription||'').slice(0,155);
 const inputStyle={minHeight:48,fontSize:16} as const;
 return <div style={{border:'1px solid #eceaf4',borderRadius:12,padding:14,marginTop:16}}>
  <b>Search listing</b>
  <div className="form-grid" style={{marginTop:10}}>
   <div><label htmlFor={`seo-slug-${uid}`}>Page link name</label>
    <input id={`seo-slug-${uid}`} className="input" style={inputStyle} value={value.slug} disabled={slugLocked} maxLength={60} autoCapitalize="none" autoCorrect="off" spellCheck={false}
     placeholder="made-from-title" onChange={e=>set({slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/-{2,}/g,'-')})}
     onBlur={e=>set({slug:e.target.value.replace(/^-+|-+$/g,'')})}/>
    <p className="muted" style={{fontSize:12,margin:'4px 0 0',overflowWrap:'anywhere'}}>{urlPrefix}{value.slug||'…'} — changing it keeps the old link working automatically.</p>
    {reserved&&<p role="alert" style={{fontSize:12,margin:'4px 0 0',color:'#b45309',fontWeight:700}}>⚠ “{value.slug}” is a reserved link name the store already uses — this page would not open at that address. Pick another name.</p>}</div>
   <div><label htmlFor={`seo-title-${uid}`}>SEO title <span className="muted">({value.seoTitle.length}/60)</span></label>
    <input id={`seo-title-${uid}`} className="input" style={inputStyle} value={value.seoTitle} maxLength={200} placeholder={fallbackTitle}
     onChange={e=>set({seoTitle:e.target.value})}/>
   {value.seoTitle.length>60&&<p role="status" style={{fontSize:12,margin:'4px 0 0',color:'#b45309',fontWeight:600}}>Longer than 60 — Google may cut the end off.</p>}</div>
  </div>
  <label htmlFor={`seo-desc-${uid}`} style={{display:'block',marginTop:10}}>SEO description <span className="muted">({value.seoDescription.length}/155)</span></label>
  <textarea id={`seo-desc-${uid}`} className="input" style={{fontSize:16}} rows={2} value={value.seoDescription} maxLength={400}
   placeholder="Shown under your title on Google. Blank = automatic."
   onChange={e=>set({seoDescription:e.target.value})}/>
  {value.seoDescription.length>155&&<p role="status" style={{fontSize:12,margin:'4px 0 0',color:'#b45309',fontWeight:600}}>Longer than 155 — Google may cut the end off.</p>}
  <div className="form-grid" style={{marginTop:10}}>
   <div><label htmlFor={`seo-og-${uid}`}>Social image URL</label>
    <input id={`seo-og-${uid}`} className="input" style={inputStyle} value={value.ogImage} placeholder="https://… (blank = automatic)" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
     onChange={e=>set({ogImage:e.target.value})}/>
    {ogBad&&<p role="alert" style={{fontSize:12,margin:'4px 0 0',color:'#b45309',fontWeight:700}}>⚠ That is not a valid social image address — use a full https:// image link (no spaces), or leave it blank for automatic. As typed, shares would show no image.</p>}</div>
   <label className="row" style={{gap:8,alignItems:'center',alignSelf:'end',cursor:'pointer',minHeight:44}}>
    <input type="checkbox" checked={value.noindex} onChange={e=>set({noindex:e.target.checked})}
     style={{width:20,height:20}}/>Hide from search engines</label>
  </div>
  <div style={{marginTop:12,border:'1px solid #e5e7eb',borderRadius:10,padding:'10px 14px',background:'#fff'}}>
   <div style={{color:'#1a0dab',fontSize:17,lineHeight:1.3,overflowWrap:'anywhere'}}>{title.slice(0,70)}{title.length>70?'…':''}</div>
   <div style={{color:'#006621',fontSize:13,overflowWrap:'anywhere'}}>{urlPrefix}{value.slug}</div>
   <div className="muted" style={{fontSize:13,overflowWrap:'anywhere'}}>{desc.slice(0,155)}{desc.length>155?'…':''}{desc?'':'No description yet.'}</div>
  </div>
 </div>;
}
/** Draft / Scheduled / Live picker shared by page + blog editors. */
export type PublishValue={published:boolean;publishAt:string}; // publishAt = datetime-local or ''
export function PublishFields({value,onChange}:{value:PublishValue;onChange:(v:PublishValue)=>void}){
 const uid=useId().replace(/:/g,'');
 // published:"FALSE" read Live and a garbled schedule read Live-now
 // (same trap fixed in page/blog editors). Only real true publishes;
 // an unreadable date is a draft, never Live.
 const at=typeof value?.publishAt==='string'?value.publishAt:'';
 const atMs=at?new Date(at).getTime():NaN;
 value={published:value?.published===true&&(!at||Number.isFinite(atMs)),publishAt:Number.isFinite(atMs)?at:''};
 const status=!value.published?'Draft — not visible':(atMs>Date.now()?'Scheduled':'Live');
 return <div className="row" style={{gap:14,flexWrap:'wrap',alignItems:'end',marginTop:14}}>
  <label className="row" style={{gap:8,cursor:'pointer',alignItems:'center',minHeight:44}}>
   <input type="checkbox" checked={value.published} style={{width:20,height:20}}
    onChange={e=>onChange({...value,published:e.target.checked})}/>
   Published <span className="pill">{status}</span></label>
  <div><label htmlFor={`pub-at-${uid}`}>Publish at <span className="muted">(optional — a future time schedules it; picking a time also ticks Published)</span></label>
   <input id={`pub-at-${uid}`} className="input" style={{minHeight:48,fontSize:16}} type="datetime-local" value={value.publishAt}
    onChange={e=>onChange({published:e.target.value?true:value.published,publishAt:e.target.value})}/></div>
  {value.publishAt&&new Date(value.publishAt).getFullYear()>2100&&<p role="alert" style={{color:'#b45309',fontWeight:700,margin:0}}>⚠ That publish year ({new Date(value.publishAt).getFullYear()}) looks like a typing mistake — it would stay scheduled and never go live. Check the date.</p>}
  {value.publishAt&&<button type="button" className="btn secondary small" style={{minHeight:44}}
   onClick={()=>{onChange({...value,publishAt:''});
    // This button unmounts itself; focus fell to body.
    requestAnimationFrame(()=>document.getElementById(`pub-at-${uid}`)?.focus());}}>Clear date</button>}
 </div>;
}
export const toLocalInput=(iso?:string|null)=>{
 if(!iso)return'';
 const d=new Date(iso);if(isNaN(d.getTime())||d.getFullYear()<2000||d.getFullYear()>2100)return'';
 const pad=(n:number)=>String(n).padStart(2,'0');
 return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
