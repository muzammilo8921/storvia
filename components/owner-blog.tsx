'use client';
import {useEffect,useRef,useState} from 'react';
import {humanError} from '@/lib/human-status';
import {toast} from './toast';import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';import {SaveStatus} from './save-status';
import {panelDate} from './panel-date';
type Post={id?:string;title:string;slug:string;excerpt:string;body:string;image:string;tags:string;published:boolean;updatedAt?:string};
const blank:Post={title:'',slug:'',excerpt:'',body:'',image:'',tags:'',published:false};
// Corrupt posts (null row, object title/tags, published:"FALSE",
// year-9999 date) crashed the list or showed a draft as Published.
const str=(v:any)=>typeof v==='string'?v:'';
function normPost(v:any):Post|null{
 if(!v||typeof v!=='object'||typeof v.id!=='string'||!v.id||typeof v.title!=='string')return null;
 const t=typeof v.updatedAt==='string'?new Date(v.updatedAt).getTime():NaN;
 return{id:v.id,title:v.title,slug:str(v.slug),excerpt:str(v.excerpt),body:str(v.body),
  image:str(v.image),tags:str(v.tags),published:v.published===true,
  updatedAt:Number.isFinite(t)&&new Date(t).getFullYear()<2100?v.updatedAt:undefined};}
function normPosts(v:any):Post[]{if(!Array.isArray(v))return[];const seen=new Set<string>();const out:Post[]=[];
 for(const x of v){const n=normPost(x);if(n&&!seen.has(n.id!)){seen.add(n.id!);out.push(n);}}return out;}
