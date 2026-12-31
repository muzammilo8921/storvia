'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {PanelPagination} from './panel-pagination';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
/** Redirects manager (FEATURE-PARITY §12): old -> new address, 301/302,
 * CSV import/export, hit counts, 404 monitor with one-click redirect. */
type Redirect={id:string;fromPath:string;toPath:string;statusCode:number;hits:number;lastHitAt?:string|null};
type NotFound={id:string;path:string;hits:number;referrer:string;lastHitAt:string};
// Corrupt rows (null, object paths, "FALSE"-style codes, year-9999 dates,
// duplicate ids) crashed the panel or printed as fact (next57).
const cleanDate=(v:any)=>{if(typeof v!=='string')return null;const t=new Date(v).getTime();
 return Number.isFinite(t)&&new Date(t).getFullYear()<2100?v:null};
const cleanHits=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>0?Math.floor(v):0;
function normRows(v:any):Redirect[]{if(!Array.isArray(v))return[];const seen=new Set<string>();const out:Redirect[]=[];
 for(const r of v){if(!r||typeof r!=='object'||typeof r.id!=='string'||!r.id||seen.has(r.id))continue;
  if(typeof r.fromPath!=='string'||!r.fromPath||typeof r.toPath!=='string'||!r.toPath)continue;
  seen.add(r.id);out.push({id:r.id,fromPath:r.fromPath,toPath:r.toPath,
   statusCode:Number(r.statusCode)===302?302:301,hits:cleanHits(r.hits),lastHitAt:cleanDate(r.lastHitAt)});}
 return out;}
function normNotFound(v:any):NotFound[]{if(!Array.isArray(v))return[];const seen=new Set<string>();const out:NotFound[]=[];
 for(const n of v){if(!n||typeof n!=='object'||typeof n.id!=='string'||!n.id||seen.has(n.id))continue;
  if(typeof n.path!=='string'||!n.path)continue;seen.add(n.id);
  out.push({id:n.id,path:n.path,hits:cleanHits(n.hits),
   referrer:typeof n.referrer==='string'?n.referrer:'',lastHitAt:cleanDate(n.lastHitAt)||''});}
 return out;}
