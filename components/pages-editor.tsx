'use client';
import CustomSelect from './custom-select';
import {useMemo,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {PAGE_BODY_MAX,PAGE_TEMPLATES,pageStats,renderPageBody,validatePage,type StorePage} from '@/lib/pages-editor';
import {SeoFields,PublishFields,emptySeo,toLocalInput,type SeoValue,type PublishValue} from './seo-fields';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {matchPanelSearch} from './panel-search';
const B44={minHeight:44} as const;
// Corrupt pages (null row, object title, published:"FALSE", year-9999
// schedule) crashed the list or showed a draft as Live (next57).
const pstr=(v:any)=>typeof v==='string'?v:'';
function normPages(v:any):StorePage[]{if(!Array.isArray(v))return[];const seen=new Set<string>();const out:StorePage[]=[];
 for(const x of v){if(!x||typeof x!=='object'||typeof x.id!=='string'||!x.id||seen.has(x.id))continue;
  if(typeof x.title!=='string'||!x.title)continue;seen.add(x.id);
  const t=typeof x.publishAt==='string'?new Date(x.publishAt).getTime():NaN;
  const schedOk=Number.isFinite(t)&&new Date(t).getFullYear()<2100;
  out.push({id:x.id,title:x.title,slug:pstr(x.slug),body:pstr(x.body),
   // A garbled schedule must not read as Live now.
   published:x.published===true&&!(x.publishAt&&!schedOk),
   publishAt:schedOk?x.publishAt:null,
   seoTitle:pstr(x.seoTitle),seoDescription:pstr(x.seoDescription),ogImage:pstr(x.ogImage),
   noindex:x.noindex===true});}
 return out;}

const TOOLS:{label:string;title:string;wrap?:[string,string];prefix?:string;block?:string}[]=[
 {label:'H2',title:'Heading',prefix:'## '},
 {label:'H3',title:'Sub-heading',prefix:'### '},
 {label:'B',title:'Bold',wrap:['**','**']},
 {label:'I',title:'Italic',wrap:['*','*']},
 {label:'• List',title:'Bullet list',prefix:'- '},
 {label:'1. List',title:'Numbered list',prefix:'1. '},
 {label:'Quote',title:'Quote',prefix:'> '},
 {label:'Link',title:'Link',wrap:['[','](https://)']},
 {label:'— Line',title:'Divider',block:'\n---\n'},
];

export function PagesEditor({slug,pages:rawPages,canManage=true,hideCreate=false}:{slug:string;pages:StorePage[];canManage?:boolean;hideCreate?:boolean}){
 // dec31-next121: hideCreate for Policies — a template page created there
 // is not a policy, vanishes from that list, and duplicates Pages.
 // dec31-next120: staff write drafts only — Publish/Unpublish/Delete
 // always 403'd, and the saved message claimed "live" from the sent
 // flag even when the server forced a draft.
 const pages=normPages(rawPages);
 const router=useRouter();const confirmDialog=useConfirm();
 const [query,setQuery]=useState('');
 const [editing,setEditing]=useState<StorePage|null>(null); // null + open => new page
 const [open,setOpen]=useState(false);
 const [title,setTitle]=useState('');const [body,setBody]=useState('');const [published,setPublished]=useState(true);
 const [seo,setSeo]=useState<SeoValue>(emptySeo);const [pub,setPub]=useState<PublishValue>({published:true,publishAt:''});
 const [err,setErr]=useState('');const [errZone,setErrZone]=useState<'list'|'editor'>('editor');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const taRef=useRef<HTMLTextAreaElement>(null);
 const cursorPlaced=useRef(false); // toolbar before focusing body inserted at 0 (next89)
 // First-tap lock incl. confirms (busy state was stale same-tick).
 const acting=useRef(false);
 const withLock=async(fn:()=>Promise<void>)=>{if(acting.current)return;acting.current=true;
  try{await fn()}finally{acting.current=false}};
 const formRef=useRef('');formRef.current=JSON.stringify({id:editing?.id||null,title,body,seo,pub});

 const filtered=useMemo(()=>pages.filter(p=>matchPanelSearch(p.title+' '+p.slug,query)),[pages,query]);
 const stats=pageStats(body);
 const dirty=open&&(!editing?!!(title||body||seo.slug||seo.seoTitle||seo.seoDescription||seo.ogImage||seo.noindex||!pub.published||pub.publishAt):editing.title!==title||editing.body!==body||editing.published!==pub.published||toLocalInput(editing.publishAt)!==pub.publishAt||(editing.slug||'')!==seo.slug||(editing.seoTitle||'')!==seo.seoTitle||(editing.seoDescription||'')!==seo.seoDescription||(editing.ogImage||'')!==seo.ogImage||!!editing.noindex!==seo.noindex);
 const preview=useMemo(()=>renderPageBody(body),[body]);
 // Sidebar/bottom-nav leave used to discard page edits silently.
 useUnsavedGuard(!!dirty,'page edits');
 const [titleErr,setTitleErr]=useState('');

 async function start(page?:StorePage,templateKey?:string){
   if(acting.current)return;acting.current=true;
   try{
   if(dirty&&!await confirmDialog({title:'Discard unsaved changes?',description:'Your edits on this page have not been saved yet. Discarding loses them — the saved page stays as it is.',confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))return;
   const tpl=PAGE_TEMPLATES.find(t=>t.key===templateKey);
   setEditing(page||null);
   setTitle(page?page.title:(tpl?.title||''));
   setBody(page?page.body:(tpl?.body||''));
   setPublished(page?page.published:true);
   setSeo(page?{slug:page.slug,seoTitle:page.seoTitle||'',seoDescription:page.seoDescription||'',ogImage:page.ogImage||'',noindex:!!page.noindex}:emptySeo);
   setPub({published:page?page.published:true,publishAt:toLocalInput(page?.publishAt)});
   setErr('');setMsg('');setTitleErr('');cursorPlaced.current=false;setOpen(true);
   }finally{acting.current=false}
 }
 function applyTool(tool:typeof TOOLS[number]){
   const ta=taRef.current;if(!ta)return;
   // Never-focused body: selectionStart is 0, so Bold landed above the
   // first line. Append at the end until the seller places a cursor.
   const placed=cursorPlaced.current;
   const sep=placed?'':(tool.prefix||tool.block?(body&&!body.endsWith('\n')?'\n\n':''):(body&&!/\s$/.test(body)?' ':''));
   const src=body+sep;
   const s=placed?(ta.selectionStart??src.length):src.length,e=placed?(ta.selectionEnd??src.length):src.length;
   let next:string,selStart:number,selEnd:number;
   if(tool.block){
     // Divider on its own lines, padded with blank lines so it never
     // glues onto the surrounding paragraphs.
     const before=src.slice(0,s),after=src.slice(e);
     const lead=before&&!before.endsWith('\n\n')?(before.endsWith('\n')?'\n':'\n\n'):'';
     const trail=!after?'\n\n':!after.startsWith('\n\n')?(after.startsWith('\n')?'\n':'\n\n'):'';
     const insert=lead+'---'+trail;
     next=before+insert+after;selStart=selEnd=s+insert.length;
   }else if(tool.prefix){
     // Apply to every selected line; clicking again toggles the marker
     // off, and a different marker (H3 -> H2, list -> quote) is replaced
     // instead of stacking up as "## ## text".
     const lineStart=src.lastIndexOf('\n',s-1)+1;
     const effEnd=e>s&&src[e-1]==='\n'?e-1:e;
     let lineEnd=src.indexOf('\n',effEnd);if(lineEnd<0)lineEnd=src.length;
     const lines=src.slice(lineStart,lineEnd).split('\n');
     const marker=/^(?:#{1,3}\s+|[-*]\s+|\d+[.)]\s+|>\s+)/;
     const own=tool.prefix==='1. '?/^\d+[.)]\s+/
       :new RegExp('^'+tool.prefix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
     const nonEmpty=lines.filter(l=>l.trim());
     const toggleOff=nonEmpty.length>0&&nonEmpty.every(l=>own.test(l));
     let n=0;
     const out=lines.map(l=>{
       if(!l.trim())return lines.length===1?tool.prefix:l;
       const bare=l.replace(marker,'');
       if(toggleOff)return bare;
       n+=1;
       return (tool.prefix==='1. '?`${n}. `:tool.prefix)+bare;
     }).join('\n');
     next=src.slice(0,lineStart)+out+src.slice(lineEnd);
     // Keep the user's selection/caret over the same text, shifted by
     // however much the markers before it grew or shrank.
     const firstDelta=out.split('\n')[0].length-lines[0].length;
     selStart=Math.max(lineStart,s+firstDelta);
     selEnd=Math.max(selStart,e+(out.length-(lineEnd-lineStart)));
   }else{
     const [a,b]=tool.wrap!;
     const sel=src.slice(s,e);
     // Italic must not "unwrap" one asterisk of a bold **pair**.
     const boldGuard=a==='*'&&(src[s-2]==='*'||src[e+1]==='*'||sel.startsWith('**'));
     if(!boldGuard&&s>=a.length&&src.slice(s-a.length,s)===a&&src.slice(e,e+b.length)===b){
       next=src.slice(0,s-a.length)+sel+src.slice(e+b.length);
       selStart=s-a.length;selEnd=selStart+sel.length;
     }else if(!boldGuard&&sel.length>a.length+b.length&&sel.startsWith(a)&&sel.endsWith(b)){
       const inner=sel.slice(a.length,sel.length-b.length);
       next=src.slice(0,s)+inner+src.slice(e);
       selStart=s;selEnd=s+inner.length;
     }else{
       const text=sel||'text';
       next=src.slice(0,s)+a+text+b+src.slice(e);
       const urlAt=b.indexOf('https://');
       if(urlAt>=0){ // Link: select the placeholder URL so pasting replaces it
         selStart=s+a.length+text.length+urlAt;selEnd=selStart+'https://'.length;
       }else{ // keep the wrapped text selected (placeholder included) for chaining/typing
         selStart=s+a.length;selEnd=selStart+text.length;
       }
     }
   }
   setBody(next);
   requestAnimationFrame(()=>{ta.focus();ta.setSelectionRange(selStart,selEnd)});
 }
 async function save(){
   if(acting.current)return;acting.current=true;
   try{
   const v=validatePage(title,body);
   if(v){if(!title.trim()||title.trim().length>120){setTitleErr(v);setErr('');document.getElementById('page-title')?.focus();}else{setTitleErr('');setErr(v);}return}
   setTitleErr('');
   setBusy(true);setErr('');setErrZone('editor');
   const sent=formRef.current;const sentTitle=title.trim();const sentPub=pub;const wasEditing=editing;
   const url=editing?`/api/dashboard/${slug}/pages/${editing.id}`:`/api/dashboard/${slug}/pages`;
   let r:Response;try{r=await fetch(url,{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(canManage?{title:title.trim(),body,published:pub.published,publishAt:pub.publishAt?new Date(pub.publishAt).toISOString():null,...seo}:{title:title.trim(),body,published:false,publishAt:null})})}catch{setBusy(false);setErr(NETWORK_ERROR('Save page'));return}
   const d=await r.json().catch(()=>({}));setBusy(false);
   // Ghost echo (another page id/title, next89) read "Saved — live" and
   // closed the editor. API echoes the stored row: id (same when
   // editing), title and published must be this save (non-admin forced
   // draft may flip published true->false).
   const echoOk=r.ok&&d?.ok===true&&typeof d.data?.id==='string'&&d.data.id
     &&(!wasEditing||d.data.id===wasEditing.id)&&d.data.title===sentTitle
     &&typeof d.data.published==='boolean'
     &&((canManage?d.data.published===sentPub.published:d.data.published===false)||(sentPub.published&&d.data.published===false));
   if(echoOk){
     if(formRef.current!==sent){
       // Typing during the save stays open and dirty, not eaten/false-live.
       const savedId=wasEditing?.id||d.data?.id||d.id;
       if(savedId)setEditing({...(wasEditing||{}),id:savedId,title:sentTitle,body:JSON.parse(sent).body,
         slug:JSON.parse(sent).seo.slug||wasEditing?.slug||'',published:sentPub.published,
         publishAt:sentPub.publishAt?new Date(sentPub.publishAt).toISOString():null,
         seoTitle:JSON.parse(sent).seo.seoTitle,seoDescription:JSON.parse(sent).seo.seoDescription,
         ogImage:JSON.parse(sent).seo.ogImage,noindex:JSON.parse(sent).seo.noindex} as StorePage);
       setMsg(`Saved “${sentTitle}” — your newer edits are not saved yet.`+(savedId?'':' Saving again creates another copy, so check the list first.'));
     }else{
       const live=d.data.published===true;
       setMsg(`Saved “${sentTitle}”${live?(d.data.publishAt&&new Date(d.data.publishAt).getTime()>Date.now()?' — scheduled.':' — live on your store.'):' as a draft (hidden from customers).'}`);
       setOpen(false);setEditing(null);
     }
     router.refresh()}
   else setErr(r.ok
     ?'Save could not be confirmed — check the page list below before saving again, so you do not get two copies. Your edits are still here.'
     :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Save page'}));
   }finally{acting.current=false}
 }
 async function duplicate(page:StorePage){
   if(acting.current)return;acting.current=true;
   try{
   setBusy(true);setMsg('');setErr('');
   let r:Response;try{r=await fetch(`/api/dashboard/${slug}/pages`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:page.title+' copy',body:page.body,published:false,seoTitle:page.seoTitle||'',seoDescription:page.seoDescription||'',ogImage:page.ogImage||'',noindex:!!page.noindex})})}
   catch{setBusy(false);setErrZone('list');setErr(NETWORK_ERROR('Duplicate page')+' No copy was made.');return}
   const d=await r.json().catch(()=>({}));setBusy(false);
   if(r.ok&&d?.ok===true&&typeof d.data?.id==='string'&&d.data.id&&d.data.id!==page.id&&d.data.title===page.title+' copy'&&d.data.published===false){setMsg(`Duplicated “${page.title}” as a draft.`);router.refresh()}
   else{setErrZone('list');setErr(r.ok?'Copy could not be confirmed — check the page list before copying again.':humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Duplicate page'}))}
   }finally{acting.current=false}
 }
 async function del(page:StorePage){
   if(acting.current)return;acting.current=true;
   try{
   const atTap=formRef.current;
   if(!await confirmDialog({title:`Delete page “${page.title}”?`,description:'Customers will no longer see it and its link will stop working. This cannot be undone.'+(editing?.id===page.id&&dirty?' The unsaved edits open in the editor will be discarded too.':''),confirmLabel:'Delete page',cancelLabel:'Keep page',danger:true}))return;
   setBusy(true);setMsg('');let r:Response;try{r=await fetch(`/api/dashboard/${slug}/pages/${page.id}`,{method:'DELETE'})}
   catch{setBusy(false);setErrZone('list');setErr(NETWORK_ERROR('Delete page')+' The page is still there.');return}
   const d=await r.json().catch(()=>({}));setBusy(false);
   if(r.ok&&d?.ok===true){setMsg(`Deleted “${page.title}”.`);
     if(editing?.id===page.id){
       // Typing during the delete is kept as a new unsaved page.
       if(formRef.current!==atTap){setEditing(null);setMsg(`Deleted “${page.title}” — what you typed is kept above as a new unsaved page.`);}
       else{setOpen(false);setEditing(null)}}
     router.refresh()}
   else{setErrZone('list');setErr(humanError({status:r.status,server:d.error,action:'Delete page',dataSafe:'The page is still there — nothing was deleted.'}))}
   }finally{acting.current=false}
 }
 async function togglePublished(page:StorePage){
   if(acting.current)return;acting.current=true;
   try{
   const atTap=formRef.current;
   const scheduled=!!(page.published&&page.publishAt&&new Date(page.publishAt).getTime()>Date.now());
   // Taking a live page down (or cancelling its schedule) asks first;
   // cancel = nothing sent. Publish now clears any old schedule, so it
   // really goes live instead of silently re-scheduling.
   if(page.published&&!await confirmDialog({title:scheduled?`Cancel schedule for “${page.title}”?`:`Unpublish “${page.title}”?`,description:(scheduled?'It will not go live on its own. It stays a draft until you publish it.':'Customers will no longer see this page until you publish it again.')+(editing?.id===page.id?' The editor will close so it cannot re-save the old status'+(dirty?' — its unsaved edits will be discarded.':'.'):''),confirmLabel:scheduled?'Cancel schedule':'Unpublish',cancelLabel:scheduled?'Keep schedule':'Keep it live',danger:true}))return;
   setBusy(true);
   let r:Response;try{r=await fetch(`/api/dashboard/${slug}/pages/${page.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({published:!page.published,publishAt:null})})}
   catch{setBusy(false);setErrZone('list');setErr(NETWORK_ERROR('Change visibility')+' Visibility did not change.');return}
   const d=await r.json().catch(()=>({}));setBusy(false);
   if(r.ok&&d?.ok===true&&d.data?.id===page.id&&d.data?.published===!page.published){setMsg(scheduled?`Schedule cancelled — “${page.title}” is a draft.` : page.published?`“${page.title}” is now a draft — hidden from customers.`:`“${page.title}” is live on your store.`);
     if(editing?.id===page.id){
       if(formRef.current!==atTap){setEditing(null);setMsg(`Visibility changed — what you typed is kept above as a new unsaved page.`);}
       else{setOpen(false);setEditing(null)}}
     router.refresh()}else{setErrZone('list');setErr(r.ok?'Visibility change could not be confirmed — refresh and check the status below.':humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Change visibility',dataSafe:'Visibility did not change.'}));}
   }finally{acting.current=false}
 }

 return <div>
  <div className="row between" style={{margin:'18px 0',flexWrap:'wrap',gap:10,width:'100%'}}>
   <span className="muted">{pages.length} page{pages.length===1?'':'s'} · {pages.filter(p=>p.published&&!(p.publishAt&&new Date(p.publishAt).getTime()>Date.now())).length} live{pages.some(p=>p.published&&p.publishAt&&new Date(p.publishAt).getTime()>Date.now())?` · ${pages.filter(p=>p.published&&p.publishAt&&new Date(p.publishAt).getTime()>Date.now()).length} scheduled`:''}</span>
   <div className="row" style={{gap:8,flexWrap:'wrap',flex:'1 1 auto',minWidth:0,width:'auto'}}>
    <input dir="auto" className="input" style={{flex:'1 1 auto',minWidth:0,width:'auto',minHeight:44}} placeholder="Search pages…" aria-label="Search pages" value={query} onChange={e=>{setQuery(e.target.value);setMsg('');if(errZone==='list')setErr('');}}/>
    {!hideCreate&&<CustomSelect className="input" style={{width:190}} value="" disabled={busy} onChange={e=>{if(e.target.value)start(undefined,e.target.value)}} aria-label="New page from template">
     <option value="">+ New page from template…</option>
     {PAGE_TEMPLATES.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
    </CustomSelect>}
   </div>
  </div>
  {msg&&<div className="success" role="status">{msg}</div>}
  {err&&errZone==='list'&&<div className="error" role="alert">{err}</div>}

  {open&&<div className="card" style={{marginBottom:20}}>
   <div className="row between" style={{flexWrap:'wrap',gap:8}}>
    <h3 style={{margin:0}}>{editing?`Edit page`:'New page'}</h3>
   </div>
   <label htmlFor="page-title" style={{display:'block',marginTop:14}}>Title</label>
   <input id="page-title" className="input" value={title} maxLength={120} placeholder="e.g. About us" aria-invalid={!!titleErr} aria-describedby={titleErr?'page-title-err':undefined} onChange={e=>{setTitle(e.target.value);setTitleErr('')}}/>
   {titleErr&&<p id="page-title-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{titleErr}</p>}
   <p className="muted" style={{fontSize:13,margin:'6px 0 0'}}>Renaming the title never changes the page link — edit the link name below if you want a new one (the old link still works).</p>

   <label htmlFor="page-body" style={{display:'block',marginTop:16}}>Content</label>
   <div className="row" style={{gap:6,flexWrap:'wrap',marginBottom:8}}>
    {TOOLS.map(t=><button key={t.label} type="button" title={t.title} aria-label={t.title} style={B44} className="btn secondary small" onClick={()=>applyTool(t)}>{t.label}</button>)}
   </div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:16}}>
    <div>
     <textarea ref={taRef} id="page-body" className="input" rows={16} value={body} onFocus={()=>{cursorPlaced.current=true}} onSelect={()=>{cursorPlaced.current=true}} onChange={e=>setBody(e.target.value)}
       placeholder={'Write your page here.\n\n## A heading\n- A bullet point\n**Bold text** and [a link](https://example.com)'}/>
     <p className="muted" style={{fontSize:13,color:stats.chars>PAGE_BODY_MAX?'#dc2626':undefined}}>
      {stats.words} words · {stats.chars}/{PAGE_BODY_MAX} characters · ~{stats.readingMinutes} min read
     </p>
    </div>
    <div>
     <p className="muted" style={{margin:'0 0 8px',fontSize:13}}>Live preview — exactly how customers see it</p>
     <div style={{border:'1px solid #e5e7eb',borderRadius:12,padding:'4px 18px 14px',minHeight:200,lineHeight:1.7,overflowWrap:'anywhere'}}>
      <h1 style={{fontSize:28}}>{title||'Untitled page'}</h1>
      {body.trim()? <div className="sv-prose" dangerouslySetInnerHTML={{__html:preview}}/> : <p className="muted">Nothing written yet.</p>}
     </div>
    </div>
   </div>

   {!canManage&&<p className="muted" role="status">Staff draft mode — publishing and SEO are owner/admin only. Your page saves as a hidden draft.</p>}
   <fieldset disabled={!canManage} style={{border:0,padding:0,margin:0,minWidth:0}}>
   <PublishFields value={pub} onChange={v=>{setPub(v);setPublished(v.published)}}/>
   <SeoFields value={seo} onChange={setSeo} fallbackTitle={title}
    fallbackDescription={body.replace(/[#>*`]/g,'').slice(0,155)} urlPrefix={`/s/${slug}/pages/`}/>
   </fieldset>
   {err&&errZone==='editor'&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
   <div className="row" style={{marginTop:16,gap:8}}>
    <button className="btn" style={B44} disabled={busy} onClick={save}>{busy?'Saving…':'Save page'}</button>
    {(editing||dirty)&&<SaveStatus busy={busy} dirty={dirty}/>}
    <button className="btn secondary" style={B44} disabled={busy} onClick={()=>withLock(async()=>{if(!dirty||await confirmDialog({title:'Discard unsaved changes?',description:'Your edits on this page have not been saved yet. Discarding loses them — the saved page stays as it is.',confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true})){setOpen(false);setEditing(null)}})}>Cancel</button>
   </div>
  </div>}

  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {filtered.length===0?<p className="muted" style={{padding:16}}>{pages.length?<>No pages match your search. <button type="button" className="btn secondary small" style={B44} onClick={()=>setQuery('')}>Clear search</button></>:hideCreate?'No policies yet.':'No pages yet. Create an About, Contact or policy page from a template above — published pages appear in your store footer.'}</p>:
   <table><thead><tr><th>Title</th><th>Address</th><th>Status</th><th>Words</th><th>Actions</th></tr></thead>
   <tbody>{filtered.map(p=><tr key={p.id}>
    <td style={{overflowWrap:'anywhere'}}><strong>{p.title}</strong></td>
    <td data-label="Address" className="muted" style={{overflowWrap:'anywhere'}}>/pages/{p.slug}</td>
    <td><span className="pill">{!p.published?'Draft':(p.publishAt&&new Date(p.publishAt).getTime()>Date.now()?'Scheduled':'Live')}</span></td>
    <td data-label="Words">{pageStats(p.body).words}</td>
    <td><div className="row" style={{gap:6,flexWrap:'wrap'}}>
     {(canManage||!p.published)&&<button className="btn secondary small" style={B44} disabled={busy} onClick={()=>start(p)}>Edit</button>}
     <button className="btn secondary small" style={B44} disabled={busy} onClick={()=>duplicate(p)}>Duplicate</button>
     {canManage&&<button className="btn secondary small" style={B44} disabled={busy} onClick={()=>togglePublished(p)}>{p.published?(p.publishAt&&new Date(p.publishAt).getTime()>Date.now()?'Cancel schedule':'Unpublish'):'Publish now'}</button>}
     <a className="btn secondary small" style={B44} href={`/s/${encodeURIComponent(slug)}/pages/${encodeURIComponent(p.slug)}`} target="_blank" rel="noreferrer" title={p.published?'':'Draft — customers cannot open this link yet'}>{!p.published?'View draft':(p.publishAt&&new Date(p.publishAt).getTime()>Date.now()?'View scheduled':'View')}</a>
     {canManage&&<button className="btn danger small" style={B44} disabled={busy} onClick={()=>del(p)}>Delete</button>}
    </div></td></tr>)}</tbody></table>}
  </div>
 </div>;
}