// Owner blog editor: minimal, professional. Markdown-lite body (## headings, - lists, **bold**).
export function OwnerBlog(){
 const confirm=useConfirm();
 const [posts,setPosts]=useState<Post[]>([]);const [form,setForm]=useState<Post>(blank);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [loadErr,setLoadErr]=useState('');
 const [snap,setSnap]=useState(()=>JSON.stringify(blank));
 const dirty=JSON.stringify(form)!==snap;
 // In-page discard was guarded; sidebar leave discarded writing silently.
 useUnsavedGuard(dirty,'blog writing');
 const [titleErr,setTitleErr]=useState('');const [saveErr,setSaveErr]=useState('');
 const acting=useRef(false);const loadSeq=useRef(0);
 const formRef=useRef(form);formRef.current=form;
 const load=async()=>{const seq=++loadSeq.current;setLoading(true);try{const r=await fetch('/api/owner/blog');const d=await r.json().catch(()=>({}));
  if(seq!==loadSeq.current)return;
  if(r.ok&&d?.ok===true&&Array.isArray(d.posts)){ /* ok:'false' ghost list (next71) */setPosts(normPosts(d.posts));setLoadErr('');}
  else setLoadErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Load posts',dataSafe:'Your posts are safe — this list just could not load.'}));
 }catch{if(seq===loadSeq.current)setLoadErr('Posts could not load — connection problem. Your posts are safe.');}if(seq===loadSeq.current)setLoading(false);};
 useEffect(()=>{load();},[]);
 const save=async(published:boolean)=>{
  if(acting.current)return;
  const sent=form;
  if(sent.title.trim().length<3){setTitleErr('Write a title first (at least 3 characters). Nothing was saved.');document.getElementById('ob-title')?.focus();return;}
  acting.current=true;
  try{
  setTitleErr('');setSaveErr('');
  if(published&&!sent.body.trim()&&!await confirm({title:'Publish with no content?',description:'Readers will see the title and excerpt only.',confirmLabel:'Publish anyway',cancelLabel:'Keep writing'}))return;
  if(!published&&sent.id&&sent.published&&!await confirm({title:'Save as draft?',description:'This post is live now — saving as draft takes it off the blog.',confirmLabel:'Unpublish to draft',cancelLabel:'Keep it live',danger:true}))return;
  setBusy(true);
  try{const r=await fetch('/api/owner/blog',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...sent,published})});
   const d=await r.json().catch(()=>({}));
   // Ghost echo (next88 probe): an echo naming another post / draft
   // state toasted "Post published" and blanked the writing. The echo
   // must be this post with the sent fields (server trims, slug may
   // gain a clash suffix so it is not compared).
   const echoPost=normPost(d.post);
   const echoOk=r.ok&&d?.ok===true&&!!echoPost&&(!sent.id||echoPost.id===sent.id)
    &&echoPost.title===sent.title.trim()&&echoPost.excerpt===sent.excerpt.trim()
    &&echoPost.body===sent.body&&echoPost.image===sent.image.trim()
    &&echoPost.tags===sent.tags.trim()&&echoPost.published===published;
   if(echoOk){
    // Writing typed during the save stays as unsaved edits, not blanked.
    const newer=JSON.stringify(formRef.current)!==JSON.stringify(sent);
    const savedPost={...echoPost,published};
    if(newer){setForm(f=>({...f,id:savedPost.id}));setSnap(JSON.stringify(savedPost));}
    else{setForm(blank);setSnap(JSON.stringify(blank));}
    toast.success((typeof d.message==='string'&&d.message?d.message:(published?'Post published.':'Draft saved.'))+(newer?' Newer writing is not saved yet.':''));
    await load();}
   else setSaveErr(r.ok
     ?'Save could not be confirmed — check the post list below before saving again, so you do not get two copies. Your writing is still here.'
     :humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Save post',dataSafe:'Your writing is still here.'}));
  }catch{setSaveErr('Connection problem — the post was not saved. Your writing is still here.');}
  setBusy(false);
  }finally{acting.current=false;}
 };
 const set=(k:keyof Post,v:any)=>{setSaveErr('');setForm(f=>({...f,[k]:v}));};
 return <div>
  <div className="card" style={{marginTop:16}}>
   <h2 style={{marginTop:0}}>{form.id?'Edit post':'New post'}</h2>
   <div className="form-grid">
    <div><label htmlFor="ob-title">Title</label><input id="ob-title" className="input" value={form.title} aria-invalid={!!titleErr} aria-describedby={titleErr?'ob-title-err':undefined} onChange={e=>{set('title',e.target.value);setTitleErr('')}} placeholder="Post title"/>{titleErr&&<p id="ob-title-err" role="alert" style={{color:'#dc2626',fontSize:13,margin:'6px 0 0'}}>{titleErr}</p>}</div>
    <div><label htmlFor="ob-slug">Link name (optional)</label><input id="ob-slug" className="input" value={form.slug} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" onChange={e=>set('slug',e.target.value)} placeholder="auto from title"/></div>
    <div><label htmlFor="ob-image">Cover image link</label><input id="ob-image" className="input" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.image} onChange={e=>set('image',e.target.value)} placeholder="https://…"/></div>
    <div><label htmlFor="ob-tags">Tags</label><input id="ob-tags" className="input" value={form.tags} onChange={e=>set('tags',e.target.value)} placeholder="tips, growth"/></div>
   </div>
   <label htmlFor="ob-excerpt">Excerpt</label><input id="ob-excerpt" className="input" value={form.excerpt} onChange={e=>set('excerpt',e.target.value)} placeholder="One line summary"/>
   <label htmlFor="ob-body">Content</label>
   <textarea id="ob-body" className="input" rows={12} value={form.body} onChange={e=>set('body',e.target.value)}
    placeholder={'Write here…\n\n## Heading\n- list point\n**bold** text'}/>
   {/^(https:\/\/|\/(?![\/\\]))/.test(form.image.trim())&&<img src={form.image.trim()} alt="Cover preview" onError={e=>{e.currentTarget.style.display='none'}} onLoad={e=>{e.currentTarget.style.display=''}} style={{marginTop:12,maxHeight:220,borderRadius:16,objectFit:'cover',width:'100%'}}/>}
   {saveErr&&<div className="error" role="alert" style={{marginTop:16}}>{saveErr}</div>}
   <div className="row" style={{marginTop:16,gap:10}}>
    <button className="btn" style={{minHeight:44}} disabled={busy} onClick={()=>save(true)}>{busy?'Saving…':'Publish'}</button>
    {(form.id||dirty)&&<SaveStatus busy={busy} dirty={dirty}/>}
    <button className="btn secondary" style={{minHeight:44}} disabled={busy} onClick={()=>save(false)}>Save draft</button>
    {form.id&&<button className="btn secondary" style={{minHeight:44}} disabled={busy} onClick={async()=>{
      if(acting.current)return;acting.current=true;
      try{
      if(dirty&&!await confirm({title:'Discard your edits?',danger:true,description:'What you typed has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep editing'}))return;
      setForm(blank);setSnap(JSON.stringify(blank));
      }finally{acting.current=false;}}}>Cancel edit</button>}
   </div>
  </div>
  <div className="card" style={{marginTop:16,overflowX:'visible'}}>
   <h2 style={{marginTop:0}}>Posts {posts.length?`(${posts.length})`:''}</h2>
   {loading?<p className="muted">Loading…</p>:loadErr?<><p role="alert">{loadErr}</p><button className="btn secondary" style={{minHeight:44}} onClick={load}>Try again</button></>
   :posts.length===0?<p className="muted">No posts yet — write your first one above.</p>
   :<table style={{tableLayout:'fixed',width:'100%'}}><thead><tr><th>Title</th><th>Status</th><th>Tags</th><th>Updated</th><th>Actions</th></tr></thead>
    <tbody>{posts.map(p=><tr key={p.id}>
     <td style={{overflowWrap:'anywhere'}}><b>{p.title}</b><div className="muted">/blog/{p.slug}</div></td>
     <td><span className="pill" style={p.published?undefined:{background:'#fef3c7',color:'#92400e',borderColor:'#fcd34d'}}>{p.published?'Published':'Draft'}</span></td>
     <td data-label="Tags">{p.tags||'—'}</td>
     <td data-label="Updated">{panelDate(p.updatedAt)}</td>
     <td><div className="row" style={{flexWrap:'wrap'}}>
      <button className="btn secondary small" style={{minHeight:44}} onClick={async()=>{
        if(acting.current)return;acting.current=true;
        try{
        if(dirty&&!await confirm({title:'Discard what you are writing?',danger:true,description:'It has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep writing'}))return;
        setForm(p);setSnap(JSON.stringify(p));window.scrollTo({top:0,behavior:'smooth'});
        }finally{acting.current=false;}}}>Edit</button>
      {p.published&&<a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/blog/${encodeURIComponent(p.slug)}`} target="_blank" rel="noopener noreferrer">View</a>}
      <button className="btn danger small" style={{minHeight:44}} disabled={busy} onClick={async()=>{
        if(acting.current)return;acting.current=true;
        const formAtTap=form;
        try{
        if(!await confirm({title:`Delete “${p.title}”?`,description:'The post is deleted for good.'+(form.id===p.id&&dirty?' Your unsaved edits to it will be discarded too.':''),confirmLabel:'Delete',danger:true}))return;
        setBusy(true);
        try{const r=await fetch('/api/owner/blog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:p.id})});
         const d=await r.json().catch(()=>({}));
         if(r.ok&&d?.ok===true){toast.success('Deleted.');
          if(formRef.current.id===p.id){
           // Writing typed during the delete is kept as a new unsaved draft.
           if(JSON.stringify(formRef.current)!==JSON.stringify(formAtTap)){setForm(f=>({...f,id:undefined,published:false}));setSnap(JSON.stringify(blank));}
           else{setForm(blank);setSnap(JSON.stringify(blank));}}
          load();}
         else toast.error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Delete post',dataSafe:'The post is still there.'}));
        }catch{toast.error('Connection problem — the post was not deleted.');}
        setBusy(false);
        }finally{acting.current=false;}
      }}>Delete</button>
     </div></td></tr>)}</tbody></table>}
  </div>
 </div>;
}
