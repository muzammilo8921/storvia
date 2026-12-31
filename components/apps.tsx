'use client';
import {useMemo,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {AppIcon} from './app-icon';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import styles from './apps-marketplace.module.css';
import Link from 'next/link';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {matchPanelSearch} from './panel-search';
// Where each installed app is managed/seen — install must not be a dead end.
const MANAGE:Record<string,(slug:string)=>{href:string;label:string}>={
 reviews:s=>({href:`/dashboard/${s}/content`,label:'Moderate reviews'}),
 wishlist:s=>({href:`/s/${s}/wishlist`,label:'View wishlist'}),
 loyalty:s=>({href:`/dashboard/${s}/customers`,label:'Points & rules'}),
 recently:s=>({href:`/s/${s}/shop`,label:'View storefront'}),
 backinstock:s=>({href:`/dashboard/${s}/inventory`,label:'Waiting customers'}),
 quickbuy:s=>({href:`/s/${s}/shop`,label:'View storefront'}),
};
const PANEL_APPS=['freeshipping','countdown','whatsapp','abandoned'];
export function AppsGrid({slug,catalog:rawCatalog,installed:rawInstalled,truth:rawTruth={}}:{slug:string;catalog:any[];installed:string[];
 /** Server-proven state for panel apps (on ≠ showing). Key = app key. */
 truth?:Record<string,string>}){
 // Corrupt catalog rows (null, object name, duplicate key) crashed the
 // marketplace; a non-list installed value broke every On state.
 const catalog=(()=>{const seen=new Set<string>();
  return (Array.isArray(rawCatalog)?rawCatalog:[])
   .filter((a:any)=>a&&typeof a==='object'&&typeof a.key==='string'&&typeof a.name==='string'
     &&!seen.has(a.key)&&seen.add(a.key))
   .map((a:any)=>({...a,desc:typeof a.desc==='string'?a.desc:'',
     category:typeof a.category==='string'&&a.category?a.category:'Other',featured:a.featured===true}));})();
 const truth:Record<string,string>={};
 if(rawTruth&&typeof rawTruth==='object')for(const[k,v]of Object.entries(rawTruth))
  if(typeof v==='string')truth[k]=v;
 const router=useRouter();const confirmDialog=useConfirm();
 const [apps,setApps]=useState<string[]>(Array.isArray(rawInstalled)
  ?[...new Set(rawInstalled.filter((k:any)=>typeof k==='string'))]:[]);const [busy,setBusy]=useState('');
 const lockRef=useRef(false);const searchRef=useRef<HTMLInputElement>(null);
 const [query,setQuery]=useState('');const [cat,setCat]=useState('All');const [err,setErr]=useState<{key:string;msg:string}|null>(null);
 const cats=useMemo(()=>['All','Installed',...Array.from(new Set(catalog.map(a=>a.category).filter(Boolean)))],[catalog]);
 // Ghost category: a refresh removed "Sales" but the filter stayed on it,
 // showing "No apps match" with no chip to tap back.
 const effCat=cats.includes(cat)?cat:'All';
 const shown=catalog.filter(a=>{
  if(effCat==='Installed'&&!apps.includes(a.key))return false;
  if(effCat!=='All'&&effCat!=='Installed'&&a.category!==effCat)return false;
  return matchPanelSearch(`${a.name} ${a.key} ${a.desc} ${a.category}`,query);
 });
 async function toggle(a:any){
  if(lockRef.current)return;lockRef.current=true;
  try{await toggleInner(a);}finally{lockRef.current=false}
 }
 async function toggleInner(a:any){
  const install=!apps.includes(a.key);
  if(!install&&!(await confirmDialog({title:`Uninstall ${a.name}?`,danger:true,
   description:'Remove is not delete: its storefront features switch off straight away, but your settings and data are kept — reinstalling brings it back as it was.',
   confirmLabel:'Uninstall',cancelLabel:'Keep it'})))return;
  setBusy(a.key);setErr(null);
  try{
   const r=await fetch(`/api/dashboard/${slug}/apps`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:a.key,install})});
   const d=await r.json().catch(()=>({}));
   // Empty-200 / ok:"false" flipped the card to On + "installed" with
   // no server proof (next63 probe). Need ok===true and an apps echo
   // that actually matches the requested install state.
   const echoApps:string[]|null=Array.isArray(d.apps)?[...new Set((d.apps as unknown[]).filter((k):k is string=>typeof k==='string'))]:null;
   // dec30-next80: an echo naming only this app (+ a ghost key) flipped
   // every other installed app Off in the grid. The echo must be the
   // previous set with exactly this key added/removed, catalog keys only.
   const wantApps=install?[...new Set([...apps,a.key])]:apps.filter(k=>k!==a.key);
   const echoExact=!!echoApps&&echoApps.length===wantApps.length
    &&wantApps.every(k=>echoApps.includes(k))
    &&echoApps.every(k=>catalog.some(c=>c.key===k));
   if(r.ok&&d.ok===true&&echoApps&&echoExact){setApps(echoApps);
    toast.success(install?(PANEL_APPS.includes(a.key)?`${a.name} installed — set up below.`:`${a.name} installed — open your store to check it (not tested yet).`):`${a.name} uninstalled.`);router.refresh();
    if(install&&PANEL_APPS.includes(a.key))setTimeout(()=>document.getElementById('app-'+a.key)?.scrollIntoView({behavior:'smooth',block:'start'}),350)}
   else{const m=r.ok?'That change could not be confirmed — the app is unchanged here. Try again.'
     :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:install?'Install':'Uninstall',
     permissionFrom:'the store owner/admin',dataSafe:'This app was not changed.'});setErr({key:a.key,msg:m})}
  }catch{const m=NETWORK_ERROR(install?'Install':'Uninstall')+' This app was not changed.';setErr({key:a.key,msg:m})}
  finally{setBusy('')}
 }
 return <div>
  <div className={styles.toolbar}>
   <input ref={searchRef} className={styles.search} type="search" value={query} onChange={e=>{setQuery(e.target.value);setErr(null)}}
    dir="auto" placeholder="Search apps…" aria-label="Search apps"/>
   <div className={styles.chips} aria-label="Filter apps by category">
    {cats.map(c=><button key={c} type="button" aria-pressed={effCat===c}
     className={`${styles.chip} ${effCat===c?styles.chipOn:''}`} onClick={()=>{setCat(c);setErr(null)}}>{c}</button>)}
   </div>
   {/* Count only while filtered: unfiltered it repeated the Installed
       chip + every card's On state. */}
   {(query.trim()||effCat!=='All')&&<span className={styles.count} aria-live="polite">{shown.length} of {catalog.length} shown</span>}
  </div>
  {shown.length===0
   ?<div className={styles.empty} role="status">No apps match “{query}”{effCat!=='All'?` in ${effCat}`:''} — nothing is broken, the filter is just narrow.
      <div style={{marginTop:10}}><button type="button" className="btn small secondary" style={{minHeight:44}}
        onClick={()=>{setQuery('');setCat('All');
          // This button unmounts; keep keyboard focus in the toolbar.
          requestAnimationFrame(()=>searchRef.current?.focus({preventScroll:true}));}}>Show all apps</button></div></div>
   :<div className={`grid grid3 ${styles.grid}`}>
  {shown.map((a,i)=>{const on=apps.includes(a.key);return <div className={`card ${styles.card} ${on?styles.installed:''}`}
   style={{animationDelay:`${Math.min(i,11)*55}ms`}} key={a.key}>
   <div className="row between"><AppIcon appKey={a.key} name={a.name}/>
   <span className={styles.badges}>{a.featured&&<span className={styles.featured}
    title="Featured by Storvia — shown first in the marketplace">Featured</span>}
   {/* Pill = category (or the one warning state); "On" itself is said
       once, in the next-step line below — not twice per card. */}
   <span className="pill">{on&&truth[a.key]&&/not showing|cannot send|nothing to count|but ended/.test(truth[a.key])?'On · not showing':a.category}</span></span></div>
   <h3 style={{margin:'14px 0 6px'}}>{a.name}</h3><p className="muted" title={a.desc} style={{margin:0,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{a.desc}</p>
   {on&&<p style={{fontSize:13,fontWeight:600,margin:'10px 0 0'}}>{truth[a.key]
     ?truth[a.key]
     :PANEL_APPS.includes(a.key)
     ?'On — next step: set it up below, then it shows on your store.'
     :MANAGE[a.key]?`On — next step: ${MANAGE[a.key](slug).label.toLowerCase()}.`
     :'On — open your store once to check it shows.'}</p>}
   {err&&err.key===a.key&&<div className="error" role="alert" style={{marginTop:10}}>{err.msg}</div>}
   <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:10}}>
   <button className={on?'btn danger small':'btn small'} disabled={!!busy} aria-busy={busy===a.key}
    aria-label={busy===a.key?`${on?'Uninstalling':'Installing'} ${a.name}…`:`${on?'Uninstall':'Install'} ${a.name}`}
    onClick={()=>toggle(a)}>
    {busy===a.key?(on?'Uninstalling…':'Installing…'):on?'Uninstall':'Install'}</button>
   {on&&MANAGE[a.key]&&<Link className="btn secondary small" href={MANAGE[a.key](slug).href}>{MANAGE[a.key](slug).label}</Link>}
   {on&&PANEL_APPS.includes(a.key)&&<a className="btn secondary small" href={`#app-${a.key}`}>Set up ↓</a>}
   </div>
  </div>})}
 </div>}
 </div>
}
export function AbandonedList({slug,carts:rawCarts,currency:rawCurrency}:{slug:string;carts:any[];currency:string}){
 // Corrupt carts (null row, "many" total, bad date) crashed the list or
 // read NaN / Invalid Date as money truth.
 const currency=typeof rawCurrency==='string'&&rawCurrency?rawCurrency:'Rs';
 const carts=(()=>{const seen=new Set<string>();
  return (Array.isArray(rawCarts)?rawCarts:[])
   .filter((c:any)=>c&&typeof c==='object'&&(typeof c.id==='string'||typeof c.id==='number')
     &&!seen.has(String(c.id))&&seen.add(String(c.id)))
   .map((c:any)=>({...c,id:String(c.id),
     email:typeof c.email==='string'?c.email:'',
     total:Number.isFinite(Number(c.total))?Number(c.total):0,
     createdAt:typeof c.createdAt==='string'&&!isNaN(new Date(c.createdAt).getTime())?c.createdAt:'',
     recovered:c.recovered===true,emailedAt:typeof c.emailedAt==='string'?c.emailedAt:''}));})();
 const router=useRouter();const confirmDialog=useConfirm();const [result,setResult]=useState<{zone:string;msg:string;err?:boolean;warn?:boolean}|null>(null);const [busy,setBusy]=useState('');
 const lockRef=useRef(false);
 const itemsOf=(c:any)=>{try{const a=typeof c.cart==='string'?JSON.parse(c.cart):c.items;
  return (Array.isArray(a)?a:[]).filter((i:any)=>i&&typeof i==='object'&&typeof i.title==='string')
   .map((i:any)=>({title:i.title,quantity:Number.isFinite(Number(i.quantity))&&Number(i.quantity)>0?Number(i.quantity):1}))}catch{return[]}};
 const waiting=carts.filter(c=>!c.recovered&&!c.emailedAt);
 const recoverable=carts.filter(c=>!c.recovered).reduce((a,c)=>a+(Number(c.total)||0),0);
 const recovered=carts.filter(c=>c.recovered).length;
 async function act(body:any,label:string){
  if(lockRef.current)return;lockRef.current=true;
  try{await actInner(body,label);}finally{lockRef.current=false}
 }
 async function actInner(body:any,label:string){
  if(body.action==='sendAll'&&!(await confirmDialog({title:`Email all ${waiting.length} waiting shoppers?`,
   description:'Each one gets a recovery email with a link back to their cart. This cannot be unsent.',
   confirmLabel:'Send to all',cancelLabel:'Not yet'})))return;
  // Resend (force) here had no confirm, unlike the same action in
  // abandoned-actions — one tap emailed the shopper again.
  if(body.action==='send'&&body.force&&!(await confirmDialog({title:'Send recovery email again?',
   description:'This shopper already got one. A second email goes out now and cannot be unsent.',
   confirmLabel:'Send again',cancelLabel:'Not yet'})))return;
  if(body.action==='dismiss'&&!(await confirmDialog({title:'Dismiss this cart?',danger:true,
   description:'It leaves the waiting list and no recovery email will be sent for it.',
   confirmLabel:'Dismiss',cancelLabel:'Keep it'})))return;
  setBusy(label);setResult(null);
  try{
   const r=await fetch(`/api/dashboard/${slug}/abandoned-cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const d=await r.json().catch(()=>({}));
   // Empty-200 / ok:"false" read "Recovery email sent." (next63).
   /* sendAll counts must add up: sent:999.5 claimed "sent: 999.5"
      to a 2-person list, and dev-prepared mail was silently counted
      as done (next76). Server caps a run at 100 attempted. */
   const whole=(v:any)=>typeof v==='number'&&Number.isInteger(v)&&v>=0;
   const countsOk=body.action!=='sendAll'||(whole(d.attempted)&&whole(d.sent)&&whole(d.dev)&&whole(d.failed)
     &&d.attempted<=100&&d.sent+d.dev+d.failed===d.attempted
     // dec30-next80: attempted 99 against a 2-waiting list read as sent.
     &&d.attempted<=waiting.length);
   const devOk=body.action!=='send'||typeof d.dev==='boolean';
   if(r.ok&&d.ok===true&&countsOk&&devOk){const m=d.dev===true?'Email prepared, but email sending is not set up yet — nothing was actually sent. Connect your store email in Settings → Integrations, then try again.'
     :body.action==='sendAll'?(d.attempted===0?'No waiting shoppers to email.'
       :[d.sent?`Recovery emails sent: ${d.sent}`:'',
         d.dev?`${d.dev} prepared but not sent — email sending is not set up yet. Connect your store email in Settings → Integrations, then try again.`:'',
         d.failed?`failed: ${d.failed}`:''].filter(Boolean).join(' · '))
     :body.action==='dismiss'?'Cart dismissed.':'Recovery email sent.';
    // Dismiss removes the row on refresh, taking a row-zone result with
    // it — the seller saw no confirmation. Dismiss reports at list top.
    setResult({zone:body.action==='dismiss'?'all':label,msg:m,warn:d.dev===true||(body.action==='sendAll'&&d.dev>0)});router.refresh()}
   else setResult({zone:label,err:true,msg:r.ok?'That could not be confirmed — check the list before sending again, so nobody gets it twice.'
     :humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Recovery email',dataSafe:'Nothing was sent or changed.'})});
  }catch{setResult({zone:label,err:true,msg:'Network error — nothing was sent or changed. Check your connection and try again.'})}
  finally{setBusy('')}
 }
 if(carts.length===0)return <p className="muted">No abandoned carts captured yet. When a shopper enters their email at checkout but does not order, their cart appears here and you can email them a link back to it. Recovery emails also send automatically once email is set up.</p>;
 return <div>{result&&result.zone==='all'&&<div className={result.err?'error':'success'} role={result.err?'alert':'status'}>{result.msg}</div>}
 <div className="row between" style={{flexWrap:'wrap',gap:10,marginBottom:12}}>
  <span className="muted">{waiting.length} waiting · {recovered} recovered · {currency} {recoverable.toLocaleString()} recoverable</span>
  {waiting.length>0&&<button className="btn small" style={{minHeight:44}} disabled={!!busy} onClick={()=>act({action:'sendAll'},'all')}>
   {busy==='all'?'Sending…':`Send recovery email to all ${waiting.length} waiting`}</button>}
 </div>
 <table style={{tableLayout:'fixed',width:'100%'}}><thead><tr><th>Email</th><th>Items</th><th>Total</th><th>Status</th><th>When</th><th></th></tr></thead>
 <tbody>{carts.map(c=><tr key={c.id}><td style={{overflowWrap:'anywhere'}}>{c.email}</td>
  <td className="muted" style={{overflowWrap:'anywhere'}}>{itemsOf(c).map((i:any)=>`${i.title} ×${i.quantity}`).join(', ')||'—'}</td>
  <td data-label="Total">{currency} {Number(c.total).toLocaleString()}</td>
  <td><span className="pill">{c.recovered?'Recovered ✓':c.emailedAt?'Email sent':'Waiting'}</span></td>
  <td data-label="When">{c.createdAt?new Date(c.createdAt).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'—'}</td>
  <td><div className="row" style={{gap:6}}>{!c.recovered&&<button className="btn secondary small" style={{minHeight:44}} disabled={!!busy}
    onClick={()=>act({action:'send',id:c.id,force:!!c.emailedAt},c.id)}>{busy===c.id?'…':c.emailedAt?'Resend':'Send recovery email'}</button>}
   <button className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={()=>act({action:'dismiss',id:c.id},'d'+c.id)}>Dismiss</button></div>
   {result&&(result.zone===c.id||result.zone==='d'+c.id)&&<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:8}}>{result.msg}</div>}</td></tr>)}</tbody></table></div>
}
