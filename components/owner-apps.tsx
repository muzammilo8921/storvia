'use client';
import CustomSelect from './custom-select';
import {humanError} from '@/lib/human-status';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {AppIcon} from './app-icon';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';import {SaveStatus} from './save-status';
import styles from './owner-apps.module.css';
import {matchPanelSearch} from './panel-search';
import {panelLabel} from './panel-label';
type App={key:string;name:string;desc:string;icon:string;category:string;enabled:boolean;featured:boolean;installs:number;adoption:number};
type Store={id:string;name:string;slug:string;plan:string;status:string;ownerEmail:string;apps:string[]};
async function post(body:any){const r=await fetch('/api/owner/apps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 // ok:"false"/empty-200 toasted "Featured." (next67); API returns ok:true.
 if(!r.ok||d?.ok!==true)throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'App update',dataSafe:'Nothing was changed.'}));return d}
export function OwnerAppsPanel({catalog:rawCatalog,stores:rawStores}:{catalog:App[];stores:Store[]}){
 // Corrupt catalog/store rows (null, object name, Infinity adoption,
 // apps as a string) crashed the panel or read NaN% as truth.
 const catalog:App[]=(()=>{const seen=new Set<string>();
  return (Array.isArray(rawCatalog)?rawCatalog:[])
   .filter((a:any)=>a&&typeof a==='object'&&typeof a.key==='string'&&typeof a.name==='string'
     &&!seen.has(a.key)&&seen.add(a.key))
   .map((a:any)=>({key:a.key,name:a.name,
     desc:typeof a.desc==='string'?a.desc:'',icon:typeof a.icon==='string'?a.icon:'',
     category:typeof a.category==='string'&&a.category?a.category:'Other',
     enabled:!!a.enabled,featured:!!a.featured,
     installs:Number.isFinite(Number(a.installs))&&Number(a.installs)>0?Math.floor(Number(a.installs)):0,
     adoption:Number.isFinite(Number(a.adoption))?Math.min(100,Math.max(0,Number(a.adoption))):0}));})();
 const stores:Store[]=(()=>{const seen=new Set<string>();
  return (Array.isArray(rawStores)?rawStores:[])
   .filter((s:any)=>s&&typeof s==='object'&&typeof s.id==='string'&&typeof s.name==='string'
     &&!seen.has(s.id)&&seen.add(s.id))
   .map((s:any)=>({id:s.id,name:s.name,slug:typeof s.slug==='string'?s.slug:'',
     plan:typeof s.plan==='string'?s.plan:'',status:typeof s.status==='string'?s.status:'',
     ownerEmail:typeof s.ownerEmail==='string'?s.ownerEmail:'',
     apps:Array.isArray(s.apps)?s.apps.filter((k:any)=>typeof k==='string'):[]}));})();
 const router=useRouter();const confirmDialog=useConfirm();const [busy,setBusy]=useState('');const [q,setQ]=useState('');
 // First-tap lock incl. confirms (busy state was stale same-tick).
 const acting=useRef(false);
 const [result,setResult]=useState<{zone:string;msg:string;err?:boolean}|null>(null);
 const [edit,setEdit]=useState<Record<string,{name:string;desc:string;category:string}>>({});
 const [cq,setCq]=useState('');const [cf,setCf]=useState<'all'|'enabled'|'disabled'|'featured'>('all');const [sort,setSort]=useState<'installs'|'name'|'adoption'>('installs');
 // One result, where tapped: the old top banner + toast said the same
 // words twice, far from the card/table row that was tapped.
 async function run(id:string,body:any,ok:string,zone=id,held=false){
  if(!held){if(acting.current)return false;acting.current=true;}
  setBusy(id);setResult(null);
  try{const d=await post(body);
   // Echo for another app/store, or impossible counts (removed from
   // 2.5 stores, 999 changed of 2), read as done (next75).
   const whole=(v:any,max:number)=>Number.isInteger(v)&&v>=0&&v<=max;
   const echoOk=body.action==='toggle'
     ?d.key===body.key&&d.enabled===body.enabled&&whole(d.removedFrom,stores.length)
     :body.action==='meta'?d.key===body.key
       /* Present meta echo contradicting the pick (featured:false
          for Feature, ghost name) still read "Featured./updated"
          (next84); API echoes key only, present fields must agree. */
       &&(body.featured===undefined||d.featured===undefined||d.featured===body.featured)
       &&['name','desc','category'].every(k=>body[k]===undefined||d[k]===undefined
         ||(typeof d[k]==='string'&&d[k]===String(body[k]).trim()))
     :body.action==='store'?d.storeId===body.storeId&&Array.isArray(d.apps)
       &&d.apps.every((k:any)=>typeof k==='string')&&d.apps.includes(body.key)===body.install
     :d.key===body.key&&d.install===body.install&&whole(d.total,100000)
       &&whole(d.changed,d.total);
   if(!echoOk)throw new Error('That change could not be confirmed — check the list before trying again. Nothing was claimed as done.');
   const done=d.removedFrom?`${ok} Removed from ${d.removedFrom} store(s).`:typeof d.changed==='number'?`${ok} ${d.changed} store(s) changed.`:ok;
   setResult({zone,msg:done});router.refresh();return true}
  catch(e:any){setResult({zone,msg:e?.message||'That did not work. Please try again.',err:true});return false}
  finally{setBusy('');if(!held)acting.current=false}}
 const confirmRun=async(opts:any,id:string,body:any,ok:string,zone=id)=>{
  if(acting.current)return;acting.current=true;
  try{if(await confirmDialog(opts))await run(id,body,ok,zone,true);}
  finally{acting.current=false}};
 // Ghost edits: an app removed by a refresh kept its typed edit, which
 // resurrected (with the unsaved guard) when the app came back.
 useEffect(()=>{setEdit(prev=>{const keys=new Set(catalog.map(a=>a.key));
   const next=Object.fromEntries(Object.entries(prev).filter(([k])=>keys.has(k)));
   return Object.keys(next).length===Object.keys(prev).length?prev:next;});},
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [catalog.map(a=>a.key).join(',')]);
 const editDirty=catalog.some(a=>{const e=edit[a.key];return e&&(e.name!==a.name||e.desc!==a.desc||e.category!==a.category)});
 const editRef=useRef(edit);editRef.current=edit;
 useUnsavedGuard(editDirty,'app catalog edits');
 const shownCatalog=catalog.filter(a=>(cf==='all'||(cf==='featured'?a.featured:cf==='enabled'?a.enabled:!a.enabled))
  &&matchPanelSearch(`${a.name} ${a.key} ${a.category} ${a.desc}`,cq))
  .sort((x,y)=>sort==='name'?x.name.localeCompare(y.name):sort==='adoption'?y.adoption-x.adoption:y.installs-x.installs);
 const shown=stores.filter(s=>matchPanelSearch(`${s.name} ${s.slug} ${s.ownerEmail} ${s.plan} ${s.status}`,q));
 return <div className={styles.panel} aria-busy={!!busy}>
  <h2 style={{marginTop:28}}>App catalog</h2>
  {result&&!catalog.some(a=>a.key===result.zone)&&!stores.some(s=>s.id===result.zone)&&
   <div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:12}}>{result.msg}</div>}
  <p className="muted">Disabling an app uninstalls it from every store and blocks re-install until you enable it again. Renames show in store dashboards instantly, and featured apps appear first in every store's app list.</p>
  <div className={styles.toolbar}>
   <input dir="auto" className={`input ${styles.search}`} placeholder="Search apps, category…" aria-label="Search app catalog" value={cq} onChange={e=>{setCq(e.target.value);setResult(null);}}/>
   <div className={styles.chips} role="group" aria-label="Filter apps">
    {(['all','enabled','disabled','featured'] as const).map(f=><button key={f} type="button" aria-pressed={cf===f}
     className={`${styles.chip} ${cf===f?styles.chipOn:''}`} onClick={()=>{setCf(f);setResult(null);}}>{f[0].toUpperCase()+f.slice(1)}</button>)}
   </div>
   <CustomSelect className={styles.sort} aria-label="Sort apps" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}>
    <option value="installs">Most installs</option><option value="adoption">Highest adoption</option><option value="name">Name A–Z</option>
   </CustomSelect>
   <span className={styles.count} aria-live="polite">{shownCatalog.length} of {catalog.length} apps</span>
  </div>
  {shownCatalog.length===0?<p className={styles.empty}>No apps match — clear the search or pick another filter.</p>:
  <div className="grid grid3" style={{marginTop:16}}>
   {shownCatalog.map((a,i)=>{const e=edit[a.key]||{name:a.name,desc:a.desc,category:a.category};return <div className={`card ${styles.card}`} key={a.key} style={{opacity:a.enabled?1:.65,['--i' as any]:Math.min(i,11)}}>
    <div className="row between"><AppIcon appKey={a.key} name={a.name}/>
     <span className="pill">{a.enabled?(a.featured?'★ Featured':'Enabled'):'Disabled'}</span></div>
    <h3 style={{margin:'12px 0 4px'}}>{a.name} <span className="muted" style={{fontSize:13}}>({a.key})</span></h3>
    <p className="muted" style={{minHeight:40}}>{a.desc}</p>
    <p><b>{a.installs}</b> installs · <b>{a.adoption}%</b> of stores · {a.category}</p>
    <div className={styles.bar} role="progressbar" aria-valuenow={a.adoption} aria-valuemin={0} aria-valuemax={100} aria-label={`${a.name} adoption`}>
     <div className={styles.barFill} style={{width:`${Math.min(100,Math.max(0,a.adoption))}%`}}/></div>
    {result&&result.zone===a.key&&<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:12}}>{result.msg}</div>}
    <div className="row" style={{marginTop:14,flexWrap:'wrap',gap:8}}>
     <button className={a.enabled?'btn danger small':'btn small'} disabled={!!busy}
      onClick={()=>a.enabled
       ?confirmRun({title:`Disable ${a.name} everywhere?`,danger:true,confirmLabel:'Disable everywhere',cancelLabel:'Keep enabled',
        description:`It will be uninstalled from ${a.installs} store(s) and blocked from re-install until you enable it again.`},
        a.key,{action:'toggle',key:a.key,enabled:false},`${a.name} disabled.`)
       :run(a.key,{action:'toggle',key:a.key,enabled:true},`${a.name} enabled.`)}>
      {busy===a.key?'Working…':a.enabled?'Disable everywhere':'Enable'}</button>
     <button className="btn secondary small" disabled={!!busy}
      onClick={()=>run(a.key+'f',{action:'meta',key:a.key,featured:!a.featured},a.featured?'Unfeatured.':'Featured.',a.key)}>
      {a.featured?'Unfeature':'Feature'}</button>
     <button className="btn secondary small" disabled={!!busy||!a.enabled}
      onClick={()=>confirmRun({title:`Install ${a.name} on all stores?`,confirmLabel:'Install on all',cancelLabel:'Cancel',
        description:`${a.name} will be installed on all ${stores.length} store(s) right away. Stores that already have it are unchanged.`},
        a.key+'b',{action:'bulk',key:a.key,install:true},`${a.name} installed.`,a.key)}>
      Install on all</button>
     <button className="btn secondary small" disabled={!!busy}
      onClick={()=>confirmRun({title:`Remove ${a.name} from all stores?`,danger:true,confirmLabel:'Remove from all',cancelLabel:'Keep installed',
        description:`${a.name} will be uninstalled from the ${a.installs} store(s) that have it. The app stays enabled, so stores can install it again.`},
        a.key+'u',{action:'bulk',key:a.key,install:false},`${a.name} removed.`,a.key)}>
      Remove from all</button>
    </div>
    <details style={{marginTop:12}}><summary className={styles.editSummary}>Edit name / description</summary>
     <div style={{display:'grid',gap:8,marginTop:10}}>
      <input id={`oa-name-${a.key}`} className="input" value={e.name} maxLength={60} aria-label="Name"
       aria-invalid={!e.name.trim()} aria-describedby={!e.name.trim()?`oa-name-${a.key}-err`:undefined}
       onChange={ev=>{setEdit({...edit,[a.key]:{...e,name:ev.target.value}});if(result?.zone===a.key)setResult(null);}}/>
      {!e.name.trim()&&<p id={`oa-name-${a.key}-err`} role="alert" style={{color:'#b91c1c',fontSize:13,margin:0}}>Give the app a name first — sellers see it in their app list.</p>}
      <input id={`oa-cat-${a.key}`} className="input" value={e.category} maxLength={40} aria-label="Category"
       aria-invalid={!e.category.trim()} aria-describedby={!e.category.trim()?`oa-cat-${a.key}-err`:undefined}
       onChange={ev=>{setEdit({...edit,[a.key]:{...e,category:ev.target.value}});if(result?.zone===a.key)setResult(null);}}/>
      {!e.category.trim()&&<p id={`oa-cat-${a.key}-err`} role="alert" style={{color:'#b91c1c',fontSize:13,margin:0}}>Give the app a category first — it groups the app list.</p>}
      <textarea className="input" rows={2} value={e.desc} maxLength={240} aria-label="Description" onChange={ev=>{setEdit({...edit,[a.key]:{...e,desc:ev.target.value}});if(result?.zone===a.key)setResult(null);}}/>
      <div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'center'}}>
      <button className="btn small" style={{minHeight:44}}
       disabled={!!busy||!e.name.trim()||!e.category.trim()||(e.name===a.name&&e.desc===a.desc&&e.category===a.category)}
       onClick={async()=>{const sent=JSON.stringify(e);
        if(await run(a.key+'m',{action:'meta',key:a.key,...e},`${a.name} updated.`,a.key)
         &&JSON.stringify(editRef.current[a.key]||e)!==sent)
         setResult({zone:a.key,msg:`${a.name} updated — your newer edits are not saved yet.`});}}>{busy===a.key+'m'?'Saving…':'Save changes'}</button>
      {(e.name!==a.name||e.desc!==a.desc||e.category!==a.category)&&<SaveStatus dirty/>}</div>
     </div></details>
   </div>})}
  </div>}
  <h2 style={{marginTop:32}}>Apps per store</h2>
  <div className="row" style={{gap:10,flexWrap:'wrap',alignItems:'center'}}>
   <input dir="auto" className="input" type="search" aria-label="Search stores by name, store link or owner email" placeholder="Search store, link or owner email…" value={q} onChange={e=>{setQ(e.target.value);setResult(null);}} style={{maxWidth:420,flex:'1 1 240px'}}/>
   <span className="muted" role="status">{shown.length} of {stores.length} stores</span></div>
  {/* Per-store results render in that store's row (below), not a banner
      above a long table far from the On/Off tapped. */}
  <div className={`card ${styles.tableWrap}`} style={{marginTop:14}}>
   {shown.length===0?<p className="muted">No stores match “{q}”. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={()=>setQ('')}>Show all stores</button></p>:
   <table><thead><tr><th>Store</th><th>Owner</th><th>Plan</th>{catalog.map(a=><th key={a.key} title={a.name}>{a.name}</th>)}</tr></thead>
   <tbody>{shown.map(s=><tr key={s.id}>
    <td><b>{s.name}</b><br/><span className="muted">/s/{s.slug} · {panelLabel(s.status)}</span>
     {result&&result.zone===s.id&&<span role={result.err?'alert':'status'}
      style={{display:'block',fontSize:13,fontWeight:650,marginTop:6,color:result.err?'#b91c1c':'#166534'}}>{result.msg}</span>}</td>
    <td data-label="Owner">{s.ownerEmail}</td><td data-label="Plan"><span className="pill">{panelLabel(s.plan)}</span></td>
    {catalog.map(a=>{const on=s.apps.includes(a.key);const id=s.id+a.key;return <td key={a.key} data-label={a.name}>
     <button className={on?'btn small':'btn secondary small'} style={{minHeight:44,minWidth:44}} disabled={!!busy||(!on&&!a.enabled)}
      aria-pressed={on} aria-label={`${a.name} on ${s.name}: ${on?'on':'off'}${!a.enabled?' (disabled platform-wide)':''}. Tap to ${on?'uninstall':'install'}.`}
      title={!a.enabled?'Disabled platform-wide':on?'Uninstall':'Install'}
      onClick={()=>run(id,{action:'store',storeId:s.id,key:a.key,install:!on},`${a.name} ${on?'removed from':'installed on'} ${s.name}.`,s.id)}>
      {busy===id?'…':on?'On':'Off'}</button></td>})}
   </tr>)}</tbody></table>}
  </div>
 </div>
}
