'use client';
/** Shared "Search listing" block (FEATURE-PARITY §12): slug, SEO title /
 * description with counters + Google-style preview, social image, hide from
 * search engines. Used by page + blog editors. Minimal text. */
export type SeoValue={slug:string;seoTitle:string;seoDescription:string;ogImage:string;noindex:boolean};
export const emptySeo:SeoValue={slug:'',seoTitle:'',seoDescription:'',ogImage:'',noindex:false};
export function SeoFields({value,onChange,fallbackTitle,fallbackDescription,urlPrefix,slugLocked}:
 {value:SeoValue;onChange:(v:SeoValue)=>void;fallbackTitle:string;fallbackDescription?:string;
  urlPrefix:string;slugLocked?:boolean}){
 const set=(p:Partial<SeoValue>)=>onChange({...value,...p});
 const title=value.seoTitle.trim()||fallbackTitle||'Untitled';
 const desc=value.seoDescription.trim()||(fallbackDescription||'').slice(0,155);
 return <div style={{border:'1px solid #eceaf4',borderRadius:12,padding:14,marginTop:16}}>
  <b>Search listing</b>
  <div className="form-grid" style={{marginTop:10}}>
   <div><label>Web address (slug)</label>
    <input className="input" value={value.slug} disabled={slugLocked}
     placeholder="made-from-title" onChange={e=>set({slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g,'-')})}/>
    <p className="muted" style={{fontSize:12,margin:'4px 0 0'}}>{urlPrefix}{value.slug||'…'} — changing it redirects the old address automatically.</p></div>
   <div><label>SEO title <span className="muted">({value.seoTitle.length}/60)</span></label>
    <input className="input" value={value.seoTitle} maxLength={200} placeholder={fallbackTitle}
     onChange={e=>set({seoTitle:e.target.value})}/></div>
  </div>
  <label style={{display:'block',marginTop:10}}>SEO description <span className="muted">({value.seoDescription.length}/155)</span></label>
  <textarea className="input" rows={2} value={value.seoDescription} maxLength={400}
   placeholder="Shown under your title on Google. Blank = automatic."
   onChange={e=>set({seoDescription:e.target.value})}/>
  <div className="form-grid" style={{marginTop:10}}>
   <div><label>Social image URL</label>
    <input className="input" value={value.ogImage} placeholder="https://… (blank = automatic)"
     onChange={e=>set({ogImage:e.target.value})}/></div>
   <label className="row" style={{gap:8,alignItems:'center',alignSelf:'end',cursor:'pointer'}}>
    <input type="checkbox" checked={value.noindex} onChange={e=>set({noindex:e.target.checked})}
     style={{width:18,height:18}}/>Hide from search engines</label>
  </div>
  <div style={{marginTop:12,border:'1px solid #e5e7eb',borderRadius:10,padding:'10px 14px',background:'#fff'}}>
   <div style={{color:'#1a0dab',fontSize:17,lineHeight:1.3}}>{title.slice(0,70)}</div>
   <div style={{color:'#006621',fontSize:13}}>{urlPrefix}{value.slug}</div>
   <div className="muted" style={{fontSize:13}}>{desc||'No description yet.'}</div>
  </div>
 </div>;
}
/** Draft / Scheduled / Live picker shared by page + blog editors. */
export type PublishValue={published:boolean;publishAt:string}; // publishAt = datetime-local or ''
export function PublishFields({value,onChange}:{value:PublishValue;onChange:(v:PublishValue)=>void}){
 const status=!value.published?'draft':(value.publishAt&&new Date(value.publishAt).getTime()>Date.now()?'scheduled':'live');
 return <div className="row" style={{gap:14,flexWrap:'wrap',alignItems:'end',marginTop:14}}>
  <label className="row" style={{gap:8,cursor:'pointer',alignItems:'center'}}>
   <input type="checkbox" checked={value.published} style={{width:18,height:18}}
    onChange={e=>onChange({...value,published:e.target.checked})}/>
   Published <span className="pill">{status}</span></label>
  <div><label>Publish at <span className="muted">(optional — future = scheduled, past = backdated)</span></label>
   <input className="input" type="datetime-local" value={value.publishAt}
    onChange={e=>onChange({published:true,publishAt:e.target.value})}/></div>
  {value.publishAt&&<button type="button" className="btn secondary small"
   onClick={()=>onChange({...value,publishAt:''})}>Clear date</button>}
 </div>;
}
export const toLocalInput=(iso?:string|null)=>{
 if(!iso)return'';
 const d=new Date(iso);if(isNaN(d.getTime()))return'';
 const pad=(n:number)=>String(n).padStart(2,'0');
 return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
