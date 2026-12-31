'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
const B44={minHeight:44} as const;
import {useRouter} from 'next/navigation';
import {renderBlogBody,autoExcerpt,readingMinutes,postDate} from '@/lib/blog';
import {SeoFields,PublishFields,emptySeo,toLocalInput,type SeoValue,type PublishValue} from './seo-fields';
import CustomSelect from './custom-select';
import {matchPanelSearch} from './panel-search';
/** Seller blog editor (FEATURE-PARITY §12): toolbar + live preview (exact
 * storefront renderer), excerpt, featured image + alt, author, tags,
 * draft/scheduled/live, SEO listing, duplicate, bulk publish/unpublish/
 * delete, search + status filter. Posts API = dashboard resource route. */
export type StorePost={id:string;title:string;slug:string;excerpt:string;body:string;image:string;
 imageAlt?:string;authorName?:string;tags?:string;published:boolean;publishAt?:string|null;
 seoTitle?:string;seoDescription?:string;ogImage?:string;noindex?:boolean;createdAt:string;updatedAt?:string};
const TOOLS:{label:string;title:string;wrap?:[string,string];prefix?:string;block?:string}[]=[
 {label:'H2',title:'Heading',prefix:'## '},{label:'H3',title:'Sub-heading',prefix:'### '},
 {label:'B',title:'Bold',wrap:['**','**']},{label:'I',title:'Italic',wrap:['*','*']},
 {label:'• List',title:'Bullet list',prefix:'- '},{label:'1. List',title:'Numbered list',prefix:'1. '},
 {label:'Quote',title:'Quote',prefix:'> '},{label:'Link',title:'Link (internal /shop or https://)',wrap:['[','](/shop)']},
 {label:'Image',title:'Image ![alt](url)',block:'\n![Alt text](https://)\n'},
 {label:'Table',title:'Table',block:'\n| Item | Price |\n| --- | --- |\n| Example | 100 |\n'},
 {label:'— Line',title:'Divider',block:'\n---\n'},
];
const statusOf=(p:StorePost)=>p.published!==true?'Draft':
 (p.publishAt&&!isNaN(new Date(p.publishAt).getTime())&&new Date(p.publishAt).getTime()>Date.now()?'Scheduled':'Live');
