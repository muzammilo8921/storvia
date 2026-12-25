'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {useConfirm} from './modal-drawer';
import {toast} from './toast';
/** Header & footer editor (complete100/050): edits theme.header/theme.footer
 * via POST /api/dashboard/[slug]/header-footer, with live preview. */
type LinkT={label:string;href:string};
export function HeaderFooterEditor({slug,storeName,theme,initialHeader,initialFooter}:{slug:string;storeName:string;theme:any;initialHeader:any;initialFooter:any}){
 const router=useRouter();const confirmDialog=useConfirm();
 const [h,setH]=useState<any>(initialHeader);const [f,setF]=useState<any>(initialFooter);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(()=>JSON.stringify({header:initialHeader,footer:initialFooter}));
 const dirty=JSON.stringify({header:h,footer:f})!==saved;
 // Unsaved edits live only in this tab — warn before reload/close drops them
 // (same guard as the menus editor, r2-084).
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault()};
  window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);
 // Removing a column drops all its links at once; confirm first (glass
 // ModalProvider dialog) when it actually holds links. Removal is local
 // until Save, so say so instead of implying it is already live.
 async function removeColumn(col:any){const n=(col.links||[]).filter((l:LinkT)=>l.label?.trim()).length;
  if(n&&!(await confirmDialog({title:`Remove “${col.title||'Untitled'}” column?`,danger:true,
   description:`Its ${n} link${n===1?'':'s'} will be removed from your footer when you save. Nothing changes on your store until then.`,
   confirmLabel:'Remove column',cancelLabel:'Keep it'})))return;
  setFv('columns',(f.columns||[]).filter((c:any)=>c!==col))}
 const set=(k:string,v:any)=>setH((p:any)=>({...p,[k]:v}));const setFv=(k:string,v:any)=>setF((p:any)=>({...p,[k]:v}));
 const move=(arr:any[],i:number,dir:number)=>{const a=[...arr];const j=i+dir;if(j<0||j>=a.length)return a;[a[i],a[j]]=[a[j],a[i]];return a};
 async function save(){setMsg('');setErr('');
  // Clean before POST: blank rows from "+ Add link/column" would fail the API
  // schema (label/title min 1) with a cryptic error; the API drops them anyway.
  const cleanLinks=(links:LinkT[]=[])=>(links||[]).filter(l=>l.label?.trim()).map(l=>({label:l.label.trim(),href:(l.href||'/').trim()||'/'}));
  const header={...h,logoText:(h.logoText||'').trim(),logoImage:(h.logoImage||'').trim(),
   announcementLink:(h.announcementLink||'').trim(),background:(h.background||'').trim(),textColor:(h.textColor||'').trim(),
   logoWidth:Math.min(320,Math.max(24,Number(h.logoWidth)||140)),nav:cleanLinks(h.nav)};
  const footer={...f,about:(f.about||'').trim(),background:(f.background||'').trim(),textColor:(f.textColor||'').trim(),
   newsletterTitle:(f.newsletterTitle||'').trim()||'Get offers first',copyright:(f.copyright||'').trim(),
   columns:(f.columns||[]).filter((c:any)=>c.title?.trim()).map((c:any)=>({...c,title:c.title.trim(),links:cleanLinks(c.links)}))};
  const bad=[...header.nav,...footer.columns.flatMap((c:any)=>c.links)].find((l:LinkT)=>!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(l.href));
  if(bad){setErr(`Link “${bad.label}” must start with /, https://, mailto:, tel: or # (e.g. /shop).`);return}
  // Mirror the API schema (lib/header-footer.ts) so these fail here with a
  // named, fixable message instead of the server's raw zod issue text.
  if(header.announcementLink&&!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(header.announcementLink)){
   setErr('Announcement link must start with /, https://, mailto:, tel: or # (e.g. /shop), or be left blank.');return}
  if(header.logoImage&&!/^(https?:\/\/|\/|data:image\/)/i.test(header.logoImage)){
   setErr('Logo image URL must be a full https:// address (or left blank for a text logo).');return}
  const badColor=[['Header background',header.background],['Header text',header.textColor],
   ['Footer background',footer.background],['Footer text',footer.textColor]]
   .find(([,v])=>v&&!/^#[0-9a-f]{3,8}$/i.test(v));
  if(badColor){setErr(`${badColor[0]} colour “${badColor[1]}” is not a hex colour — use one like #111827, or clear it to use the theme colour.`);return}
  setBusy(true);
  try{
   const r=await fetch(`/api/dashboard/${slug}/header-footer`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({header,footer})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setH(header);setF(footer);setSaved(JSON.stringify({header,footer}));
    setMsg('Header & footer saved. Open your store to see them.');
    toast.success('Header & footer saved — live on your store.',{action:{label:'View store',href:`/s/${slug}`}});
    router.refresh()}
   else{const m=d.error||'Failed to save.';setErr(m);toast.error(m)}
  }catch{const m='Could not reach the server. Check your connection and try again.';setErr(m);toast.error(m)}
  finally{setBusy(false)}}
 const check=(label:string,v:boolean,on:(v:boolean)=>void)=><label className="row" style={{gap:8,alignItems:'center'}}>
  <input type="checkbox" checked={!!v} onChange={e=>on(e.target.checked)} style={{width:20,height:20}}/>{label}</label>;
 const colorField=(label:string,v:string,on:(v:string)=>void)=><div><label>{label} (blank = theme)</label>
  <div className="row"><input type="color" value={/^#[0-9a-f]{6}$/i.test(v||'')?v:'#111827'} onChange={e=>on(e.target.value)} style={{width:52,height:44,border:0,background:'none'}}/>
  <input className="input" style={{flex:1}} placeholder="#111827" value={v||''} onChange={e=>on(e.target.value)}/>
  {v&&<button type="button" className="btn secondary small" onClick={()=>on('')}>Clear</button>}</div></div>;
 const linkRows=(links:LinkT[],on:(l:LinkT[])=>void)=><div>
  {links.map((l,i)=><div key={i} className="row" style={{marginBottom:8}}>
   <input className="input" style={{flex:1}} placeholder="Label" maxLength={60} value={l.label} onChange={e=>{const a=[...links];a[i]={...a[i],label:e.target.value};on(a)}}/>
   <input className="input" style={{flex:2}} placeholder="/shop or https://…" maxLength={500} value={l.href} onChange={e=>{const a=[...links];a[i]={...a[i],href:e.target.value};on(a)}}/>
   <button type="button" className="btn secondary small" aria-label={`Move link ${i+1} up`} title="Move up" disabled={i===0} onClick={()=>on(move(links,i,-1))}>↑</button>
   <button type="button" className="btn secondary small" aria-label={`Move link ${i+1} down`} title="Move down" disabled={i===links.length-1} onClick={()=>on(move(links,i,1))}>↓</button>
   <button type="button" className="btn danger small" aria-label={`Remove link ${i+1}`} title="Remove link" onClick={()=>on(links.filter((_,j)=>j!==i))}>✕</button>
  </div>)}
  <button type="button" className="btn secondary small" disabled={links.length>=12}
   title={links.length>=12?'Maximum 12 links here':undefined}
   onClick={()=>on([...links,{label:'',href:'/'}])}>+ Add link</button>
  {links.length>=10&&<span className="muted" style={{marginLeft:8}}>{links.length}/12 links</span>}
 </div>;
 const dark=theme.headerStyle==='dark';
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(340px,100%),1fr))',alignItems:'start',marginTop:20}}>
  <div className="card">
   <div aria-live="polite">{msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}</div>
   <h3 style={{marginTop:0}}>Header</h3>
   <label>Logo text (blank = store name)</label><input className="input" maxLength={80} value={h.logoText||''} onChange={e=>set('logoText',e.target.value)} placeholder={storeName}/>
   <label>Logo image URL (blank = text logo)</label><input className="input" maxLength={2000} inputMode="url" value={h.logoImage||''} onChange={e=>set('logoImage',e.target.value)} placeholder="https://…/logo.png"/>
   <label>Logo width (px)</label><input className="input" type="number" min={24} max={320} value={h.logoWidth??140} onChange={e=>set('logoWidth',Number(e.target.value))}/>
   <div className="form-grid">{colorField('Header background',h.background,v=>set('background',v))}{colorField('Header text',h.textColor,v=>set('textColor',v))}</div>
   <div className="grid" style={{gap:10,margin:'14px 0'}}>
    {check('Sticky header (stays on scroll)',h.sticky,v=>set('sticky',v))}
    {check('Show announcement bar (text set in Theme)',h.showAnnouncement,v=>set('showAnnouncement',v))}
    {check('Show cart button',h.showCart,v=>set('showCart',v))}
   </div>
   <label>Announcement link (optional)</label><input className="input" maxLength={500} value={h.announcementLink||''} onChange={e=>set('announcementLink',e.target.value)} placeholder="/shop"/>
   <h4>Navigation menu</h4>
   <p className="muted">Paths are store-relative: <code>/</code> home, <code>/shop</code>, <code>/blog</code>, <code>/track</code>, <code>/pages/about</code> — or a full https:// link.</p>
   {linkRows(h.nav||[],l=>set('nav',l))}
   <h3 style={{marginTop:28}}>Footer</h3>
   <label>About text (blank = store description)</label><textarea className="input" rows={3} maxLength={1000} value={f.about||''} onChange={e=>setFv('about',e.target.value)}/>
   <div className="form-grid">{colorField('Footer background',f.background,v=>setFv('background',v))}{colorField('Footer text',f.textColor,v=>setFv('textColor',v))}</div>
   <div className="grid" style={{gap:10,margin:'14px 0'}}>
    {check('Show contact details (from Settings)',f.showContact,v=>setFv('showContact',v))}
    {check('Show social links (from Settings)',f.showSocial,v=>setFv('showSocial',v))}
    {check('Show published pages column',f.showPages,v=>setFv('showPages',v))}
    {check('Show newsletter signup (real subscribers)',f.showNewsletter,v=>setFv('showNewsletter',v))}
    {check('Show “Powered by Storvia”',f.showPoweredBy,v=>setFv('showPoweredBy',v))}
   </div>
   {f.showNewsletter&&<><label>Newsletter title</label><input className="input" maxLength={120} value={f.newsletterTitle||''} onChange={e=>setFv('newsletterTitle',e.target.value)}/></>}
   <label>Copyright line (blank = © year + store name)</label><input className="input" maxLength={300} value={f.copyright||''} onChange={e=>setFv('copyright',e.target.value)}/>
   <h4>Footer columns (max 4)</h4>
   {(f.columns||[]).map((col:any,i:number)=><div key={i} style={{border:'1px solid #eceaf4',borderRadius:12,padding:12,marginBottom:12}}>
    <div className="row" style={{marginBottom:10}}>
     <input className="input" style={{flex:1}} placeholder="Column title" maxLength={60} value={col.title}
      onChange={e=>{const a=[...f.columns];a[i]={...a[i],title:e.target.value};setFv('columns',a)}}/>
     <button type="button" className="btn secondary small" aria-label={`Move column ${i+1} up`} title="Move up" disabled={i===0} onClick={()=>setFv('columns',move(f.columns,i,-1))}>↑</button>
     <button type="button" className="btn secondary small" aria-label={`Move column ${i+1} down`} title="Move down" disabled={i===f.columns.length-1} onClick={()=>setFv('columns',move(f.columns,i,1))}>↓</button>
     <button type="button" className="btn danger small" aria-label={`Remove column ${i+1}${col.title?` (${col.title})`:''}`} title="Remove column" onClick={()=>removeColumn(col)}>Remove</button>
    </div>
    {linkRows(col.links||[],l=>{const a=[...f.columns];a[i]={...a[i],links:l};setFv('columns',a)})}
   </div>)}
   {(f.columns||[]).length<4&&<button type="button" className="btn secondary small"
    onClick={()=>setFv('columns',[...(f.columns||[]),{title:'Links',links:[{label:'Shop',href:'/shop'}]}])}>+ Add column</button>}
   <button className="btn" disabled={busy||!dirty} style={{marginTop:22,width:'100%',justifyContent:'center'}} onClick={save}>{busy?'Saving…':dirty?'Save header & footer':'Saved ✓'}</button>
   {dirty&&!busy&&<p className="muted" style={{marginTop:8,textAlign:'center'}}>Unsaved changes</p>}
   <p className="muted" style={{marginTop:12}}><Link href={`/s/${slug}`} target="_blank" style={{color:'#6d28d9',fontWeight:700}}>View storefront ↗</Link></p>
  </div>
  <div className="card" style={{padding:0,overflow:'hidden',background:theme.background,color:theme.text,fontFamily:theme.font}}>
   <p className="muted" style={{padding:'12px 16px 0'}}>Live preview</p>
   {h.showAnnouncement&&theme.announcement&&<div className="announce" style={{background:theme.primary}}>{theme.announcement}</div>}
   <div className="row between" style={{padding:'14px 18px',background:h.background||(dark?theme.primary:'transparent'),color:h.textColor||(dark?'#fff':theme.text),borderBottom:'1px solid #eceaf4',flexWrap:'wrap'}}>
    {h.logoImage?<img src={h.logoImage} alt="" style={{width:h.logoWidth||140,maxHeight:48,objectFit:'contain'}}/>:<b style={{fontSize:20}}>{h.logoText||storeName}</b>}
    <span className="row" style={{flexWrap:'wrap'}}>{(h.nav||[]).filter((l:LinkT)=>l.label).map((l:LinkT,i:number)=><span key={i}>{l.label}</span>)}
     {h.showCart&&<span className="btn small" style={{background:theme.accent}}>Cart</span>}</span>
   </div>
   <div style={{padding:'36px 18px',textAlign:'center'}} className="muted">— your store pages —</div>
   <div style={{background:f.background||theme.primary,color:f.textColor||'#d1d5db',padding:'24px 18px'}}>
    <div className="row between" style={{alignItems:'flex-start',flexWrap:'wrap',gap:24}}>
     <div style={{maxWidth:260}}><b style={{color:f.textColor||'#fff',fontSize:18}}>{storeName}</b>
      <p style={{margin:'8px 0'}}>{f.about||'Your store description'}</p>
      {f.showNewsletter&&<p style={{margin:0}}><b style={{color:f.textColor||'#fff'}}>{f.newsletterTitle}</b><br/>[ email ] [ Join ]</p>}</div>
     {(f.columns||[]).map((col:any,i:number)=><div key={i}><b style={{color:f.textColor||'#fff'}}>{col.title}</b>
      {(col.links||[]).filter((l:LinkT)=>l.label).map((l:LinkT,j:number)=><div key={j} style={{marginTop:6}}>{l.label}</div>)}</div>)}
     {f.showPages&&<div><b style={{color:f.textColor||'#fff'}}>Pages</b><div style={{marginTop:6}} className="muted">your published pages</div></div>}
    </div>
    <p style={{marginTop:20}}>{f.copyright||`© ${new Date().getFullYear()} ${storeName}`}{f.showPoweredBy?' · Powered by Storvia':''}</p>
   </div>
  </div>
 </div>;
}