export function RedirectsManager({slug,initial,notFound,canEdit,redirectTotal,notFoundTotal}:
 {slug:string;initial:Redirect[];notFound:NotFound[];canEdit:boolean;redirectTotal?:number;notFoundTotal?:number}){
 const router=useRouter();const confirm=useConfirm();
 const [rows,setRows]=useState(()=>normRows(initial));
 const cleanNotFound=normNotFound(notFound);
 const [fromPath,setFromPath]=useState('');const [toPath,setToPath]=useState('');
 const [statusCode,setStatusCode]=useState(301);
 const [editing,setEditing]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [importErrors,setImportErrors]=useState<string[]>([]);
 const [page,setPage]=useState(1);const [per,setPer]=useState(25);
 const [busyId,setBusyId]=useState('');
 const [result,setResult]=useState<{zone:string;text:string;err?:boolean}|null>(null);
 // True dirty: editing a row untouched (or reverted) is not unsaved, and
 // flipping 301->302 alone is — both used to read the wrong way.
 const editRow=editing?rows.find(r=>r.id===editing):null;
 const formDirty=editRow
  ?fromPath!==editRow.fromPath||toPath!==editRow.toPath||statusCode!==editRow.statusCode
  :!!(fromPath.trim()||toPath.trim()||statusCode!==301);
 useUnsavedGuard(formDirty,'redirect changes');
 // Typed-but-unsaved form must never be silently overwritten by Edit /
 // Cancel / a 404 row's Redirect button.
 async function guardForm(next:()=>void){
  if(confirmRef.current)return;confirmRef.current=true;
  try{
  if(formDirty&&!await confirm({title:'Discard the redirect you are typing?',danger:true,
   description:'The old/new address in the form above has not been saved yet.',
   confirmLabel:'Discard it',cancelLabel:'Keep typing'}))return;
  next();
  }finally{confirmRef.current=false}
 }
 const norm=(s:string)=>s.trim().toLowerCase().replace(/\/$/,'');
 const formProblem=(()=>{
  const f=fromPath.trim(),t=toPath.trim(); if(!f||!t)return '';
  if(norm(f)===norm(t))return 'Old and new address are the same — pick a different new address.';
  if(/^https?:\/\//i.test(f))return 'Old address must be inside your store (like /old-page), not a full web address.';
  // Silently reinterpreted / server-rejected shapes (next95): http://
  // had its host dropped (/page), //evil + javascript: became dead
  // internal paths, ?query/#fragment were stripped, /cart reserved.
  if(norm(f)===''||norm(f)==='/')return 'Old address cannot be the store home page itself — type the old page address, like /old-page.';
  if(['api','dashboard','owner','login','signup','owner-login','onboarding','cart','checkout','account'].some(p=>{const n=norm(f).replace(/^\//,'');return n===p||n.startsWith(p+'/')}))
   return 'That old address is reserved — the store already uses it, so it cannot redirect. Check the address.';
  if(/^http:\/\//i.test(t))return 'New address starting http:// would lose its website name and point inside your store instead. Use the https:// address, or an inside address like /shop.';
  if(t.startsWith('//'))return 'New address cannot start with // — type the full https:// address or an inside address like /shop.';
  if(/^[a-z][a-z0-9+.-]*:/i.test(t)&&!/^https:\/\//i.test(t))return 'New address must be inside your store (like /shop) or a full https:// address — other kinds of links cannot be a redirect target.';
  if(/[?#]/.test(f)||/[?#]/.test(t))return 'Addresses cannot contain ? or # here — that part would be dropped silently, so remove it and check the address still points where you mean.';
  if(/\\/.test(f)||/\\/.test(t))return 'Addresses cannot contain backslashes (\\). Use forward slashes (/).';
  if(/\s/.test(f)||/\s/.test(t))return 'Addresses cannot contain spaces — check for a stray space.';
  if(rows.some(r=>r.id!==editing&&norm(r.fromPath)===norm(f)))return 'That old address already has a redirect — edit that row instead of adding a second one.';
  if(rows.some(r=>norm(r.fromPath)===norm(t)))return 'Loop: the new address already redirects somewhere else, so visitors would bounce. Point this straight at the final address.';
  return '';
 })();
 // Corrupt totals printed as fact ("of 999999999", next88 probe).
 const total=Number.isInteger(redirectTotal)&&redirectTotal!>=rows.length&&redirectTotal!<=1000000?redirectTotal!:rows.length;
 const curPage=Math.min(page,Math.max(1,Math.ceil(rows.length/per)));
 const shown=rows.slice((curPage-1)*per,curPage*per);
 const fileRef=useRef<HTMLInputElement>(null);
 const busyRef=useRef(false);const confirmRef=useRef(false);const refreshSeq=useRef(0);
 const formRef=useRef({fromPath,toPath,statusCode,editing});
 formRef.current={fromPath,toPath,statusCode,editing};
 async function refresh(){
  const seq=++refreshSeq.current;
  try{const r=await fetch(`/api/dashboard/${slug}/redirects`);
   const d=await r.json().catch(()=>({}));
   if(seq!==refreshSeq.current)return; // a newer refresh already landed
   // GET returns no ok field; ok:'false' (string) still passed ok!==false.
   if(r.ok&&(d.ok===true||d.ok===undefined)&&Array.isArray(d.data?.redirects))setRows(normRows(d.data.redirects));
   else setResult({zone:'form',err:true,text:humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Refresh',dataSafe:'Your saved redirects are unchanged.'})});
  }catch{if(seq===refreshSeq.current)setResult({zone:'form',err:true,text:NETWORK_ERROR('Refresh')})}
  router.refresh();
 }
 async function save(){
  if(busyRef.current)return;busyRef.current=true;
  const sent={fromPath,toPath,statusCode,editing};
  setBusy(true);setResult(null);
  try{
   const r=await fetch(sent.editing?`/api/dashboard/${slug}/redirects/${sent.editing}`:`/api/dashboard/${slug}/redirects`,
    {method:sent.editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({fromPath:sent.fromPath,toPath:sent.toPath,statusCode:sent.statusCode})});
   const d=await r.json().catch(()=>({}));
   // Echo identity (next73): ok:'false', or an echo naming another
   // redirect, read "Redirect added" and cleared the typing. The API
   // echoes the saved row (paths normalised: leading /, lowercase).
   const normPath=(v:any)=>{if(typeof v!=='string')return '';
    const t=v.trim().toLowerCase().replace(/\/$/,'');
    return /^https?:\/\//.test(t)?t:(t.startsWith('/')?t:'/'+t).replace(/\/{2,}/g,'/')};
   const echoOk=r.ok&&d.ok===true&&typeof d.data?.id==='string'&&!!d.data.id
    &&(!sent.editing||d.data.id===sent.editing)
    &&normPath(d.data.fromPath)===normPath(sent.fromPath)
    &&normPath(d.data.toPath)===normPath(sent.toPath)
    &&Number(d.data.statusCode)===sent.statusCode;
   if(echoOk){
    // Typing the next redirect during the save was cleared on success.
    if(JSON.stringify(formRef.current)!==JSON.stringify(sent))
     setResult({zone:'form',text:(sent.editing?'Redirect updated.':'Redirect added.')+' Your newer typing is not saved yet.'});
    else{setResult({zone:'form',text:sent.editing?'Redirect updated.':'Redirect added — the old address now forwards.'});
     setFromPath('');setToPath('');setEditing(null);setStatusCode(301);}
    refresh()}
   else setResult({zone:'form',err:true,text:r.ok
     ?'Save could not be confirmed — check the list below before adding it again, so you do not get two copies. Your typing is still here.'
     :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Redirect save',dataSafe:'Your saved redirects are unchanged.'})});
  }catch{setResult({zone:'form',err:true,text:NETWORK_ERROR('Redirect save')})}
  finally{busyRef.current=false;setBusy(false)}
 }
 async function del(row:Redirect){
  if(busyId||confirmRef.current)return;confirmRef.current=true;
  try{await delInner(row);}finally{confirmRef.current=false}
 }
 async function delInner(row:Redirect){
  const formAtStart=JSON.stringify(formRef.current);
  // Deleting the redirect open in the form used to leave the form editing
  // a deleted id — Save then PATCHed a ghost. Note it, close on success.
  const openHere=editing===row.id;
  if(!await confirm({title:`Delete redirect ${row.fromPath} → ${row.toPath}?`,danger:true,description:'The old address will show a 404 again.'+(openHere&&formDirty?' Your unsaved edits to it in the form above will be discarded.':openHere?' It is open in the form above, which will close.':''),confirmLabel:'Delete redirect',cancelLabel:'Keep it'}))return;
  setBusyId(row.id);setResult(null);
  try{const r=await fetch(`/api/dashboard/${slug}/redirects/${row.id}`,{method:'DELETE'});
   const d=await r.json().catch(()=>({}));
   // ok:'false' claimed "Deleted redirect" while it stayed live.
   if(r.ok&&d.ok===true){if(openHere&&JSON.stringify(formRef.current)===formAtStart){setEditing(null);setFromPath('');setToPath('');setStatusCode(301)}
    setResult({zone:'list',text:`Deleted redirect ${row.fromPath}.`});refresh()}
   else setResult({zone:row.id,err:true,text:r.ok?'Delete could not be confirmed — check the list before trying again.'
    :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Delete redirect',dataSafe:'The redirect is still saved.'})});
  }catch{setResult({zone:row.id,err:true,text:NETWORK_ERROR('Delete redirect')})}
  finally{setBusyId('')}
 }
 async function importCsv(file:File){
  if(busyRef.current||confirmRef.current)return;confirmRef.current=true;
  try{
  if(!await confirm({title:`Import redirects from "${file.name}"?`,
   description:'Rows are saved straight away. A row whose old address already exists updates that redirect to the new address in the file.',
   confirmLabel:'Import redirects',cancelLabel:'Cancel'}))return;
  }finally{confirmRef.current=false}
  if(busyRef.current)return;busyRef.current=true;
  setBusy(true);setResult(null);setImportErrors([]);
  try{
   const csv=await file.text();
   const r=await fetch(`/api/dashboard/${slug}/redirects`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({csv})});
   const d=await r.json().catch(()=>({}));
   // ok:'false' + saved:5 claimed "Imported 5"; a fractional/huge
   // saved count printed as fact too (API caps at 5000 redirects).
   if(r.ok&&d.ok===true&&Number.isInteger(d.saved)&&d.saved>=0&&d.saved<=5000){const n=d.saved;
    setResult({zone:'form',text:n?`Imported ${n} redirect${n===1?'':'s'} - they are live now.`:'Nothing was imported - check the skipped rows below.'});
    setImportErrors(Array.isArray(d.errors)?[...new Set<string>(d.errors.filter((e:any):e is string=>typeof e==='string'))]:[]);refresh()}
   else setResult({zone:'form',err:true,text:r.ok?'Import could not be confirmed — check the list below before importing again, so rows are not doubled.'
    :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Import',dataSafe:'Your saved redirects are unchanged.'})});
  }catch{setResult({zone:'form',err:true,text:NETWORK_ERROR('Import')})}
  finally{busyRef.current=false;setBusy(false)}
 }
 const zoneResult=(zone:string)=>result?.zone===zone
  ?<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:10}}>{result.text}</div>:null;
 return <div>
  {canEdit&&<div className="card" style={{marginBottom:20}}>
   <h3 style={{marginTop:0}}>{editing?'Edit redirect':'Add redirect'}</h3>
   <div className="form-grid">
    <div><label htmlFor="rd-from">Old address</label><input id="rd-from" className="input" value={fromPath} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
     placeholder="/old-page" onChange={e=>{setResult(null);setFromPath(e.target.value)}}/></div>
    <div><label htmlFor="rd-to">New address</label><input id="rd-to" className="input" value={toPath} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
     placeholder="/pages/about or https://…" onChange={e=>{setResult(null);setToPath(e.target.value)}}/></div>
    <div><label htmlFor="rd-type">Type</label><select id="rd-type" className="input" value={statusCode}
     onChange={e=>{setResult(null);setStatusCode(Number(e.target.value))}}>
     <option value={301}>301 — permanent</option><option value={302}>302 — temporary</option>
    </select></div>
   </div>
   {formProblem&&<p role="alert" style={{fontWeight:700,fontSize:13}}>⚠ {formProblem}</p>}
   <div className="row" style={{marginTop:14,gap:8,flexWrap:'wrap'}}>
    <button className="btn" style={{minHeight:44}} disabled={busy||!fromPath.trim()||!toPath.trim()||!!formProblem} onClick={save}>
     {busy?'Saving…':editing?'Save redirect':'Add redirect'}</button>
    {editing&&<button className="btn secondary" style={{minHeight:44}} onClick={()=>guardForm(()=>{setEditing(null);setFromPath('');setToPath('');setStatusCode(301)})}>Cancel</button>}
    <span style={{flex:1}}/>
    <input ref={fileRef} type="file" aria-label="Import redirects CSV file" accept=".csv,text/csv" style={{display:'none'}}
     onChange={e=>{const f=e.target.files?.[0];if(f)importCsv(f);e.target.value=''}}/>
    <button type="button" className="btn secondary" style={{minHeight:44}} disabled={busy} onClick={()=>fileRef.current?.click()}>Import CSV</button>
    <a className="btn secondary" style={{minHeight:44}} href={`/api/dashboard/${slug}/redirects?export=1`}>Export CSV</a>
   </div>
   {zoneResult('form')}
   {importErrors.length>0&&<div className="error" role="alert" style={{marginTop:10}}><b>{importErrors.length} row{importErrors.length===1?'':'s'} skipped:</b>
    <ul style={{margin:'6px 0 0',paddingLeft:18}}>{importErrors.slice(0,10).map((e,i)=><li key={i}>{e}</li>)}</ul>
    {importErrors.length>10&&<p style={{margin:'6px 0 0'}}>Showing first 10 of {importErrors.length} skipped rows - fix the file and import again.</p>}</div>}
   <p className="muted" style={{fontSize:13}}>Links are inside your store (no /s/… part needed). Renaming a page or post link keeps the old link working automatically. CSV columns: Redirect from, Redirect to, Status.</p>
  </div>}
  {zoneResult('list')}
  <div className="card" style={{padding:8,overflowX:'visible',marginBottom:24}}>
   {rows.length===0?<p className="muted" style={{padding:16}}>No redirects yet. Add one when you move a page, or import your old Shopify/WordPress URLs.</p>:
   <table><thead><tr><th>Old address</th><th>New address</th><th>Type</th><th>Hits</th><th>Actions</th></tr></thead>
   <tbody>{shown.map(r=><tr key={r.id}>
    <td style={{wordBreak:'break-all',minWidth:0}}><code>{r.fromPath}</code></td>
    <td data-label="New address" style={{wordBreak:'break-all',minWidth:0}}><code>{r.toPath}</code></td>
    <td><span className="pill">{r.statusCode} · {r.statusCode===301?'Permanent':'Temporary'}</span></td>
    <td data-label="Hits">{r.hits}{r.lastHitAt&&<div className="muted" style={{fontSize:12}}>last {new Date(r.lastHitAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</div>}</td>
    <td>{canEdit&&<div className="row" style={{gap:6}}>
     <button className="btn secondary small" style={{minHeight:44}} disabled={!!busyId} onClick={()=>guardForm(()=>{setEditing(r.id);setFromPath(r.fromPath);setToPath(r.toPath);setStatusCode(r.statusCode);window.scrollTo({top:0,behavior:'smooth'})})}>Edit</button>
     <button className="btn danger small" style={{minHeight:44}} disabled={!!busyId} onClick={()=>del(r)}>{busyId===r.id?'Deleting…':'Delete'}</button>
    </div>}{zoneResult(r.id)}</td></tr>)}</tbody></table>}
   {rows.length>0&&<PanelPagination page={curPage} perPage={per} total={rows.length} label="Redirects"
     onSelect={(pg,pp)=>{setPage(pg);setPer(pp)}}/>}
   {total>rows.length&&<p className="muted" role="status" style={{padding:'0 16px'}}>Loaded first {rows.length} of {total} redirects — export CSV for the full list.</p>}
  </div>
  <h2>404s — missing addresses visitors tried</h2>
  <div className="card" style={{padding:8,overflowX:'visible'}}>
   {cleanNotFound.length===0?<p className="muted" style={{padding:16}}>No missing addresses recorded. When a visitor lands on a dead link in your store, it appears here.</p>:
   <table><thead><tr><th>Missing address</th><th>Hits</th><th>Last seen</th><th></th></tr></thead>
   <tbody>{cleanNotFound.map(n=><tr key={n.id}>
    <td style={{wordBreak:'break-all',minWidth:0}}><code>{n.path}</code>{n.referrer&&<div className="muted" style={{fontSize:12,wordBreak:'break-all'}}>from {n.referrer}</div>}</td>
    <td data-label="Hits">{n.hits}</td><td data-label="Last seen" className="muted">{n.lastHitAt?`${new Date(n.lastHitAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}, ${new Date(n.lastHitAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:'date unknown'}</td>
    <td>{canEdit&&<button className="btn secondary small" style={{minHeight:44}}
     onClick={()=>guardForm(()=>{setEditing(null);setFromPath(n.path);setToPath('');window.scrollTo({top:0,behavior:'smooth'})})}>
     Redirect…</button>}</td></tr>)}</tbody></table>}
   {Number.isInteger(notFoundTotal)&&notFoundTotal!>cleanNotFound.length&&notFoundTotal!<=1000000&&<p className="muted" role="status" style={{padding:'0 16px'}}>Showing latest {cleanNotFound.length} of {notFoundTotal} missing addresses.</p>}
  </div>
 </div>;
}