const pStr=(v:any)=>typeof v==='string'?v:'';
export function BlogEditor({slug,posts:rawPosts,canManage=true}:{slug:string;posts:StorePost[];canManage?:boolean}){
 // dec31-next120: staff write drafts only — bulk publish/unpublish/
 // delete and row Delete always 403'd for them.
 // Corrupt rows (null, object title, published:"FALSE", garbled date,
 // dup ids) crashed the editor or showed a draft as Live.
 const seenPost=new Set<string>();
 const posts:StorePost[]=(Array.isArray(rawPosts)?rawPosts:[]).filter((p:any)=>{
  if(!p||typeof p!=='object'||typeof p.id!=='string'||seenPost.has(p.id))return false;
  seenPost.add(p.id);return true;}).map((p:any)=>{const d=new Date(p.publishAt);
  const garbled=!!p.publishAt&&(isNaN(d.getTime())||d.getFullYear()>2100);
  return {...p,title:pStr(p.title)||'Untitled post',slug:pStr(p.slug),excerpt:pStr(p.excerpt),
   body:pStr(p.body),image:pStr(p.image),imageAlt:pStr(p.imageAlt),authorName:pStr(p.authorName),
   tags:pStr(p.tags),seoTitle:pStr(p.seoTitle),seoDescription:pStr(p.seoDescription),
   ogImage:pStr(p.ogImage),noindex:p.noindex===true,
   published:p.published===true&&!garbled,publishAt:garbled?null:(p.publishAt||null),
   createdAt:(()=>{const c=new Date(p.createdAt);
    return pStr(p.createdAt)&&!isNaN(c.getTime())&&c.getFullYear()<=2100?p.createdAt:'';})()};});
 const router=useRouter();const confirmDialog=useConfirm();
 const [query,setQuery]=useState('');const [filter,setFilter]=useState('all');
 const [editing,setEditing]=useState<StorePost|null>(null);const [open,setOpen]=useState(false);
 const [title,setTitle]=useState('');const [excerpt,setExcerpt]=useState('');const [body,setBody]=useState('');
 const [image,setImage]=useState('');const [imageAlt,setImageAlt]=useState('');
 const [authorName,setAuthorName]=useState('');const [tags,setTags]=useState('');
 const [seo,setSeo]=useState<SeoValue>(emptySeo);
 const [pub,setPub]=useState<PublishValue>({published:true,publishAt:''});
 const [err,setErr]=useState('');const [errZone,setErrZone]=useState<'editor'|'list'>('list');
 const [titleErr,setTitleErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 // Row results (duplicate/delete/bulk) belong by the table, save results
 // in the editor — one shared line put row errors above Save, far away.
 const fail=(zone:'editor'|'list',text:string)=>{setErrZone(zone);setErr(text)};
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const taRef=useRef<HTMLTextAreaElement>(null);
 // First-tap lock incl. confirms (busy state was stale same-tick).
 const acting=useRef(false);
 const withLock=async(fn:()=>Promise<void>)=>{if(acting.current)return;acting.current=true;
  try{await fn()}finally{acting.current=false}};
 const formRef=useRef('');formRef.current=JSON.stringify({id:editing?.id||null,title,excerpt,body,image,imageAlt,authorName,tags,seo,pub});
 // Selection pruned to posts that still exist (no ghost bulk bar).
 useEffect(()=>{setSelected(prev=>{const ids=new Set(posts.map(p=>p.id));
   const next=new Set([...prev].filter(id=>ids.has(id)));
   return next.size===prev.size?prev:next;});},[posts]);
 const filtered=useMemo(()=>posts.filter(p=>
  (filter==='all'||statusOf(p).toLowerCase()===filter)&&
  matchPanelSearch(p.title+' '+p.slug+' '+(p.tags||''),query)),[posts,query,filter]);
 const words=body.trim()?body.trim().split(/\s+/).length:0;
 const dirty=open&&(!editing?!!(title||body||excerpt||image||imageAlt||authorName||tags||seo.slug||seo.seoTitle||seo.seoDescription||seo.ogImage||seo.noindex||!pub.published||pub.publishAt):editing.title!==title||editing.body!==body||editing.excerpt!==excerpt||editing.image!==image||(editing.imageAlt||'')!==imageAlt||(editing.authorName||'')!==authorName||(editing.tags||'')!==tags||editing.published!==pub.published||toLocalInput(editing.publishAt)!==pub.publishAt||(editing.slug||'')!==seo.slug||(editing.seoTitle||'')!==seo.seoTitle||(editing.seoDescription||'')!==seo.seoDescription||(editing.ogImage||'')!==seo.ogImage||!!editing.noindex!==seo.noindex);
 useUnsavedGuard(dirty,'blog post edits');
 // A save error stayed on screen while the seller typed the fix.
 useEffect(()=>{if(errZone==='editor')setErr('')},
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [title,excerpt,body,image,imageAlt,authorName,tags,seo,pub]);
 async function discardGuard(){
  return !dirty||await confirmDialog({title:'Discard unsaved changes?',description:'Your edits on this post have not been saved yet. Discarding loses them — the saved post stays as it is.',confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true});
 }
 async function start(post?:StorePost){
  if(acting.current)return;acting.current=true;
  try{
  if(!await discardGuard())return;
  setEditing(post||null);
  setTitle(post?.title||'');setExcerpt(post?.excerpt||'');setBody(post?.body||'');
  setImage(post?.image||'');setImageAlt(post?.imageAlt||'');
  setAuthorName(post?.authorName||'');setTags(post?.tags||'');
  setSeo(post?{slug:post.slug,seoTitle:post.seoTitle||'',seoDescription:post.seoDescription||'',
   ogImage:post.ogImage||'',noindex:!!post.noindex}:emptySeo);
  setPub({published:post?post.published:true,publishAt:toLocalInput(post?.publishAt)});
  setErr('');setTitleErr('');setMsg('');setOpen(true);
  // The editor opens above the table: on a phone, tapping Edit on a low
  // row looked like nothing happened. Bring the editor to the seller.
  requestAnimationFrame(()=>document.getElementById('blog-editor-card')
   ?.scrollIntoView({behavior:'smooth',block:'start'}));
  }finally{acting.current=false}
 }
 function applyTool(tool:typeof TOOLS[number]){
  const ta=taRef.current;if(!ta)return;
  const s=ta.selectionStart??body.length,e=ta.selectionEnd??body.length;
  let next:string,selStart:number,selEnd:number;
  if(tool.block){
   const before=body.slice(0,s),after=body.slice(e);
   next=before+tool.block+after;selStart=s+2;selEnd=s+tool.block.length-1;
  }else if(tool.prefix){
   const lineStart=body.lastIndexOf('\n',s-1)+1;
   next=body.slice(0,lineStart)+tool.prefix+body.slice(lineStart);
   selStart=s+tool.prefix.length;selEnd=e+tool.prefix.length;
  }else{
   const [a,b]=tool.wrap!;const sel=body.slice(s,e)||'text';
   next=body.slice(0,s)+a+sel+b+body.slice(e);
   selStart=s+a.length;selEnd=selStart+sel.length;
  }
  setBody(next);
  requestAnimationFrame(()=>{ta.focus();ta.setSelectionRange(selStart,selEnd)});
 }
 async function save(){
  if(acting.current)return;acting.current=true;
  try{
  if(!title.trim()){setTitleErr('Give the post a title — shoppers see it as the headline.');document.getElementById('post-title')?.focus();return}
  setBusy(true);setErr('');setTitleErr('');
  const sent=formRef.current;const sentTitle=title.trim();const wasEditing=editing;
  const payload:any=canManage?{title:title.trim(),excerpt,body,image,imageAlt,authorName,tags,
   published:pub.published,publishAt:pub.publishAt?new Date(pub.publishAt).toISOString():null,...seo}
   :{title:title.trim(),excerpt,body,image,imageAlt,authorName,tags,published:false,publishAt:null};
  let r:Response;try{r=await fetch(editing?`/api/dashboard/${slug}/posts/${editing.id}`:`/api/dashboard/${slug}/posts`,
   {method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})}
  catch{setBusy(false);fail('editor',NETWORK_ERROR('Save post'));return}
  const d=await r.json().catch(()=>({}));setBusy(false);
  // Save must echo this post — an echo naming another post/title
  // closed the editor as "Saved" and ate the writing (next78).
  // Non-admin saves are forced draft server-side, so published may
  // only flip true->false, never the other way.
  const echoPost=d?.data&&typeof d.data==='object'?d.data:d;
  const echoOk=r.ok&&d?.ok===true&&typeof echoPost?.id==='string'&&!!echoPost.id
   &&echoPost.title===sentTitle
   &&(wasEditing?echoPost.id===wasEditing.id:!posts.some(p=>p.id===echoPost.id))
   &&(echoPost.published===payload.published
     ||(payload.published===true&&echoPost.published===false))
   &&(!(echoPost.published===true&&payload.publishAt)
     ||new Date(echoPost.publishAt).getTime()===new Date(payload.publishAt).getTime());
  if(echoOk){
   if(formRef.current!==sent){
    // Typing during the save stays open and dirty, not eaten.
    const savedId=wasEditing?.id||d.data?.id||d.id;const s=JSON.parse(sent);
    if(savedId)setEditing({...(wasEditing||{}),id:savedId,title:sentTitle,excerpt:s.excerpt,body:s.body,
     image:s.image,imageAlt:s.imageAlt,authorName:s.authorName,tags:s.tags,
     slug:s.seo.slug||wasEditing?.slug||'',published:s.pub.published,
     publishAt:s.pub.publishAt?new Date(s.pub.publishAt).toISOString():null,
     seoTitle:s.seo.seoTitle,seoDescription:s.seo.seoDescription,ogImage:s.seo.ogImage,
     noindex:s.seo.noindex,createdAt:wasEditing?.createdAt||new Date().toISOString()} as StorePost);
    setMsg(`Saved “${sentTitle}” — your newer edits are not saved yet.`+(savedId?'':' Saving again creates another copy, so check the list first.'));
   }else{
    setMsg(`Saved “${sentTitle}” — ${statusOf({...payload,published:echoPost.published,publishAt:echoPost.publishAt??payload.publishAt} as any).toLowerCase()}.`);
    setOpen(false);setEditing(null);
   }
   router.refresh()}
  else fail('editor',r.ok&&d?.ok===true
   ?'Saved could not be confirmed — check the list before saving again. Your writing is kept.'
   :humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Save post'}));
  }finally{acting.current=false}
 }
 async function duplicate(post:StorePost){
  if(acting.current)return;acting.current=true;
  try{
  setBusy(true);setErr('');setMsg('');
  let r:Response;try{r=await fetch(`/api/dashboard/${slug}/posts`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({title:post.title+' copy',excerpt:post.excerpt,body:post.body,image:post.image,
    imageAlt:post.imageAlt||'',authorName:post.authorName||'',tags:post.tags||'',published:false})})}
  catch{setBusy(false);fail('list',NETWORK_ERROR('Duplicate post')+' No copy was made.');return}
  const d=await r.json().catch(()=>({}));setBusy(false);
  const dupEcho=d?.data&&typeof d.data==='object'?d.data:d;
  if(r.ok&&d?.ok===true&&typeof dupEcho?.id==='string'&&dupEcho.id&&dupEcho.id!==post.id
   &&!posts.some(p=>p.id===dupEcho.id)&&dupEcho.title===post.title+' copy'
   &&dupEcho.published===false){setMsg(`Duplicated “${post.title}” as a draft.`);router.refresh()}
  else{fail('list',r.ok&&d?.ok===true?'Duplicated could not be confirmed — check the list before duplicating again.'
   :humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Duplicate post'}))}
  }finally{acting.current=false}
 }
 async function del(post:StorePost){
  if(acting.current)return;acting.current=true;
  try{
  const atTap=formRef.current;
  const openHere=!!(editing&&open&&editing.id===post.id);
  if(!await confirmDialog({title:`Delete post “${post.title}”?`,description:'Customers will no longer see it and its link will stop working. This cannot be undone.'+(openHere?(dirty?' Your unsaved edits to it in the editor will be discarded and the editor will close.':' The editor open above will close.'):''),confirmLabel:'Delete post',cancelLabel:'Keep post',danger:true}))return;
  setBusy(true);setErr('');setMsg('');let r:Response;try{r=await fetch(`/api/dashboard/${slug}/posts/${post.id}`,{method:'DELETE'})}
  catch{setBusy(false);fail('list',NETWORK_ERROR('Delete post')+' The post is still there.');return}
  const d=await r.json().catch(()=>({}));setBusy(false);
  if(r.ok&&d?.ok===true){setMsg(`Deleted “${post.title}”.`);
   if(editing?.id===post.id){
    if(formRef.current!==atTap){setEditing(null);setMsg(`Deleted “${post.title}” — what you typed is kept above as a new unsaved post.`);}
    else{setOpen(false);setEditing(null)}}
   router.refresh()}
  else{fail('list',humanError({status:r.status,server:d.error,action:'Delete post',dataSafe:'The post is still there — nothing was deleted.'}))}
  }finally{acting.current=false}
 }
 async function bulk(action:'publish'|'unpublish'|'delete'){
  const ids=[...selected];if(!ids.length||acting.current)return;acting.current=true;
  try{
  const atTap=formRef.current;
  const n=ids.length,one=n===1;
  const sched=action==='publish'?posts.filter(p=>ids.includes(p.id)&&statusOf(p)==='Scheduled'):[];
  const openHit=!!(editing&&open&&ids.includes(editing.id));
  const openNote=openHit?(dirty?' The post open in the editor is included — its unsaved edits will be discarded and the editor will close.':' The post open in the editor is included — the editor will close so it cannot re-save the old status.'):'';
  // Every bulk action confirms first; cancel = nothing is sent.
  const ok=action==='delete'
   ?await confirmDialog({title:`Delete ${n} post${one?'':'s'}?`,description:'Customers will no longer see them and their links will stop working. This cannot be undone.'+openNote,confirmLabel:'Delete posts',cancelLabel:'Keep posts',danger:true})
   :action==='publish'
   ?await confirmDialog({title:`Publish ${n} post${one?'':'s'} now?`,description:(sched.length?`${sched.length} of them ${sched.length===1?'is':'are'} scheduled — publishing clears the schedule and they go live immediately, not on their planned date.`:'They go live on your store immediately.')+openNote,confirmLabel:'Publish now',cancelLabel:'Not yet'})
   :await confirmDialog({title:`Unpublish ${n} post${one?'':'s'}?`,description:'Customers will no longer see them until you publish again. The posts and their content are kept.'+openNote,confirmLabel:'Unpublish',cancelLabel:'Keep live'});
  if(!ok)return;
  setBusy(true);setErr('');setMsg('');
  const failed:string[]=[];
  for(const id of ids){
   try{
    const r=action==='delete'?await fetch(`/api/dashboard/${slug}/posts/${id}`,{method:'DELETE'})
     :await fetch(`/api/dashboard/${slug}/posts/${id}`,{method:'PATCH',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({published:action==='publish',...(action==='publish'?{publishAt:null}:{})})});
    const d=await r.json().catch(()=>({}));
    const bulkEcho=d?.data&&typeof d.data==='object'?d.data:d;
    if(!r.ok||d?.ok!==true||(action!=='delete'
     &&!(bulkEcho?.id===id&&bulkEcho.published===(action==='publish'))))failed.push(id);
   }catch{failed.push(id)/* counted below — never claim a bulk action fully worked */}
  }
  const done=n-failed.length;
  setBusy(false);
  // Only the failed posts stay selected, so a retry never re-acts on done ones.
  setSelected(new Set(failed));
  if(openHit&&!(editing&&failed.includes(editing.id))){
   if(formRef.current!==atTap)setEditing(null);
   else{setOpen(false);setEditing(null)}}
  router.refresh();
  const verb=action==='delete'?'Deleted':action==='publish'?'Published':'Unpublished';
  if(!failed.length)setMsg(`${verb} ${done} post${done===1?'':'s'}.`);
  else fail('list',`${verb} ${done} of ${n} posts — the ${failed.length} that did not go through ${failed.length===1?'is':'are'} unchanged and still selected. Try those again.`);
  }finally{acting.current=false}
 }
 const toggleSel=(id:string)=>setSelected(prev=>{const n=new Set(prev);
  if(n.has(id))n.delete(id);else n.add(id);return n});
 return <div>
  <div className="row between" style={{margin:'18px 0',flexWrap:'wrap',gap:10,width:'100%'}}>
   <span className="muted">Showing {filtered.length} of {posts.length} post{posts.length===1?'':'s'} · {posts.filter(p=>statusOf(p)==='Live').length} live
    {posts.some(p=>statusOf(p)==='Scheduled')?` · ${posts.filter(p=>statusOf(p)==='Scheduled').length} scheduled`:''}</span>
   <div className="sv-filter-row" style={{gap:8}}>
    <input dir="auto" className="input" placeholder="Search…" aria-label="Search posts" value={query} onChange={e=>{setQuery(e.target.value);setMsg('');if(errZone==='list')setErr('');}}/>
    <CustomSelect className="input" value={filter} onChange={e=>{setFilter(e.target.value);setMsg('');if(errZone==='list')setErr('');}} aria-label="Filter by status">
     <option value="all">All statuses</option><option value="live">Live</option>
     <option value="draft">Draft</option><option value="scheduled">Scheduled</option>
    </CustomSelect>
    <button type="button" className="btn" disabled={busy} onClick={()=>start()}>+ New post</button>
   </div>
  </div>
  {!open&&msg&&<div className="success" role="status">{msg}</div>}
  {canManage&&selected.size>0&&<div className="row" style={{gap:8,marginBottom:12,flexWrap:'wrap'}}>
   <b>{selected.size} selected{selected.size>filtered.filter(p=>selected.has(p.id)).length?` (${selected.size-filtered.filter(p=>selected.has(p.id)).length} hidden by search/filter — still included)`:''}</b>
   <button type="button" className="btn secondary small" style={B44} disabled={busy} onClick={()=>bulk('publish')}>Publish</button>
   <button type="button" className="btn secondary small" style={B44} disabled={busy} onClick={()=>bulk('unpublish')}>Unpublish</button>
   <button type="button" className="btn danger small" style={B44} disabled={busy} onClick={()=>bulk('delete')}>Delete</button>
  </div>}
  {open&&<div className="card" id="blog-editor-card" style={{marginBottom:20,scrollMarginTop:16}}>
   <div className="row between" style={{flexWrap:'wrap',gap:8}}>
    <h3 style={{margin:0,display:'inline-flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>{editing?'Edit post':'New post'}{(editing||dirty)&&<SaveStatus busy={busy} dirty={dirty}/>}</h3>
   </div>
   <label htmlFor="post-title" style={{display:'block',marginTop:14}}>Title</label>
   <input id="post-title" className="input" value={title} maxLength={200} placeholder="Post title" aria-invalid={!!titleErr} aria-describedby={titleErr?'post-title-err':undefined} onChange={e=>{setTitle(e.target.value);if(e.target.value.trim())setTitleErr('')}}/>
   {titleErr&&<p id="post-title-err" role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{titleErr}</p>}
   <div className="form-grid" style={{marginTop:12}}>
    <div><label htmlFor="post-author">Author</label><input id="post-author" className="input" value={authorName} maxLength={80}
     placeholder="Blank = store name" onChange={e=>setAuthorName(e.target.value)}/></div>
    <div><label htmlFor="post-tags">Tags <span className="muted">(comma separated)</span></label>
     <input id="post-tags" className="input" value={tags} placeholder="guides, sale, new arrivals" onChange={e=>setTags(e.target.value)}/></div>
    <div><label htmlFor="post-image">Featured image URL</label><input id="post-image" className="input" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={image}
     placeholder="https://…" onChange={e=>setImage(e.target.value)}/></div>
    <div><label htmlFor="post-image-alt">Image alt text</label><input id="post-image-alt" className="input" value={imageAlt} maxLength={200}
     placeholder="Describe the image" onChange={e=>setImageAlt(e.target.value)}/></div>
   </div>
   {image&&<img src={image} alt={imageAlt} style={{maxWidth:320,borderRadius:12,marginTop:10}}/>}
   <label htmlFor="post-excerpt" style={{display:'block',marginTop:12}}>Excerpt <span className="muted">(blank = automatic)</span></label>
   <textarea id="post-excerpt" className="input" rows={2} value={excerpt} maxLength={1000} onChange={e=>setExcerpt(e.target.value)}/>
   <label htmlFor="post-body" style={{display:'block',marginTop:16}}>Content</label>
   <div className="row" style={{gap:6,flexWrap:'wrap',marginBottom:8}}>
    {TOOLS.map(t=><button key={t.label} type="button" title={t.title} aria-label={t.title} style={B44} className="btn secondary small" onClick={()=>applyTool(t)}>{t.label}</button>)}
   </div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:16}}>
    <div>
     <textarea ref={taRef} id="post-body" className="input" rows={16} value={body} onChange={e=>setBody(e.target.value)}
      placeholder={'Write your post here.\n\n## A heading\n- A bullet point\n[Shop the collection](/shop)'} />
     <p className="muted" style={{fontSize:13}}>{words} words · ~{readingMinutes(body)} min read</p>
    </div>
    <div>
     <p className="muted" style={{margin:'0 0 8px',fontSize:13}}>Live preview — exactly how customers see it</p>
     <div style={{border:'1px solid #e5e7eb',borderRadius:12,padding:'4px 18px 14px',minHeight:200,overflowWrap:'anywhere'}}>
      <h1 style={{fontSize:26}}>{title||'Untitled post'}</h1>
      <p className="muted">{autoExcerpt({excerpt,body})}</p>
      {body.trim()?renderBlogBody(body):<p className="muted">Nothing written yet.</p>}
     </div>
    </div>
   </div>
   {!canManage&&<p className="muted" role="status">Staff draft mode — publishing and SEO are owner/admin only. Your post saves as a hidden draft.</p>}
   <fieldset disabled={!canManage} style={{border:0,padding:0,margin:0,minWidth:0}}>
   <PublishFields value={pub} onChange={setPub}/>
   <SeoFields value={seo} onChange={setSeo} fallbackTitle={title}
    fallbackDescription={autoExcerpt({excerpt,body},155)} urlPrefix={`/s/${slug}/blog/`}/>
   </fieldset>
   {err&&errZone==='editor'&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
   <div className="row" style={{marginTop:16,gap:8}}>
    <button className="btn" disabled={busy} onClick={save}>{busy?'Saving…':'Save post'}</button>
    <button className="btn secondary" style={B44} disabled={busy} onClick={()=>withLock(async()=>{if(await discardGuard()){setOpen(false);setEditing(null)}})}>Cancel</button>
   </div>
  </div>}
  {open&&msg&&<div className="success" role="status">{msg}</div>}
  {err&&errZone==='list'&&<div className="error" role="alert">{err}</div>}
  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {filtered.length===0?<p className="muted" style={{padding:16}}>{posts.length?<>No posts match. <button type="button" className="btn secondary small" style={B44} onClick={()=>{setQuery('');setFilter('all')}}>Clear search and filter</button></>:'No posts yet — write your first story, guide or announcement.'}</p>:
   <table><thead><tr>{canManage&&<th><label style={{display:'inline-flex',alignItems:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} aria-label="Select all shown posts" disabled={busy}
     ref={el=>{if(el)el.indeterminate=filtered.some(p=>selected.has(p.id))&&!filtered.every(p=>selected.has(p.id))}}
     checked={filtered.length>0&&filtered.every(p=>selected.has(p.id))}
     onChange={e=>setSelected(s=>{const n=new Set(s);filtered.forEach(p=>e.target.checked?n.add(p.id):n.delete(p.id));return n})}/></label></th>}<th>Title</th><th>Status</th><th>Tags</th><th>Date</th><th>Actions</th></tr></thead>
   <tbody>{filtered.map(p=><tr key={p.id}>
    {canManage&&<td><label style={{display:'inline-flex',alignItems:'center',minWidth:44,minHeight:44,cursor:'pointer'}}>
     <input type="checkbox" checked={selected.has(p.id)} onChange={()=>toggleSel(p.id)}
     aria-label={`Select ${p.title}`} style={{width:20,height:20}}/></label></td>}
    <td style={{overflowWrap:'anywhere'}}><strong>{p.title}</strong><div className="muted" style={{fontSize:12}}>/blog/{p.slug}</div></td>
    <td><span className="pill">{statusOf(p)}</span></td>
    <td data-label="Tags" className="muted">{p.tags||'—'}</td>
    <td data-label="Date" className="muted">{(p.publishAt||p.createdAt)?postDate(p.publishAt||p.createdAt):'date unknown'}</td>
    <td><div className="row" style={{gap:6,flexWrap:'wrap'}}>
     {(canManage||!p.published)&&<button className="btn secondary small" style={B44} disabled={busy} onClick={()=>start(p)}>Edit</button>}
     <button className="btn secondary small" style={B44} disabled={busy} onClick={()=>duplicate(p)}>Duplicate</button>
     <a className="btn secondary small" style={B44} href={`/s/${slug}/blog/${p.slug}`} target="_blank" rel="noreferrer" title={statusOf(p)==='Live'?'':'Not live yet — customers cannot open this link'}>{statusOf(p)==='Live'?'View':'View '+statusOf(p).toLowerCase()}</a>
     {canManage&&<button className="btn danger small" style={B44} disabled={busy} onClick={()=>del(p)}>Delete</button>}
    </div></td></tr>)}</tbody></table>}
  </div>
 </div>;
}
