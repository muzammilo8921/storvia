'use client';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {useConfirm} from './modal-drawer';
import {toast} from './toast';
/** Menus / navigation editor (complete100/078): named menus assigned to
 * header/footer/mobile, nested dropdown items, link picker over the store's
 * real collections/products/pages, reorder, badges, visibility, preview. */
type Item={id:string;label:string;type:string;target:string;href:string;newTab:boolean;badge:string;visible:boolean;children:Item[]};
type Menu={id:string;handle:string;title:string;location:string;items:Item[]};
type Targets={collections:{slug:string;title:string}[];products:{id:string;title:string}[];pages:{slug:string;title:string}[]};
const TYPES:[string,string][]=[['home','Home'],['shop','Shop (all products)'],['collection','Collection'],['product','Product'],['page','Page'],['blog','Blog'],['track','Track order'],['cart','Cart'],['wishlist','Wishlist'],['custom','Custom / external URL']];
const nid=()=>Math.random().toString(36).slice(2,10);
const blank=(label='New link'):Item=>({id:nid(),label,type:'custom',target:'',href:'/',newTab:false,badge:'',visible:true,children:[]});
const slugify=(s:string)=>s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'menu';
export function MenusEditor({slug,initial,targets}:{slug:string;initial:Menu[];targets:Targets}){
 const router=useRouter();const confirm=useConfirm();
 const [menus,setMenus]=useState<Menu[]>(initial);
 const [sel,setSel]=useState(initial[0]?.id||'');
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(()=>JSON.stringify(initial));
 const dirty=JSON.stringify(menus)!==saved;
 useEffect(()=>{if(dirty)setMsg('');},[dirty]);
 useEffect(()=>{if(!dirty)return;const h=(e:BeforeUnloadEvent)=>e.preventDefault();
  window.addEventListener('beforeunload',h);return()=>window.removeEventListener('beforeunload',h);},[dirty]);
 /* Client mirror of lib/menus.ts menusSchema (+ target existence, like the
  * API) so problems are named here instead of a cryptic first-issue server
  * error on save — e.g. a blank label or a link to a deleted product. */
 const issues:string[]=[];{const handles=new Set<string>();const placed=new Map<string,string>();
  const known={collection:new Set(targets.collections.map(c=>c.slug)),product:new Set(targets.products.map(p=>p.id)),page:new Set(targets.pages.map(p=>p.slug))};
  for(const m of menus){
   if(!m.title.trim())issues.push('A menu has no title.');
   if(handles.has(m.handle))issues.push(`Two menus share the handle "${m.handle}" — rename one.`);
   handles.add(m.handle);
   if(m.location!=='custom'){const other=placed.get(m.location);
    if(other)issues.push(`"${other}" and "${m.title}" are both set to show in the ${m.location} — only one menu can.`);
    else placed.set(m.location,m.title);}
   const check=(it:Item)=>{const name=it.label.trim()||'(unnamed link)';
    if(!it.label.trim())issues.push(`"${m.title}" has a link with no label.`);
    if(it.type==='collection'||it.type==='product'||it.type==='page'){
     if(!it.target)issues.push(`"${name}" in "${m.title}": pick a ${it.type} to link to.`);
     else if(!known[it.type as 'collection'|'product'|'page'].has(it.target))issues.push(`"${name}" in "${m.title}" links to a ${it.type} that no longer exists — pick another.`);}
    if(it.type==='custom'&&!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(it.href.trim()))
     issues.push(`"${name}" in "${m.title}": link must start with /, https://, mailto:, tel: or #.`);};
   m.items.forEach(it=>{check(it);it.children.forEach(check);});}}
 const uniqueHandle=(base:string)=>{const taken=new Set(menus.map(m=>m.handle));
  let h=slugify(base);for(let n=2;taken.has(h);n++)h=`${slugify(base)}-${n}`;return h;};
 const menu=menus.find(m=>m.id===sel)||menus[0];
 const upd=(m:Menu)=>setMenus(ms=>ms.map(x=>x.id===m.id?m:x));
 const updItems=(items:Item[])=>menu&&upd({...menu,items});
 const move=<T,>(a:T[],i:number,d:number)=>{const n=[...a];const j=i+d;if(j<0||j>=n.length)return a;[n[i],n[j]]=[n[j],n[i]];return n};
 function addMenu(){const m:Menu={id:nid(),handle:uniqueHandle(`menu-${menus.length+1}`),title:`Menu ${menus.length+1}`,location:'custom',items:[blank('Home')]};
  setMenus([...menus,m]);setSel(m.id);}
 function duplicate(){if(!menu)return;const copy:Menu=JSON.parse(JSON.stringify(menu));
  copy.id=nid();copy.title=menu.title+' copy';copy.handle=uniqueHandle(menu.handle+'-copy');copy.location='custom';
  const reid=(i:Item)=>{i.id=nid();i.children.forEach(reid)};copy.items.forEach(reid);
  setMenus([...menus,copy]);setSel(copy.id);}
 async function removeMenu(){if(!menu||menus.length<2)return;
  if(!await confirm({title:`Delete menu "${menu.title}"?`,danger:true,confirmLabel:'Delete menu',cancelLabel:'Keep it',
   description:`Its ${menu.items.length} item${menu.items.length===1?'':'s'}${menu.location!=='custom'?` and its ${menu.location} placement`:''} go with it once you save. Until then, reloading this page brings it back.`}))return;
  const rest=menus.filter(m=>m.id!==menu.id);setMenus(rest);setSel(rest[0].id);}
 async function removeItem(i:number){if(!menu)return;const it=menu.items[i];
  /* Plain items delete instantly; one carrying sub-items asks first. */
  if(it.children.length&&!await confirm({title:`Delete "${it.label}" and its ${it.children.length} sub-item${it.children.length===1?'':'s'}?`,
   danger:true,confirmLabel:'Delete',cancelLabel:'Keep it',
   description:'The whole dropdown goes once you save. Until then, reloading this page brings it back.'}))return;
  updItems(menu.items.filter((_,j)=>j!==i));}
 async function save(){setMsg('');setErr('');setBusy(true);
  try{
   const r=await fetch(`/api/dashboard/${slug}/menus`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({menus})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){/* server strips child `children`; restore it or duplicate()/reid() crashes after save */
    const norm=(d.data.menus as Menu[]).map(m=>({...m,items:m.items.map(i=>({...i,children:i.children.map(c=>({...c,children:[]}))}))}));
    setMenus(norm);setSaved(JSON.stringify(norm));
    setMsg('Menus saved — header, footer and mobile navigation updated on your storefront.');
    toast.success('Menus saved');router.refresh();}
   else{const m=d.error||'Failed to save menus.';setErr(m);toast.error(m);}
  }catch{const m='Could not reach the server — your edits are still here, try saving again.';setErr(m);toast.error(m);}
  finally{setBusy(false);}}
 const targetPicker=(it:Item,on:(p:Partial<Item>)=>void)=>{
  if(it.type==='collection')return <CustomSelect className="input" style={{flex:2}} value={it.target} onChange={e=>on({target:e.target.value})}>
   <option value="">Pick a collection…</option>{targets.collections.map(c=><option key={c.slug} value={c.slug}>{c.title}</option>)}</CustomSelect>;
  if(it.type==='product')return <CustomSelect className="input" style={{flex:2}} value={it.target} onChange={e=>on({target:e.target.value})}>
   <option value="">Pick a product…</option>{targets.products.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</CustomSelect>;
  if(it.type==='page')return <CustomSelect className="input" style={{flex:2}} value={it.target} onChange={e=>on({target:e.target.value})}>
   <option value="">Pick a page…</option>{targets.pages.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</CustomSelect>;
  if(it.type==='custom')return <input className="input" style={{flex:2}} placeholder="/shop or https://…" value={it.href} onChange={e=>on({href:e.target.value})}/>;
  return <span className="muted" style={{flex:2,alignSelf:'center'}}>Links to {TYPES.find(t=>t[0]===it.type)?.[1]}</span>;};
 const itemRow=(it:Item,on:(p:Partial<Item>)=>void,ctl:React.ReactNode,child=false)=>
  <div key={it.id} style={{border:'1px solid #eceaf4',borderRadius:12,padding:10,marginBottom:8,marginLeft:child?28:0,opacity:it.visible?1:.55}}>
   <div className="row" style={{flexWrap:'wrap'}}>
    <input className="input" style={{flex:1,minWidth:130}} placeholder="Label" value={it.label} onChange={e=>on({label:e.target.value})}/>
    <CustomSelect className="input" style={{flex:1,minWidth:150}} value={it.type}
     onChange={e=>on({type:e.target.value,target:'',label:it.label==='New link'?(TYPES.find(t=>t[0]===e.target.value)?.[1].split(' (')[0]||it.label):it.label})}>
     {TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</CustomSelect>
    {targetPicker(it,on)}
   </div>
   <div className="row" style={{marginTop:8,flexWrap:'wrap'}}>
    <input className="input" style={{width:110}} placeholder="Badge (Sale)" value={it.badge} onChange={e=>on({badge:e.target.value})}/>
    <label className="row" style={{gap:6,alignItems:'center'}}><input type="checkbox" checked={it.visible} onChange={e=>on({visible:e.target.checked})} style={{width:18,height:18}}/>Visible</label>
    <label className="row" style={{gap:6,alignItems:'center'}}><input type="checkbox" checked={it.newTab} onChange={e=>on({newTab:e.target.checked})} style={{width:18,height:18}}/>New tab</label>
    <span style={{flex:1}}/>{ctl}
   </div>
  </div>;
 const preview=(m:Menu)=><div>
  {m.items.filter(i=>i.visible).map(i=><div key={i.id} style={{marginBottom:6}}>
   <b>{i.label}</b>{i.badge&&<span className="pill" style={{marginLeft:6}}>{i.badge}</span>}
   {i.children.filter(c=>c.visible).map(c=><div key={c.id} style={{marginLeft:22}} className="muted">↳ {c.label}{c.badge?` (${c.badge})`:''}</div>)}
  </div>)}{!m.items.some(i=>i.visible)&&<p className="muted">No visible items.</p>}</div>;
 if(!menu)return <p className="muted">No menus yet.</p>;
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(340px,1fr))',alignItems:'start',marginTop:20}}>
  <div className="card">
   {msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
   <label>Menu</label>
   <div className="row"><CustomSelect className="input" style={{flex:1}} value={menu.id} onChange={e=>setSel(e.target.value)}>
    {menus.map(m=><option key={m.id} value={m.id}>{m.title} ({m.location})</option>)}</CustomSelect>
    <button type="button" className="btn secondary small" onClick={addMenu}>+ Menu</button>
    <button type="button" className="btn secondary small" onClick={duplicate}>Duplicate</button>
    {menus.length>1&&<button type="button" className="btn danger small" onClick={removeMenu}>Delete</button>}</div>
   <div className="form-grid" style={{marginTop:12}}>
    <div><label>Title</label><input className="input" value={menu.title}
     onChange={e=>upd({...menu,title:e.target.value,handle:menu.location==='custom'?slugify(e.target.value):menu.handle})}/></div>
    <div><label>Handle</label><input className="input" value={menu.handle} onChange={e=>upd({...menu,handle:slugify(e.target.value)})}/></div>
    <div><label>Show in</label><CustomSelect className="input" value={menu.location} onChange={e=>upd({...menu,location:e.target.value})}>
     <option value="header">Header navigation</option><option value="footer">Footer</option>
     <option value="mobile">Mobile menu</option><option value="custom">Not placed (custom)</option></CustomSelect></div>
   </div>
   <p className="muted">One menu per location. Items with sub-items become a dropdown in the header and a column in the footer.</p>
   <h4>Items</h4>
   {menu.items.map((it,i)=><div key={it.id}>
    {itemRow(it,p=>updItems(menu.items.map((x,j)=>j===i?{...x,...p}:x)),<>
     <button type="button" className="btn secondary small" disabled={i===0} aria-label={`Move ${it.label} up`} onClick={()=>updItems(move(menu.items,i,-1))}>↑</button>
     <button type="button" className="btn secondary small" disabled={i===menu.items.length-1} aria-label={`Move ${it.label} down`} onClick={()=>updItems(move(menu.items,i,1))}>↓</button>
     <button type="button" className="btn secondary small"
      onClick={()=>updItems(menu.items.map((x,j)=>j===i?{...x,children:[...x.children,blank()]}:x))}>+ Sub-item</button>
     <button type="button" className="btn danger small" aria-label={`Delete ${it.label}`} onClick={()=>removeItem(i)}>✕</button></>)}
    {it.children.map((c,k)=>itemRow(c,
     p=>updItems(menu.items.map((x,j)=>j===i?{...x,children:x.children.map((y,q)=>q===k?{...y,...p}:y)}:x)),<>
     <button type="button" className="btn secondary small" disabled={k===0} aria-label={`Move ${c.label} up`}
      onClick={()=>updItems(menu.items.map((x,j)=>j===i?{...x,children:move(x.children,k,-1)}:x))}>↑</button>
     <button type="button" className="btn secondary small" disabled={k===it.children.length-1} aria-label={`Move ${c.label} down`}
      onClick={()=>updItems(menu.items.map((x,j)=>j===i?{...x,children:move(x.children,k,1)}:x))}>↓</button>
     <button type="button" className="btn danger small" aria-label={`Delete ${c.label}`}
      onClick={()=>updItems(menu.items.map((x,j)=>j===i?{...x,children:x.children.filter((_,q)=>q!==k)}:x))}>✕</button></>,true))}
   </div>)}
   <button type="button" className="btn secondary small" onClick={()=>updItems([...menu.items,blank()])}>+ Add item</button>
   {issues.length>0&&<div className="error" role="alert" style={{marginTop:16}}>
    <b>Fix before saving:</b><ul style={{margin:'6px 0 0',paddingLeft:18}}>
    {issues.map((s,n)=><li key={n}>{s}</li>)}</ul></div>}
   <p className="muted" role="status" aria-live="polite" style={{margin:'18px 0 0'}}>
    {dirty?'● Unsaved changes':'✓ All changes saved'}</p>
   <button className="btn" disabled={busy||!dirty||issues.length>0} style={{marginTop:8,width:'100%',justifyContent:'center'}} onClick={save}>
    {busy?'Saving…':dirty?'Save menus':'Saved'}</button>
   <p className="muted" style={{marginTop:12}}><Link href={`/s/${slug}`} target="_blank" style={{color:'#6d28d9',fontWeight:700}}>View storefront ↗</Link></p>
  </div>
  <div className="card">
   <h3 style={{marginTop:0}}>Preview</h3>
   {menus.map(m=><div key={m.id} style={{marginBottom:22}}>
    <p style={{margin:'0 0 8px'}}><b>{m.title}</b> <span className="pill">{m.location}</span> <span className="muted">/{m.handle}</span></p>
    {preview(m)}</div>)}
  </div>
 </div>;
}
