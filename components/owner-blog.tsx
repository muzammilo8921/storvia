'use client';
import {useEffect,useState} from 'react';
import {toast} from './toast';import {useConfirm} from './modal-drawer';
type Post={id?:string;title:string;slug:string;excerpt:string;body:string;image:string;tags:string;published:boolean;updatedAt?:string};
const blank:Post={title:'',slug:'',excerpt:'',body:'',image:'',tags:'',published:false};
// Owner blog editor: minimal, professional. Markdown-lite body (## headings, - lists, **bold**).
export function OwnerBlog(){
 const confirm=useConfirm();
 const [posts,setPosts]=useState<Post[]>([]);const [form,setForm]=useState<Post>(blank);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);
 const load=async()=>{const r=await fetch('/api/owner/blog');const d=await r.json().catch(()=>({}));
  if(r.ok)setPosts(d.posts||[]);setLoading(false);};
 useEffect(()=>{load();},[]);
 const save=async(published:boolean)=>{
  if(form.title.trim().length<3){toast.error('Title likho pehle.');return;}
  setBusy(true);
  try{const r=await fetch('/api/owner/blog',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...form,published})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){toast.success(d.message);setForm(blank);await load();}
   else toast.error(d.error||'Save failed.');
  }catch{toast.error('Network error.');}
  setBusy(false);
 };
 const set=(k:keyof Post,v:any)=>setForm(f=>({...f,[k]:v}));
 return <div>
  <div className="card" style={{marginTop:16}}>
   <h2 style={{marginTop:0}}>{form.id?'Edit post':'New post'}</h2>
   <div className="form-grid">
    <div><label>Title</label><input className="input" value={form.title} onChange={e=>set('title',e.target.value)} placeholder="Post title"/></div>
    <div><label>Slug (optional)</label><input className="input" value={form.slug} onChange={e=>set('slug',e.target.value)} placeholder="auto from title"/></div>
    <div><label>Cover image URL</label><input className="input" value={form.image} onChange={e=>set('image',e.target.value)} placeholder="https://…"/></div>
    <div><label>Tags</label><input className="input" value={form.tags} onChange={e=>set('tags',e.target.value)} placeholder="tips, growth"/></div>
   </div>
   <label>Excerpt</label><input className="input" value={form.excerpt} onChange={e=>set('excerpt',e.target.value)} placeholder="One line summary"/>
   <label>Content</label>
   <textarea className="input" rows={12} value={form.body} onChange={e=>set('body',e.target.value)}
    placeholder={'Write here…\n\n## Heading\n- list point\n**bold** text'}/>
   {form.image&&<img src={form.image} alt="Cover preview" style={{marginTop:12,maxHeight:220,borderRadius:16,objectFit:'cover',width:'100%'}}/>}
   <div className="row" style={{marginTop:16,gap:10}}>
    <button className="btn" disabled={busy} onClick={()=>save(true)}>{busy?'Saving…':'Publish'}</button>
    <button className="btn secondary" disabled={busy} onClick={()=>save(false)}>Save draft</button>
    {form.id&&<button className="btn secondary" disabled={busy} onClick={()=>setForm(blank)}>Cancel edit</button>}
   </div>
  </div>
  <div className="card" style={{marginTop:16,overflowX:'visible'}}>
   <h2 style={{marginTop:0}}>Posts {posts.length?`(${posts.length})`:''}</h2>
   {loading?<p className="muted">Loading…</p>:posts.length===0?<p className="muted">No posts yet. Pehli post upar se publish karo.</p>
   :<table><thead><tr><th>Title</th><th>Status</th><th>Tags</th><th>Updated</th><th>Actions</th></tr></thead>
    <tbody>{posts.map(p=><tr key={p.id}>
     <td><b>{p.title}</b><div className="muted">/blog/{p.slug}</div></td>
     <td><span className="pill" style={p.published?undefined:{background:'#fef3c7',color:'#92400e',borderColor:'#fcd34d'}}>{p.published?'Published':'Draft'}</span></td>
     <td>{p.tags||'—'}</td>
     <td>{p.updatedAt?new Date(p.updatedAt).toLocaleDateString():'—'}</td>
     <td><div className="row" style={{flexWrap:'wrap'}}>
      <button className="btn secondary small" onClick={()=>{setForm(p);window.scrollTo({top:0,behavior:'smooth'});}}>Edit</button>
      {p.published&&<a className="btn secondary small" href={`/blog/${p.slug}`} target="_blank" rel="noopener noreferrer">View</a>}
      <button className="btn danger small" onClick={async()=>{
        if(!await confirm({title:`Delete “${p.title}”?`,description:'Post hamesha ke liye delete ho jayegi.',confirmLabel:'Delete',danger:true}))return;
        const r=await fetch('/api/owner/blog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:p.id})});
        if(r.ok){toast.success('Deleted.');if(form.id===p.id)setForm(blank);load();}else toast.error('Delete failed.');
      }}>Delete</button>
     </div></td></tr>)}</tbody></table>}
  </div>
 </div>;
}
