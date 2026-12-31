'use client';
import CustomSelect from './custom-select';
import {panelLabel} from './panel-label';
import {useEffect,useRef,useState} from 'react';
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
/* Corrupt stored menus crashed this page ERROR 500 (next51 probe:
   null menu/item, children "bad", object label, targets null;
   visible "false" read visible, location " Header " unplaced).
   Normalise field by field so the editor opens and can be fixed. */
const txt=(v:any,fb='')=>typeof v==='string'?v
 :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
const yes=(v:any,fb=false)=>v===true||v===1||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()))
 ?true:v===false||v===0||(typeof v==='string'&&['false','0'].includes(v.trim().toLowerCase()))?false:fb;
const ensure=(items:any,depth=0):Item[]=>{
 if(!Array.isArray(items)||depth>2)return[];
 const seen=new Set<string>();
 return items.filter((i:any)=>i&&typeof i==='object'&&!Array.isArray(i))
  .map((i:any)=>{let id=txt(i.id).trim()||nid();
   if(seen.has(id))id=nid();seen.add(id);
   const type=TYPES.some(([v])=>v===txt(i.type).trim().toLowerCase())
    ?txt(i.type).trim().toLowerCase():'custom';
   return{id,label:txt(i.label),type,target:txt(i.target),
    href:txt(i.href,'/')||'/',newTab:yes(i.newTab),badge:txt(i.badge).trim(), /* spaces-only badge = blank pill in preview (next60) */
    visible:yes(i.visible,true),children:ensure(i.children,depth+1)};});};
const normMenus=(v:any):Menu[]=>{
 if(!Array.isArray(v))return[];
 const seen=new Set<string>();
 return v.filter((m:any)=>m&&typeof m==='object'&&!Array.isArray(m))
  .map((m:any)=>{let id=txt(m.id).trim()||nid();
   if(seen.has(id))id=nid();seen.add(id);
   const loc=txt(m.location).trim().toLowerCase();
   return{id,handle:slugify(txt(m.handle)||txt(m.title)||'menu'),
    title:txt(m.title),location:['header','footer','mobile'].includes(loc)?loc:'custom',
    items:ensure(m.items)};});};
const normTargets=(v:any):Targets=>{
 const rows=(x:any):Row[]=>{if(!Array.isArray(x))return[];
  // Same target id twice listed the picker option twice (next89).
  const seen=new Set<string>();const out:Row[]=[];
  for(const r of x){if(!r||typeof r!=='object'||Array.isArray(r))continue;
   const id=txt(r.id).trim()||undefined,slug=txt(r.slug).trim()||undefined;
   const key=id||slug;if(!key||seen.has(key))continue;seen.add(key);
   out.push({id,slug,title:txt(r.title).trim()||slug||id||''});}
  return out;};
 const t=v&&typeof v==='object'?v:{};
 return{collections:rows(t.collections),products:rows(t.products),
  pages:rows(t.pages),posts:rows(t.posts),policies:rows(t.policies)};};
