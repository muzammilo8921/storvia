'use client';
import {useMemo,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {renderBlogBody,autoExcerpt,readingMinutes,postDate} from '@/lib/blog';
import {SeoFields,PublishFields,emptySeo,toLocalInput,type SeoValue,type PublishValue} from './seo-fields';
import CustomSelect from './custom-select';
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
const statusOf=(p:StorePost)=>!p.published?'Draft':
 (p.publishAt&&new Date(p.publishAt).getTime()>Date.now()?'Scheduled':'Live');
export function BlogEditor({slug,posts}:{slug:string;posts:StorePost[]}){
 const router=useRouter();
 const [query,setQuery]=useState('');const [filter,setFilter]=useState('all');
 const [editing,setEditing]=useState<StorePost|null>(null);const [open,setOpen]=useState(false);
 const [title,setTitle]=useState('');const [excerpt,setExcerpt]=useState('');const [body,setBody]=useState('');
 const [image,setImage]=useState('');const [imageAlt,setImageAlt]=useState('');
 const [authorName,setAuthorName]=useState('');const [tags,setTags]=useState('');
 const [seo,setSeo]=useState<SeoValue>(emptySeo);
 const [pub,setPub]=useState<PublishValue>({published:true,publishAt:''});
 const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const taRef=useRef<HTMLTextAreaElement>(null);
 const filtered=useMemo(()=>posts.filter(p=>
  (filter==='all'||statusOf(p).toLowerCase()===filter)&&
  (p.title+' '+p.slug+' '+(p.tags||'')).toLowerCase().includes(query.toLowerCase())),[posts,query,filter]);
 const words=body.trim()?body.trim().split(/\s+/).length:0;
 function start(post?:StorePost){
  setEditing(post||null);
  setTitle(post?.title||'');setExcerpt(post?.excerpt||'');setBody(post?.body||'');
  setImage(post?.image||'');setImageAlt(post?.imageAlt||'');
  setAuthorName(post?.authorName||'');setTags(post?.tags||'');
  setSeo(post?{slug:post.slug,seoTitle:post.seoTitle||'',seoDescription:post.seoDescription||'',
   ogImage:post.ogImage||'',noindex:!!post.noindex}:emptySeo);
  setPub({published:post?post.published:true,publishAt:toLocalInput(post?.publishAt)});
  setErr('');setMsg('');setOpen(true);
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
  if(!title.trim()){setErr('Give the post a title.');return}
  setBusy(true);setErr('');
  const payload={title:title.trim(),excerpt,body,image,imageAlt,authorName,tags,
   published:pub.published,publishAt:pub.publishAt?new Date(pub.publishAt).toISOString():null,...seo};
  const r=await fetch(editing?`/api/dashboard/${slug}/posts/${editing.id}`:`/api/dashboard/${slug}/posts`,
   {method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const d=await r.json().catch(()=>({}));setBusy(false);
  if(r.ok){setMsg(`Saved “${title.trim()}” — ${statusOf({...payload,publishAt:payload.publishAt} as any).toLowerCase()}.`);
   setOpen(false);setEditing(null);router.refresh()}
  else setErr(d.error||'Failed to save');
 }
 async function duplicate(post:StorePost){
  setBusy(true);
  const r=await fetch(`/api/dashboard/${slug}/posts`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({title:post.title+' copy',excerpt:post.excerpt,body:post.body,image:post.image,
    imageAlt:post.imageAlt||'',authorName:post.authorName||'',tags:post.tags||'',published:false})});
  setBusy(false);
  if(r.ok){setMsg(`Duplicated “${post.title}” as a draft.`);router.refresh()}else setErr('Duplicate failed');
 }
 async function del(post:StorePost){
  if(!confirm(`Delete post “${post.title}”?`))return;
  const r=await fetch(`/api/dashboard/${slug}/posts/${post.id}`,{method:'DELETE'});
  if(r.ok)router.refresh();else setErr('Delete failed');
 }
 async function bulk(action:'publish'|'unpublish'|'delete'){
  const ids=[...selected];if(!ids.length)return;
  if(action==='delete'&&!confirm(`Delete ${ids.length} post(s)?`))return;
  setBusy(true);
  for(const id of ids){
   if(action==='delete')await fetch(`/api/dashboard/${slug}/posts/${id}`,{method:'DELETE'});
   else await fetch(`/api/dashboard/${slug}/posts/${id}`,{method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({published:action==='publish',...(action==='publish'?{publishAt:null}:{})})});
  }
  setBusy(false);setSelected(new Set());router.refresh();
 }
 const toggleSel=(id:string)=>setSelected(prev=>{const n=new Set(prev);
  if(n.has(id))n.delete(id);else n.add(id);return n});
 return <div>
  <div className="row between" style={{margin:'18px 0',flexWrap:'wrap',gap:10,width:'100%'}}>
   <span className="muted">{posts.length} post{posts.length===1?'':'s'} · {posts.filter(p=>statusOf(p)==='Live').length} live
    {posts.some(p=>statusOf(p)==='Scheduled')?` · ${posts.filter(p=>statusOf(p)==='Scheduled').length} scheduled`:''}</span>
   <div className="sv-filter-row" style={{gap:8}}>
    <input className="input" placeholder="Search…" aria-label="Search posts" value={query} onChange={e=>setQuery(e.target.value)}/>
    <CustomSelect className="input" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter by status">
     <option value="all">All statuses</option><option value="live">Live</option>
     <option value="draft">Draft</option><option value="scheduled">Scheduled</option>
    </CustomSelect>
    <button type="button" className="btn" onClick={()=>start()}>+ New post</button>
   </div>
  </div>
  {msg&&<div className="success">{msg}</div>}
  {err&&!open&&<div className="error">{err}</div>}
  {selected.size>0&&<div className="row" style={{gap:8,marginBottom:12,flexWrap:'wrap'}}>
   <b>{selected.size} selected</b>
   <button type="button" className="btn secondary small" disabled={busy} onClick={()=>bulk('publish')}>Publish</button>
   <button type="button" className="btn secondary small" disabled={busy} onClick={()=>bulk('unpublish')}>Unpublish</button>
   <button type="button" className="btn danger small" disabled={busy} onClick={()=>bulk('delete')}>Delete</button>
  </div>}
  {open&&<div className="card" style={{marginBottom:20}}>
   <div className="row between" style={{flexWrap:'wrap',gap:8}}>
    <h3 style={{margin:0}}>{editing?'Edit post':'New post'}</h3>
    {editing&&<a className="btn secondary small" href={`/s/${slug}/blog/${editing.slug}`} target="_blank" rel="noreferrer">View on store ↗</a>}
   </div>
   {err&&<div className="error" style={{marginTop:12}}>{err}</div>}
   <label style={{display:'block',marginTop:14}}>Title</label>
   <input className="input" value={title} maxLength={200} placeholder="Post title" onChange={e=>setTitle(e.target.value)}/>
   <div className="form-grid" style={{marginTop:12}}>
    <div><label>Author</label><input className="input" value={authorName} maxLength={80}
     placeholder="Blank = store name" onChange={e=>setAuthorName(e.target.value)}/></div>
    <div><label>Tags <span className="muted">(comma separated)</span></label>
     <input className="input" value={tags} placeholder="guides, sale, new arrivals" onChange={e=>setTags(e.target.value)}/></div>
    <div><label>Featured image URL</label><input className="input" value={image}
     placeholder="https://…" onChange={e=>setImage(e.target.value)}/></div>
    <div><label>Image alt text</label><input className="input" value={imageAlt} maxLength={200}
     placeholder="Describe the image" onChange={e=>setImageAlt(e.target.value)}/></div>
   </div>
   {image&&<img src={image} alt={imageAlt} style={{maxWidth:320,borderRadius:12,marginTop:10}}/>}
   <label style={{display:'block',marginTop:12}}>Excerpt <span className="muted">(blank = automatic)</span></label>
   <textarea className="input" rows={2} value={excerpt} maxLength={1000} onChange={e=>setExcerpt(e.target.value)}/>
   <label style={{display:'block',marginTop:16}}>Content</label>
   <div className="row" style={{gap:6,flexWrap:'wrap',marginBottom:8}}>
    {TOOLS.map(t=><button key={t.label} type="button" title={t.title} className="btn secondary small" onClick={()=>applyTool(t)}>{t.label}</button>)}
   </div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',gap:16}}>
    <div>
     <textarea ref={taRef} className="input" rows={16} value={body} onChange={e=>setBody(e.target.value)}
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
   <PublishFields value={pub} onChange={setPub}/>
   <SeoFields value={seo} onChange={setSeo} fallbackTitle={title}
    fallbackDescription={autoExcerpt({excerpt,body},155)} urlPrefix={`/s/${slug}/blog/`}/>
   <div className="row" style={{marginTop:16,gap:8}}>
    <button className="btn" disabled={busy} onClick={save}>{busy?'Saving…':'Save post'}</button>
    <button className="btn secondary" onClick={()=>{setOpen(false);setEditing(null)}}>Cancel</button>
   </div>
  </div>}
  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {filtered.length===0?<p className="muted" style={{padding:16}}>{posts.length?'No posts match.':'No posts yet — write your first story, guide or announcement.'}</p>:
   <table><thead><tr><th></th><th>Title</th><th>Status</th><th>Tags</th><th>Date</th><th>Actions</th></tr></thead>
   <tbody>{filtered.map(p=><tr key={p.id}>
    <td><input type="checkbox" checked={selected.has(p.id)} onChange={()=>toggleSel(p.id)}
     aria-label={`Select ${p.title}`} style={{width:18,height:18}}/></td>
    <td><strong>{p.title}</strong><div className="muted" style={{fontSize:12}}>/blog/{p.slug}</div></td>
    <td><span className="pill">{statusOf(p)}</span></td>
    <td className="muted">{p.tags||'—'}</td>
    <td className="muted">{postDate(p.publishAt||p.createdAt)}</td>
    <td><div className="row" style={{gap:6,flexWrap:'wrap'}}>
     <button className="btn secondary small" onClick={()=>start(p)}>Edit</button>
     <button className="btn secondary small" disabled={busy} onClick={()=>duplicate(p)}>Duplicate</button>
     <a className="btn secondary small" href={`/s/${slug}/blog/${p.slug}`} target="_blank" rel="noreferrer">View</a>
     <button className="btn danger small" onClick={()=>del(p)}>Delete</button>
    </div></td></tr>)}</tbody></table>}
  </div>
 </div>;
}
