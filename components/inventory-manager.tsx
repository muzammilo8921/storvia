'use client';
import {useMemo,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
const B44={minHeight:44} as const;const cap=(s:string)=>s.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
// Bulk grid + locations + transfers + history for the Inventory page.
// Stock edits are pending until "Save changes": one bulk POST with
// expectedStock per row, so a sale during editing yields a 409, not overwrite.
const REASONS=['count','correction','received','damaged','quality_control','safety_stock','promotion','theft_loss','return_restock','other'];
export function InventoryManager({slug,rows,locations,transfers,canEdit,threshold}:
 {slug:string;rows:any[];locations:any[];transfers:any[];canEdit:boolean;threshold:number}){
 const router=useRouter();const confirmDialog=useConfirm();
 // Same-tick double-tap: `busy` is state, so Add location / Ship /
 // Create transfer each fired twice and confirms queued a second dialog.
 const runLock=useRef(false);const confirmLock=useRef(false);
 const ask=async(opts:any)=>{if(confirmLock.current)return false;
  confirmLock.current=true;
  try{return await confirmDialog(opts);}finally{confirmLock.current=false;}};
 const activeLocs=locations.filter((l:any)=>l.active);
 const[locId,setLocId]=useState(''); // '' = sellable total
 const[edits,setEdits]=useState<Record<string,{setTo:string;threshold:string}>>({});
 const editsRef=useRef(edits);editsRef.current=edits;
 const[reason,setReason]=useState('count');const[busy,setBusy]=useState(false);
 const[res,setRes]=useState<{zone:string;msg:string;err:string}|null>(null);
 const[history,setHistory]=useState<any>(null);
 const[locName,setLocName]=useState('');const[locCity,setLocCity]=useState('');
 const[tr,setTr]=useState({origin:'',dest:'',variantId:'',qty:'1'});
 const key=(r:any)=>r.productId+':'+(r.variantId||'');
 const stockAt=(r:any)=>locId?(r.levels?.find((l:any)=>l.locationId===locId)?.available??0):r.stock;
 const changed=useMemo(()=>rows.filter(r=>{const e=edits[key(r)];if(!e)return false;
  return (e.setTo!==''&&Number(e.setTo)!==stockAt(r))||(e.threshold!==''&&Number(e.threshold)!==r.threshold);}),
  [rows,edits,locId]); // eslint-disable-line react-hooks/exhaustive-deps
 // Sidebar/bottom-nav leave used to discard stock edits, a typed new
 // location and a half-built transfer silently (only location-switch asked).
 useUnsavedGuard(changed.length>0||!!locName||!!locCity||!!tr.origin||!!tr.dest||!!tr.variantId||tr.qty!=='1','stock edits');
 async function call(url:string,method:string,body?:any,action='Save'){
  let r:Response;
  try{r=await fetch(url,{method,headers:{'Content-Type':'application/json'},
   body:body?JSON.stringify(body):undefined});}
  catch{throw new Error(NETWORK_ERROR(action)+' Nothing was changed.');}
  const d=await r.json().catch(()=>({}));
  if(!r.ok||d.ok===false)throw new Error(d.conflicts?.length
   ?'Stock changed while you were editing — nothing was overwritten. '+d.conflicts.map((c:any)=>
    `${c.title}: you saw ${c.expectedStock}, now ${c.currentStock}`).join('; ')+'. Check the new numbers and save again.'
   :humanError({status:r.status,server:d.error,action,dataSafe:'Nothing was changed.'}));
  return d;}
 // Result renders in the zone that was tapped, not one banner at the
 // page top far from Locations/Transfers below the table.
 async function run(fn:()=>Promise<string>,zone='bulk'){
  if(runLock.current)return;runLock.current=true;setBusy(true);setRes(null);
  try{const m=await fn();setRes(m?{zone,msg:m,err:''}:null);router.refresh();}
  catch(e:any){setRes({zone,msg:'',err:e.message});}
  runLock.current=false;setBusy(false);}
 const zoneRes=(zone:string)=>res?.zone===zone&&<>
  {res.msg&&<p role="status" style={{color:'#16a34a',fontWeight:650}}>{res.msg}</p>}
  {res.err&&<p role="alert" style={{color:'#dc2626',fontWeight:650}}>{res.err}</p>}</>;
 const saveBulk=()=>run(async()=>{
  const sentEdits=edits;
  const items=changed.map(r=>{const e=edits[key(r)];
   return{productId:r.productId,variantId:r.variantId,locationId:locId||null,
    setTo:e.setTo===''?stockAt(r):Number(e.setTo),expectedStock:stockAt(r),
    ...(e.threshold!==''?{lowStockThreshold:Number(e.threshold)}:{})};});
  const d=await call(`/api/dashboard/${slug}/inventory/bulk`,'POST',{items,reason});
  if(typeof d.updated!=='number')throw new Error('Save could not be confirmed — check the numbers before saving again.');
  // Stock typed during the save was wiped with the sent edits.
  const kept=Object.keys(sentEdits).some(k=>
   JSON.stringify(editsRef.current[k])!==JSON.stringify(sentEdits[k]));
  setEdits(cur=>{const n={...cur};
   for(const k of Object.keys(sentEdits))
     if(JSON.stringify(cur[k])===JSON.stringify(sentEdits[k]))delete n[k];
   return n;});
  return`Updated ${d.updated} item${d.updated===1?'':'s'}.`+(kept?' Newer edits are not saved yet.':'');});
 const showHistory=async(r:any)=>{await run(async()=>{
  const q=r.variantId?`variantId=${r.variantId}`:`productId=${r.productId}`;
  const d=await call(`/api/dashboard/${slug}/inventory/history?${q}&limit=50`,'GET',undefined,'Loading history');
  setHistory({title:r.title+(r.variantTitle?` — ${r.variantTitle}`:''),data:d.data});
  return'';},'history');
  // History card renders below the table; its error used to sit at the
  // page top (bulk zone), far from the History button tapped.
  requestAnimationFrame(()=>document.getElementById('inv-history')
   ?.scrollIntoView({behavior:'smooth',block:'start'}));};
 const badge=(st:string)=>st==='out'?['Out','#dc2626']:st==='low'?['Low','#d97706']:['In stock','#16a34a'];
 const locNameOf=(id:string)=>locations.find((l:any)=>l.id===id)?.name||'—';
 const trRow=rows.find((r:any)=>r.variantId===tr.variantId);
 const trAtOrigin=trRow?(trRow.levels?.find((l:any)=>l.locationId===tr.origin)?.available??trRow.stock):0;
 const trProblem=tr.origin&&tr.dest&&tr.origin===tr.dest?'From and To are the same location — pick two different ones.':
  tr.variantId&&tr.origin&&Number(tr.qty)>trAtOrigin?`Only ${trAtOrigin} at ${locNameOf(tr.origin)} — a transfer of ${tr.qty} cannot ship.`:'';
 return <div>
  <style>{`@media(max-width:640px){.inv-table td[data-label]::before{content:attr(data-label);display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:#5b6472;margin-bottom:2px}}`}</style>
  {zoneRes('bulk')}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',overflowX:'visible',width:'100%',alignItems:'center',margin:'0 0 12px',paddingBottom:2}}>
   {activeLocs.length>1&&<label>Location <CustomSelect className="input" aria-label="Location" value={locId}
     onChange={async e=>{const v=e.target.value;if(changed.length&&!await ask({title:'Discard unsaved stock edits?',description:`${changed.length} edited item(s) are not saved yet. Switching location discards them.`,confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))return;setLocId(v);setEdits({});}} style={{width:220}}>
     <option value="">All locations (sellable total)</option>
     {activeLocs.map((l:any)=><option key={l.id} value={l.id}>{l.name}{l.isDefault?' (default)':''}</option>)}
    </CustomSelect></label>}
   {canEdit&&<><label>Reason <CustomSelect className="input" aria-label="Reason" value={reason}
     onChange={e=>setReason(e.target.value)} style={{width:170}}>
     {REASONS.map(r=><option key={r} value={r}>{cap(r)}</option>)}</CustomSelect></label>
    <button className="btn small" style={B44} disabled={busy||!changed.length} onClick={saveBulk}>
     Save changes{changed.length?` (${changed.length})`:''}</button>
    {!!changed.length&&<button className="btn small" style={B44} disabled={busy} onClick={async()=>{if(await ask({title:'Discard unsaved stock edits?',description:`${changed.length} edited item(s) will go back to their saved numbers.`,confirmLabel:'Discard edits',cancelLabel:'Keep editing',danger:true}))setEdits({});}}>Discard</button>}
    {!!changed.length&&<SaveStatus dirty busy={busy}/>}</>}
  </div>
  <div className="card" style={{overflowX:'visible'}}>
   {rows.length===0?<p className="muted">No inventory rows match. Add products first, or clear the search/filter above.</p>:
   <table className="inv-table"><thead><tr><th>Product</th><th>SKU / Barcode</th><th>Weight</th><th>Price</th>
    <th>{locId?'Stock here':'Stock'}</th><th>Status</th><th>Incoming</th>
    <th>Low ≤</th><th>Value</th><th>History</th></tr></thead>
   <tbody>{rows.map(r=>{const[label,color]=badge(r.status);const e=edits[key(r)]||{setTo:'',threshold:''};
    const set=(patch:any)=>{if(res?.zone==='bulk')setRes(null);
     setEdits(prev=>({...prev,[key(r)]:{...e,...patch}}))};
    return <tr key={key(r)}>
     <td><b>{r.title}</b>{r.variantTitle?` — ${r.variantTitle}`:''}{r.productStatus!=='active'?' (draft)':''}
      {activeLocs.length>1&&!locId&&r.levels?.length>0&&<span className="muted" style={{display:'block',fontSize:12}}>
       {r.levels.map((l:any)=>`${locNameOf(l.locationId)}: ${l.available}`).join(' · ')}</span>}</td>
     <td data-label="SKU / Barcode">{r.sku||'—'}{r.barcode?<span className="muted" style={{display:'block',fontSize:12}}>{r.barcode}</span>:null}</td><td data-label="Weight">{r.weightKg?`${r.weightKg} kg`:'—'}</td><td data-label="Price">{r.price.toLocaleString()}</td>
     <td data-label={locId?'Stock here':'Stock'}>{canEdit?<input inputMode="numeric" aria-label={`Stock for ${r.title}`}
       value={e.setTo} placeholder={String(stockAt(r))}
       onChange={ev=>set({setTo:ev.target.value.replace(/[^0-9]/g,'')})}
       style={{width:72,minHeight:44,padding:'6px 8px',borderRadius:8,border:'1px solid #d1d5db'}}/>:<b>{stockAt(r)}</b>}</td>
     <td data-label="Status"><span className="pill" style={{color}}>{label}</span>{e.setTo!==''&&Number(e.setTo)!==stockAt(r)&&<span className="muted" style={{display:'block',fontSize:12}}>after save: {Number(e.setTo)===0?'Out':Number(e.setTo)<=(e.threshold!==''?Number(e.threshold):r.threshold)?'Low':'In stock'}</span>}</td>
     <td data-label="Incoming">{r.incoming||'—'}</td>
     <td data-label="Low ≤">{canEdit?<input inputMode="numeric" aria-label={`Low-stock threshold for ${r.title}`}
       value={e.threshold} placeholder={String(r.threshold)}
       onChange={ev=>set({threshold:ev.target.value.replace(/[^0-9]/g,'')})}
       style={{width:64,minHeight:44,padding:'6px 8px',borderRadius:8,border:'1px solid #d1d5db'}}/>:r.threshold}</td>
     <td data-label="Value">{r.value.toLocaleString()}</td>
     <td><button className="btn small" style={B44} disabled={busy} onClick={()=>showHistory(r)}>History</button></td>
    </tr>;})}</tbody></table>}
  </div>
  <p className="muted">Low = at or below the item threshold (store default {threshold}, Settings).
   Edit stock / threshold, then Save changes.</p>
  {zoneRes('history')}
  {history&&<div className="card" id="inv-history" style={{marginTop:14,scrollMarginTop:16}}>
   <h3>Stock history — {history.title}</h3>
   {history.data.length>=50&&<p className="muted">Latest 50 movements.</p>}{history.data.length===0?<p className="muted">No movements yet.</p>:
   <table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><thead><tr><th>When</th><th>Change</th><th>Total</th><th>Reason</th><th>Location</th><th>By</th></tr></thead>
   <tbody>{history.data.map((m:any)=><tr key={m.id}>
    <td>{new Date(m.createdAt).toLocaleString()}</td>
    <td>{m.deltaAvailable>0?'+':''}{m.deltaAvailable}{m.deltaUnavailable?` (${m.deltaUnavailable>0?'+':''}${m.deltaUnavailable} unavailable)`:''}</td>
    <td>{m.beforeQty} → {m.afterQty}</td><td>{cap(m.reason)}{m.note?` · ${m.note}`:''}</td>
    <td>{locNameOf(m.locationId)}</td><td>{m.actor||'—'}</td></tr>)}</tbody></table>}
   <button className="btn small" style={B44} onClick={()=>setHistory(null)}>Close</button></div>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:14,marginTop:14}}>
   <div className="card"><h3>Locations</h3>{zoneRes('locations')}
    {locations.map((l:any)=><div key={l.id} style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',padding:'6px 0'}}>
     <b>{l.name}</b>{l.isDefault&&<span className="pill">Default</span>}
     {!l.active&&<span className="pill">Inactive</span>}
     <span className="muted">{l.city||''}{l.fulfillOnline?' · fulfils online':' · not online'}{l.pickupEnabled?' · pickup':''}</span>
     {canEdit&&l.active&&!l.isDefault&&<button className="btn small" style={B44} disabled={busy}
       onClick={()=>run(async()=>{await call(`/api/dashboard/${slug}/inventory/locations/${l.id}`,'PATCH',{isDefault:true});return'Default location updated.';},'locations')}>Make default</button>}
     {canEdit&&l.active&&<button className="btn small" style={B44} disabled={busy}
       onClick={()=>run(async()=>{await call(`/api/dashboard/${slug}/inventory/locations/${l.id}`,'PATCH',{fulfillOnline:!l.fulfillOnline});return'Location updated.';},'locations')}>
       {l.fulfillOnline?'Stop online fulfilment':'Fulfil online'}</button>}
     {canEdit&&l.active&&!l.isDefault&&<button className="btn small" style={B44} disabled={busy}
       onClick={async()=>{const selectedHere=locId===l.id;
        if(await ask({title:`Deactivate ${l.name}?`,description:'It stops being used for stock and fulfilment. Stock records stay.'+(selectedHere?(changed.length?` Your ${changed.length} unsaved stock edit(s) for this location will be discarded.`:' The stock table above is showing this location — it will switch back to all locations.'):''),confirmLabel:'Deactivate',cancelLabel:'Keep location',danger:true}))
         run(async()=>{await call(`/api/dashboard/${slug}/inventory/locations/${l.id}`,'DELETE');
          if(selectedHere){setLocId('');setEdits({});}return'Location deactivated.';},'locations');}}>Deactivate</button>}
    </div>)}
    {zoneRes('locAdd')}
    {canEdit&&<div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10,alignItems:'flex-start'}}>
     <span style={{display:'grid',gap:4}}><input className="input" id="inv-loc-name" aria-label="New location name" placeholder="New location name" value={locName} style={{width:180,minHeight:44}}
      aria-invalid={!!locCity&&!locName.trim()||undefined} aria-describedby={locCity&&!locName.trim()?'inv-loc-name-err':undefined}
      onChange={e=>{setLocName(e.target.value);if(res?.zone==='locAdd')setRes(null);}}/>
      {!!locCity&&!locName.trim()&&<span id="inv-loc-name-err" role="alert" style={{color:'#b91c1c',fontSize:13,fontWeight:650}}>Give the location a name first.</span>}</span>
     <input className="input" aria-label="New location city" placeholder="City" value={locCity} style={{width:120,minHeight:44}}
      onChange={e=>{setLocCity(e.target.value);if(res?.zone==='locAdd')setRes(null);}}/>
     <button className="btn small" style={B44} disabled={busy||!locName.trim()}
      onClick={()=>run(async()=>{const sentName=locName,sentCity=locCity;
       await call(`/api/dashboard/${slug}/inventory/locations`,'POST',
       {name:sentName.trim(),city:sentCity.trim()});
       // Next location typed during the save was cleared as if added.
       setLocName(cur=>cur===sentName?'':cur);setLocCity(cur=>cur===sentCity?'':cur);
       return'Location added.';},'locAdd')}>Add location</button>
    </div>}
   </div>
   <div className="card"><h3>Transfers</h3>{zoneRes('trForm')}
    {canEdit&&activeLocs.length>1&&<div style={{display:'flex',gap:6,flexWrap:'wrap',overflowX:'visible',width:'100%',marginBottom:10,paddingBottom:2}}>
     <CustomSelect className="input" style={{flex:'1 1 140px',minWidth:0}} value={tr.origin} aria-label="From location"
      onChange={e=>setTr({...tr,origin:e.target.value})}><option value="">From…</option>
      {activeLocs.map((l:any)=><option key={l.id} value={l.id}>{l.name}</option>)}</CustomSelect>
     <CustomSelect className="input" style={{flex:'1 1 140px',minWidth:0}} value={tr.dest} aria-label="To location"
      onChange={e=>setTr({...tr,dest:e.target.value})}><option value="">To…</option>
      {activeLocs.map((l:any)=><option key={l.id} value={l.id}>{l.name}</option>)}</CustomSelect>
     <CustomSelect className="input" style={{flex:'2 1 200px',minWidth:0}} value={tr.variantId} aria-label="Item"
      onChange={e=>setTr({...tr,variantId:e.target.value})}><option value="">Item…</option>
      {rows.filter(r=>r.variantId).map(r=><option key={key(r)} value={r.variantId}>
       {r.title}{r.variantTitle?` — ${r.variantTitle}`:''} ({r.stock})</option>)}</CustomSelect>
     <input className="input" style={{width:70}} inputMode="numeric" aria-label="Quantity" value={tr.qty}
      onChange={e=>setTr({...tr,qty:e.target.value.replace(/[^0-9]/g,'')})}/>
     <button className="btn small" style={B44} disabled={busy||!tr.origin||!tr.dest||!tr.variantId||!Number(tr.qty)||!!trProblem}
      onClick={()=>run(async()=>{const sentTr=tr;
       await call(`/api/dashboard/${slug}/inventory/transfers`,'POST',
       {originLocationId:sentTr.origin,destinationLocationId:sentTr.dest,
        items:[{variantId:sentTr.variantId,qty:Number(sentTr.qty)}]});
       setTr(cur=>JSON.stringify(cur)===JSON.stringify(sentTr)
        ?{origin:'',dest:'',variantId:'',qty:'1'}:cur);
       return'Transfer created (draft).';},'trForm')}>Create</button>
    </div>}
    {trProblem&&<p role="alert" style={{color:'#b91c1c',fontWeight:650}}>{trProblem}</p>}{zoneRes('trList')}{canEdit&&activeLocs.length<2&&<p className="muted">Add a second location to transfer stock.</p>}
    {transfers.length===0?<p className="muted">No transfers yet.</p>:
     transfers.map((t:any)=><div key={t.id} style={{padding:'6px 0',borderTop:'1px solid rgba(0,0,0,.06)'}}>
      <b>{t.number}</b> <span className="pill">{cap(t.status)}</span>{' '}
      <span className="muted">{locNameOf(t.originLocationId)} → {locNameOf(t.destinationLocationId)} ·{' '}
       {t.items.map((i:any)=>`${i.title} × ${i.qty}${i.receivedQty?` (received ${i.receivedQty})`:''}`).join(', ')}</span>{' '}
      {canEdit&&t.status==='draft'&&<button className="btn small" style={B44} disabled={busy}
        onClick={async()=>{if(await ask({title:`Ship transfer ${t.number}?`,description:`${locNameOf(t.originLocationId)} stock leaves now and cannot be sold until it is received at ${locNameOf(t.destinationLocationId)}.`,confirmLabel:'Ship it',cancelLabel:'Not yet'}))run(async()=>{await call(`/api/dashboard/${slug}/inventory/transfers/${t.id}`,'POST',{action:'ship'});return'Transfer shipped.';},'trList');}}>Ship</button>}
      {canEdit&&['in_transit','partially_received'].includes(t.status)&&<button className="btn small" style={B44} disabled={busy}
        onClick={async()=>{if(await ask({title:`Receive all of ${t.number}?`,description:`Every item is added to ${locNameOf(t.destinationLocationId)} stock and becomes sellable. Only do this when the boxes are actually there.`,confirmLabel:'Receive all',cancelLabel:'Not yet'}))run(async()=>{await call(`/api/dashboard/${slug}/inventory/transfers/${t.id}`,'POST',{action:'receive'});return'Transfer received.';},'trList');}}>Receive all</button>}
      {canEdit&&['draft','in_transit','partially_received'].includes(t.status)&&<button className="btn small" style={B44} disabled={busy}
        onClick={async()=>{if(await ask({title:`Cancel transfer ${t.number}?`,description:'Stock stays where it is now.',confirmLabel:'Cancel transfer',cancelLabel:'Keep transfer',danger:true}))run(async()=>{await call(`/api/dashboard/${slug}/inventory/transfers/${t.id}`,'POST',{action:'cancel'});return'Transfer cancelled.';},'trList');}}>Cancel</button>}
     </div>)}
   </div>
  </div>
 </div>;
}
