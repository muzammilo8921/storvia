'use client';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
/** Menus editor (complete100/078, FEATURE-PARITY §12): named menus for
 * header/footer/mobile, nesting to 3 levels, link picker over the store's
 * real collections/products/pages/posts/policies (targets stored as IDs),
 * reorder, badges, visibility, preview. */
type Item={id:string;label:string;type:string;target:string;href:string;newTab:boolean;badge:string;visible:boolean;children:Item[]};
type Menu={id:string;handle:string;title:string;location:string;items:Item[]};
type Row={id?:string;slug?:string;title:string};
type Targets={collections:Row[];products:Row[];pages:Row[];posts:Row[];policies:Row[]};
const TYPES:[string,string][]=[['home','Home'],['shop','Shop (all products)'],['collections','All collections'],
 ['collection','Collection'],['product','Product'],['page','Page'],['blog','Blog'],['post','Blog post'],
 ['policy','Policy'],['search','Search'],['account','Customer account'],['track','Track order'],
 ['cart','Cart'],['wishlist','Wishlist'],['custom','Custom / external URL']];
const TARGET_ROWS:Record<string,keyof Targets>={collection:'collections',product:'products',page:'pages',post:'posts',policy:'policies'};
const nid=()=>Math.random().toString(36).slice(2,10);
const blank=(label='New link'):Item=>({id:nid(),label,type:'custom',target:'',href:'/',newTab:false,badge:'',visible:true,children:[]});
const slugify=(s:string)=>s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'menu';
const ensure=(items:any[]):Item[]=>items.map(i=>({...i,children:ensure(i.children||[])}));
export function MenusEditor({slug,initial,targets}:{slug:string;initial:Menu[];targets:Targets}){
 const router=useRouter();const confirm=useConfirm();
 const start=initial.map(m=>({...m,items:ensure(m.items)}));
 const [menus,setMenus]=useState<Menu[]>(start);
 const [sel,setSel]=useState(start[0]?.id||'');
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(()=>JSON.stringify(start));
 const dirty=JSON.stringify(menus)!==saved;
 useEffect(()=>{if(dirty)setMsg('');},[dirty]);
 // A save error stayed while the seller fixed the link it complained
 // about (dirty was already true, so the effect above never re-ran).
 useEffect(()=>{setErr('');},[menus]);
 // Was beforeunload-only: sidebar/bottom-nav clicks discarded menu edits.
 useUnsavedGuard(dirty,'menu changes');
 const issues:string[]=[];{const handles=new Set<string>();const placed=new Map<string,string>();
  const known:Record<string,Set<string>>={};
  for(const [type,key] of Object.entries(TARGET_ROWS))
   known[type]=new Set(targets[key].map(r=>(type==='policy'?r.slug:r.id)||''));
  for(const m of menus){
   if(!m.title.trim())issues.push('A menu has no title.');
   if(handles.has(m.handle))issues.push(`Two menus share the link name "${m.handle}" — rename one.`);
   handles.add(m.handle);
   if(m.location!=='custom'&&!m.items.some(i=>i.visible))issues.push(`"${m.title}" shows in the ${m.location} but has no visible links — customers would see an empty ${m.location}. Add a visible link or set it to Not placed.`);
   if(m.location!=='custom'){const other=placed.get(m.location);
    if(other)issues.push(`"${other}" and "${m.title}" are both set to show in the ${m.location} — only one menu can.`);
    else placed.set(m.location,m.title);}
   const check=(it:Item)=>{const name=it.label.trim()||'(unnamed link)';
    if(!it.label.trim())issues.push(`"${m.title}" has a link with no label.`);
    if(TARGET_ROWS[it.type]){
     if(!it.target)issues.push(`"${name}" in "${m.title}": pick a ${it.type} to link to.`);
     else if(!known[it.type].has(it.target))issues.push(`"${name}" in "${m.title}" links to a ${it.type} that no longer exists — pick another.`);}
    if(it.type==='custom'&&!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(it.href.trim()))
     issues.push(`"${name}" in "${m.title}": link must start with /, https://, mailto:, tel: or #.`);};
   const walk=(items:Item[])=>items.forEach(it=>{check(it);walk(it.children)});
   walk(m.items);}}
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
   description:`Its items${menu.location!=='custom'?` and its ${menu.location} placement`:''} go with it once you save.`+(dirty?' You also have other unsaved menu changes — they stay unsaved until you Save.':'')}))return;
  const rest=menus.filter(m=>m.id!==menu.id);setMenus(rest);setSel(rest[0].id);}
 async function save(){setMsg('');setErr('');setBusy(true);
  try{
   const r=await fetch(`/api/dashboard/${slug}/menus`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({menus})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){const norm=(d.data.menus as Menu[]).map(m=>({...m,items:ensure(m.items)}));
    setMenus(norm);setSaved(JSON.stringify(norm));
    const placed=[...new Set(norm.filter(m=>m.location!=='custom').map(m=>m.location))];setMsg(placed.length?`Now showing in: ${placed.map(l=>({header:'header',footer:'footer',mobile:'mobile menu'} as any)[l]||l).join(', ')}.`:'None is placed in header, footer or mobile menu yet, so customers do not see them.');
    router.refresh();}
   else setErr(humanError({status:r.status,server:d.error,action:'Menu save',dataSafe:'Your saved menus are unchanged — your edits are still here.'}));
  }catch{setErr(NETWORK_ERROR('Menu save')+' Your edits are still here.');}
  finally{setBusy(false);}}
 const targetPicker=(it:Item,on:(p:Partial<Item>)=>void)=>{
  const key=TARGET_ROWS[it.type];
  if(key)return <CustomSelect className="input" aria-label={`Pick a ${it.type}`} style={{flex:2,minHeight:44}} value={it.target} onChange={e=>on({target:e.target.value})}>
   <option value="">Pick a {it.type}…</option>
   {targets[key].map(r=><option key={r.id||r.slug} value={it.type==='policy'?r.slug:r.id}>{r.title}</option>)}</CustomSelect>;
  if(it.type==='custom')return <input className="input" aria-label="Custom link address" style={{flex:2,minHeight:44}} placeholder="/shop or https://…" value={it.href} onChange={e=>on({href:e.target.value})}/>;
  return <span className="muted" style={{flex:2,alignSelf:'center'}}>Links to {TYPES.find(t=>t[0]===it.type)?.[1]}</span>;};
 /* Recursive item editor: depth 0..2 (3 levels). `set` replaces this list. */
 const itemList=(items:Item[],set:(next:Item[])=>void,depth:number):React.ReactNode=>
  <div style={{marginLeft:depth?26:0}}>
   {items.map((it,i)=>{
    const on=(p:Partial<Item>)=>set(items.map((x,j)=>j===i?{...x,...p}:x));
    return <div key={it.id}>
     <div style={{border:'1px solid #eceaf4',borderRadius:12,padding:10,marginBottom:8,opacity:it.visible?1:.55}}>
      <div className="row" style={{flexWrap:'wrap'}}>
       <input className="input" aria-label="Link label" style={{flex:1,minWidth:130,minHeight:44}} placeholder="Label" value={it.label} onChange={e=>on({label:e.target.value})}/>
       <CustomSelect className="input" aria-label="Link type" style={{flex:1,minWidth:150,minHeight:44}} value={it.type}
        onChange={e=>on({type:e.target.value,target:'',label:it.label==='New link'?(TYPES.find(t=>t[0]===e.target.value)?.[1].split(' (')[0]||it.label):it.label})}>
        {TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</CustomSelect>
       {targetPicker(it,on)}
      </div>
      <div className="row" style={{marginTop:8,flexWrap:'wrap'}}>
       <input className="input" aria-label="Badge text" style={{width:110,minHeight:44}} placeholder="Badge (Sale)" value={it.badge} onChange={e=>on({badge:e.target.value})}/>
       <label className="row" style={{gap:6,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" checked={it.visible} onChange={e=>on({visible:e.target.checked})} style={{width:20,height:20}}/>Visible</label>
       <label className="row" style={{gap:6,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" checked={it.newTab} onChange={e=>on({newTab:e.target.checked})} style={{width:20,height:20}}/>New tab</label>
       <span style={{flex:1}}/>
       <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} disabled={i===0} aria-label={`Move ${it.label} up`} onClick={()=>set(move(items,i,-1))}>↑</button>
       <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} disabled={i===items.length-1} aria-label={`Move ${it.label} down`} onClick={()=>set(move(items,i,1))}>↓</button>
       {depth<2&&<button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}}
        onClick={()=>on({children:[...it.children,blank()]})}>+ Sub-item</button>}
       <button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label={`Delete ${it.label}`}
        onClick={async()=>{const typed=it.label.trim()&&it.label!=='New link';
          // One tap on ✕ silently dropped a typed link (no undo here).
          if((it.children.length||typed)&&!await confirm({
           title:it.children.length?`Delete "${it.label}" and its sub-items?`:`Delete link "${it.label}"?`,
           danger:true,confirmLabel:'Delete',cancelLabel:'Keep it',
           description:it.children.length?'The whole dropdown goes once you save.':'It goes once you save menus.'}))return;
         set(items.filter((_,j)=>j!==i));}}>✕</button>
      </div>
     </div>
     {it.children.length>0&&itemList(it.children,next=>on({children:next}),depth+1)}
    </div>;})}
  </div>;
 const previewItems=(items:Item[],depth:number):React.ReactNode=>
  items.filter(i=>i.visible).map(i=><div key={i.id} style={{marginLeft:depth*22,marginBottom:4}}>
   {depth===0?<b>{i.label}</b>:<span className="muted">↳ {i.label}</span>}
   {i.badge&&<span className="pill" style={{marginLeft:6}}>{i.badge}</span>}
   {previewItems(i.children,depth+1)}
  </div>);
 if(!menu)return <p className="muted">No menus yet.</p>;
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(340px,100%),1fr))',alignItems:'start',marginTop:20}}>
  <div className="card">
   <label htmlFor="menu-pick">Menu</label>
   <div className="row"><CustomSelect id="menu-pick" className="input" style={{flex:1,minHeight:44}} value={menu.id} onChange={e=>setSel(e.target.value)}>
    {menus.map(m=><option key={m.id} value={m.id}>{m.title} ({({header:'header',footer:'footer',mobile:'mobile menu',custom:'not placed'} as any)[m.location]||m.location})</option>)}</CustomSelect>
    <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={addMenu}>+ Menu</button>
    <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={duplicate}>Duplicate</button>
    {menus.length>1&&<button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} onClick={removeMenu}>Delete</button>}</div>
   <div className="form-grid" style={{marginTop:12}}>
    <div><label htmlFor="menu-title">Title</label><input id="menu-title" className="input" style={{minHeight:44}} value={menu.title}
     onChange={e=>upd({...menu,title:e.target.value,handle:menu.location==='custom'?slugify(e.target.value):menu.handle})}/></div>
    <div><label htmlFor="menu-handle">Link name</label><input id="menu-handle" className="input" style={{minHeight:44}} value={menu.handle} onChange={e=>upd({...menu,handle:e.target.value.toLowerCase().replace(/\s+/g,'-')})} onBlur={e=>upd({...menu,handle:slugify(e.target.value)})}/></div>
    <div><label htmlFor="menu-location">Show in</label><CustomSelect id="menu-location" className="input" style={{minHeight:44}} value={menu.location} onChange={e=>upd({...menu,location:e.target.value})}>
     <option value="header">Header navigation</option><option value="footer">Footer</option>
     <option value="mobile">Mobile menu</option><option value="custom">Not placed (custom)</option></CustomSelect></div>
   </div>
   <p className="muted">One menu per location. Sub-items (3 levels) become dropdowns in the header and columns in the footer. Links to pages/collections/posts follow renames automatically.</p>
   <h4>Items</h4>
   {menu.items.length===0?<p className="muted">No links yet — add your first link below.</p>:itemList(menu.items,updItems,0)}
   <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={()=>updItems([...menu.items,blank()])}>+ Add item</button>
   {issues.length>0&&<div className="error" role="alert" style={{marginTop:16}}>
    <b>Fix before saving:</b><ul style={{margin:'6px 0 0',paddingLeft:18}}>
    {[...new Set(issues)].map((s,n)=><li key={n}>{s}</li>)}</ul></div>}
   {msg&&<div className="success" role="status" style={{marginTop:16}}>{msg}</div>}
   {err&&<div className="error" role="alert" style={{marginTop:16}}>{err}</div>}
   <div style={{marginTop:18}}><SaveStatus dirty={dirty} busy={busy}/></div>
   <button className="btn" disabled={busy||!dirty||issues.length>0} style={{marginTop:8,width:'100%',justifyContent:'center',minHeight:44}} onClick={save}>
    {busy?'Saving…':'Save menus'}</button>
   <p className="muted" style={{marginTop:12}}><Link href={`/s/${slug}`} target="_blank" style={{color:'#6d28d9',fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:44}}>View storefront ↗</Link></p>
  </div>
  <div className="card">
   <h3 style={{marginTop:0}}>Preview</h3>
   {menus.map(m=><div key={m.id} style={{marginBottom:22}}>
    <p style={{margin:'0 0 8px'}}><b>{m.title}</b> <span className="pill">{{header:'Header',footer:'Footer',mobile:'Mobile menu',custom:'Not placed'}[m.location as 'header']||m.location}</span></p>
    {m.items.some(i=>i.visible)?previewItems(m.items,0):<p className="muted">No visible items.</p>}</div>)}
  </div>
 </div>;
}