export function MenusEditor({slug:slugRaw,initial,targets:targetsRaw}:{slug:string;initial:Menu[];targets:Targets}){
 const router=useRouter();const confirm=useConfirm();
 const slug=txt(slugRaw).trim();
 const targets=normTargets(targetsRaw);
 const start=normMenus(initial);
 const [menus,setMenus]=useState<Menu[]>(start);
 const [sel,setSel]=useState(start[0]?.id||'');
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(()=>JSON.stringify(start));
 const busyRef=useRef(false);const confirmRef=useRef(false);
 const menusRef=useRef(menus);menusRef.current=menus;
 const dirty=JSON.stringify(menus)!==saved;
 useEffect(()=>{if(dirty)setMsg('');},[dirty]);
 // A save error stayed while the seller fixed the link it complained
 // about (dirty was already true, so the effect above never re-ran).
 useEffect(()=>{setErr('');},[menus]);
 // Was beforeunload-only: sidebar/bottom-nav clicks discarded menu edits.
 useUnsavedGuard(dirty,'menu changes');
 const issues:string[]=[];const warnings:string[]=[];{const handles=new Set<string>();const placed=new Map<string,string>();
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
    /* "//evil.example" starts with / too — protocol-relative left
       the store with no warning and Save enabled (next60 probe). */
    if(it.type==='custom'&&(/^\/[\/\\]/.test(it.href.trim())
      ||!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(it.href.trim())))
     issues.push(`"${name}" in "${m.title}": link must start with /, https://, mailto:, tel: or # — not //.`); 
    // Hidden parent, visible children (next95): children looked live
    // in the editor but never show, because the parent is hidden.
    const anyVisible=(xs:Item[]):boolean=>xs.some(x=>x.visible||anyVisible(x.children));
    if(!it.visible&&anyVisible(it.children))
     warnings.push(`"${name}" in "${m.title}" is hidden, so its visible sub-items never show to customers — show "${name}" when you want them back.`);
    if(it.type==='custom'&&/^mailto:/i.test(it.href.trim())
      &&!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(it.href.trim()))
     issues.push(`"${name}" in "${m.title}": that email link is not a valid email address — check it after mailto:.`);
    if(it.type==='custom'&&/^tel:/i.test(it.href.trim())
      &&it.href.replace(/\D/g,'').length<7)
     issues.push(`"${name}" in "${m.title}": that phone link has too few digits to call — check it after tel:.`);};
   const walk=(items:Item[])=>items.forEach(it=>{check(it);walk(it.children)});
   walk(m.items);}}
 const uniqueHandle=(base:string)=>{const taken=new Set(menus.map(m=>m.handle));
  let h=slugify(base);for(let n=2;taken.has(h);n++)h=`${slugify(base)}-${n}`;return h;};
 const menu=menus.find(m=>m.id===sel)||menus[0];
 const upd=(m:Menu)=>setMenus(ms=>ms.map(x=>x.id===m.id?m:x));
 const updItems=(items:Item[])=>menu&&upd({...menu,items});
 const move=<T,>(a:T[],i:number,d:number)=>{const n=[...a];const j=i+d;if(j<0||j>=n.length)return a;[n[i],n[j]]=[n[j],n[i]];return n};
 // Move-to-edge disables the tapped button and Remove unmounts it:
 // focus fell to <body> (next89). Land on the item's label instead.
 const focusItem=(id:string)=>setTimeout(()=>document.querySelector<HTMLInputElement>(`input[data-menu-item="${CSS.escape(id)}"]`)?.focus(),60);
 function addMenu(){const m:Menu={id:nid(),handle:uniqueHandle(`menu-${menus.length+1}`),title:`Menu ${menus.length+1}`,location:'custom',items:[blank('Home')]};
  setMenus([...menus,m]);setSel(m.id);}
 function duplicate(){if(!menu)return;const copy:Menu=JSON.parse(JSON.stringify(menu));
  copy.id=nid();copy.title=menu.title+' copy';copy.handle=uniqueHandle(menu.handle+'-copy');copy.location='custom';
  const reid=(i:Item)=>{i.id=nid();i.children.forEach(reid)};copy.items.forEach(reid);
  setMenus([...menus,copy]);setSel(copy.id);}
 async function removeMenu(){if(!menu||menus.length<2||confirmRef.current)return;
  confirmRef.current=true;const target=menu;
  try{
  if(!await confirm({title:`Delete menu "${target.title}"?`,danger:true,confirmLabel:'Delete menu',cancelLabel:'Keep it',
   description:`Its items${target.location!=='custom'?` and its ${target.location} placement`:''} go with it once you save.`+(dirty?' You also have other unsaved menu changes — they stay unsaved until you Save.':'')}))return;
  const rest=menusRef.current.filter(m=>m.id!==target.id);setMenus(rest);setSel(rest[0]?.id||'');
  }finally{confirmRef.current=false}}
 async function save(){if(busyRef.current)return;busyRef.current=true;
  const sent=menus;setMsg('');setErr('');setBusy(true);
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/menus`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({menus:sent})});
   const d=await r.json().catch(()=>({}));
   /* ok:"false" (string) passed ok!==false and claimed Saved
      on an echo the server never confirmed (next57 shape). */
   // Echo identity (next73): a stale echo (old titles) overwrote the
   // rename, marked it saved and claimed "Now showing in: header".
   // The API echoes the menus it stored; handles/titles/placement/
   // link labels must be the ones sent (targets may be re-id'd).
   const proj=(ms:Menu[]):any=>ms.map(m=>({handle:m.handle,title:m.title,location:m.location,
    items:(function walk(items:Item[]):any{return items.map(i=>({label:i.label,children:walk(i.children)}))})(m.items)}));
   const echoMenus=r.ok&&d.ok===true&&Array.isArray(d.data?.menus)?normMenus(d.data.menus):null;
   if(echoMenus&&JSON.stringify(proj(echoMenus))===JSON.stringify(proj(normMenus(sent)))){const norm=echoMenus;
    setSaved(JSON.stringify(norm));
    // Typing during the save was overwritten by the server echo.
    if(JSON.stringify(menusRef.current)!==JSON.stringify(sent))
     setMsg('Saved — your newer edits are not saved yet.');
    else{setMenus(norm);
     const placed=[...new Set(norm.filter(m=>m.location!=='custom').map(m=>m.location))];setMsg(placed.length?`Now showing in: ${placed.map(l=>({header:'header',footer:'footer',mobile:'mobile menu'} as any)[l]||l).join(', ')}.`:'None is placed in header, footer or mobile menu yet, so customers do not see them.');}
    router.refresh();}
   else setErr(r.ok?'Save could not be confirmed — your edits are still here and not saved yet. Tap Save again.'
    :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Menu save',dataSafe:'Your saved menus are unchanged — your edits are still here.'}));
  }catch{setErr(NETWORK_ERROR('Menu save')+' Your edits are still here.');}
  finally{busyRef.current=false;setBusy(false);}}
 const targetPicker=(it:Item,on:(p:Partial<Item>)=>void)=>{
  const key=TARGET_ROWS[it.type];
  if(key)return <CustomSelect className="input" aria-label={`Pick a ${it.type} for ${it.label||'this link'}`} style={{flex:2,minHeight:44}} value={it.target} onChange={e=>on({target:e.target.value})}>
   <option value="">Pick a {it.type}…</option>
   {/* Two collections titled "Summer" were identical options
       (next60 probe) — label duplicates with their slug/id. */}
   {targets[key].map(r=><option key={r.id||r.slug} value={it.type==='policy'?r.slug:r.id}>{r.title}{targets[key].filter(x=>x.title===r.title).length>1?` (${r.slug||r.id})`:''}</option>)}</CustomSelect>;
  if(it.type==='custom')return <input className="input" aria-label={`Custom link address for ${it.label||'this link'}`} style={{flex:2,minHeight:44}} placeholder="/shop or https://…" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" value={it.href} onChange={e=>on({href:e.target.value})}/>;
  return <span className="muted" style={{flex:2,alignSelf:'center'}}>Links to {TYPES.find(t=>t[0]===it.type)?.[1]}</span>;};
 /* Recursive item editor: depth 0..2 (3 levels). `set` replaces this list. */
 const itemList=(items:Item[],set:(next:Item[])=>void,depth:number):React.ReactNode=>
  <div style={{marginLeft:depth?26:0}}>
   {items.map((it,i)=>{
    const on=(p:Partial<Item>)=>set(items.map((x,j)=>j===i?{...x,...p}:x));
    return <div key={it.id}>
     <div style={{border:'1px solid #eceaf4',borderRadius:12,padding:10,marginBottom:8,opacity:it.visible?1:.55}}>
      <div className="row" style={{flexWrap:'wrap'}}>
       <input className="input" data-menu-item={it.id} aria-label={`Link ${i+1} label${it.label?` (${it.label})`:''}${depth?` sub-item level ${depth+1}`:''}`} style={{flex:1,minWidth:130,minHeight:44}} placeholder="Label" value={it.label} onChange={e=>on({label:e.target.value})}/>
       <CustomSelect className="input" aria-label={`Link ${i+1} type${it.label?` (${it.label})`:''}${depth?` sub-item level ${depth+1}`:''}`} style={{flex:1,minWidth:150,minHeight:44}} value={it.type}
        onChange={e=>on({type:e.target.value,target:'',label:it.label==='New link'?(TYPES.find(t=>t[0]===e.target.value)?.[1].split(' (')[0]||it.label):it.label})}>
        {TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</CustomSelect>
       {targetPicker(it,on)}
      </div>
      <div className="row" style={{marginTop:8,flexWrap:'wrap'}}>
       <input className="input" aria-label={`Badge text for link ${i+1}${it.label?` (${it.label})`:''}${depth?` sub-item level ${depth+1}`:''}`} style={{width:110,minHeight:44}} placeholder="Badge (Sale)" value={it.badge} onChange={e=>on({badge:e.target.value})}/>
       <label className="row" style={{gap:6,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" checked={it.visible} onChange={e=>on({visible:e.target.checked})} style={{width:20,height:20}}/>Visible</label>
       <label className="row" style={{gap:6,alignItems:'center',minHeight:44,cursor:'pointer'}}><input type="checkbox" checked={it.newTab} onChange={e=>on({newTab:e.target.checked})} style={{width:20,height:20}}/>New tab</label>
       <span style={{flex:1}}/>
       <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} disabled={i===0} aria-label={`Move ${it.label} up (link ${i+1}${depth?`, sub-item level ${depth+1}`:''})`} onClick={()=>{set(move(items,i,-1));focusItem(it.id)}}>↑</button>
       <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} disabled={i===items.length-1} aria-label={`Move ${it.label} down (link ${i+1}${depth?`, sub-item level ${depth+1}`:''})`} onClick={()=>{set(move(items,i,1));focusItem(it.id)}}>↓</button>
       {depth<2&&<button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}}
        aria-label={`Add sub-item under ${it.label||`link ${i+1}`} (link ${i+1}${depth?`, sub-item level ${depth+1}`:''})`}
        onClick={()=>{const b=blank();on({children:[...it.children,b]});focusItem(b.id)}}>+ Sub-item</button>}
       <button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label={`Delete ${it.label} (link ${i+1}${depth?`, sub-item level ${depth+1}`:''})`}
        onClick={async()=>{if(confirmRef.current)return;confirmRef.current=true;
          try{const typed=it.label.trim()&&it.label!=='New link';
          // One tap on ✕ silently dropped a typed link (no undo here).
          if((it.children.length||typed)&&!await confirm({
           title:it.children.length?`Delete "${it.label}" and its sub-items?`:`Delete link "${it.label}"?`,
           danger:true,confirmLabel:'Delete',cancelLabel:'Keep it',
           description:it.children.length?'The whole dropdown goes once you save.':'It goes once you save menus.'}))return;
         const rest=items.filter((_,j)=>j!==i);set(rest);if(rest.length)focusItem(rest[Math.min(i,rest.length-1)].id);}finally{confirmRef.current=false}}}>✕</button>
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
   <div className="row" style={{flexWrap:'wrap'}}>{/* Picker squeezed to 28px wide beside +Menu/Duplicate/Delete at 390 (next57 audit) — wrap instead. */}<CustomSelect id="menu-pick" className="input" style={{flex:'1 1 160px',minWidth:160,minHeight:44}} value={menu.id} onChange={e=>setSel(e.target.value)}>
    {menus.map(m=><option key={m.id} value={m.id}>{m.title} ({({header:'header',footer:'footer',mobile:'mobile menu',custom:'not placed'} as any)[m.location]||m.location})</option>)}</CustomSelect>
    <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={addMenu}>+ Menu</button>
    <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={duplicate}>Duplicate</button>
    {menus.length>1&&<button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} onClick={removeMenu}>Delete</button>}</div>
   <div className="form-grid" style={{marginTop:12}}>
    <div><label htmlFor="menu-title">Title</label><input id="menu-title" className="input" style={{minHeight:44}} value={menu.title}
     onChange={e=>upd({...menu,title:e.target.value,handle:menu.location==='custom'?slugify(e.target.value):menu.handle})}/></div>
    <div><label htmlFor="menu-handle">Link name</label><input id="menu-handle" className="input" style={{minHeight:44}} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={menu.handle} onChange={e=>upd({...menu,handle:e.target.value.toLowerCase().replace(/\s+/g,'-')})} onBlur={e=>upd({...menu,handle:slugify(e.target.value)})}/></div>
    <div><label htmlFor="menu-location">Show in</label><CustomSelect id="menu-location" className="input" style={{minHeight:44}} value={menu.location} onChange={e=>upd({...menu,location:e.target.value})}>
     <option value="header">Header navigation</option><option value="footer">Footer</option>
     <option value="mobile">Mobile menu</option><option value="custom">Not placed (custom)</option></CustomSelect></div>
   </div>
   <p className="muted">One menu per location. Sub-items (3 levels) become dropdowns in the header and columns in the footer. Links to pages/collections/posts follow renames automatically.</p>
   <h4>Items</h4>
   {menu.items.length===0?<p className="muted">No links yet — add your first link below.</p>:itemList(menu.items,updItems,0)}
   <button type="button" className="btn secondary small" style={{minHeight:44,minWidth:44}} onClick={()=>{const b=blank();updItems([...menu.items,b]);focusItem(b.id)}}>+ Add item</button>
   {warnings.length>0&&<div role="status" style={{marginTop:16,color:'#b45309',fontWeight:650}}>
    <ul style={{margin:0,paddingLeft:18}}>{[...new Set(warnings)].map((s,n)=><li key={n}>⚠ {s}</li>)}</ul></div>}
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
    <p style={{margin:'0 0 8px'}}><b>{m.title}</b> <span className="pill">{{header:'Header',footer:'Footer',mobile:'Mobile menu',custom:'Not placed'}[m.location as 'header']||panelLabel(m.location)}</span></p>
    {m.items.some(i=>i.visible)?previewItems(m.items,0):<p className="muted">No visible items.</p>}</div>)}
  </div>
 </div>;
}
