'use client';
import {useEffect,useRef,useState} from 'react';
import {normalizeZones,normalizePickupLocations,validateZones} from '@/lib/shipping-zones';
import type {ShippingZone,ShippingRate,PickupLocation} from '@/lib/shipping-zones';
import CustomSelect from './custom-select';
import {CountrySelect} from './country-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';

const uid=(p:string)=>p+'-'+Math.random().toString(36).slice(2,9);
const newRate=():ShippingRate=>({id:uid('rate'),name:'Standard',kind:'ship',price:250,perKg:0,perItem:0,freeOver:0,minOrder:0,maxOrder:0,minWeightKg:0,maxWeightKg:0,estimate:'2-4 business days',info:'',active:true});
const newPickup=():PickupLocation=>({id:uid('pickup'),name:'Store pickup',address:'',instructions:'',processingTime:'Ready in 2-4 hours',fee:0,freeOver:0,active:true});
const newZone=():ShippingZone=>({id:uid('zone'),name:'New zone',cities:[],provinces:[],postals:[],countries:['PK'],rates:[newRate()],active:true});
const inp={padding:'8px 10px',border:'1px solid #d1d5db',borderRadius:8,width:'100%',minHeight:48,fontSize:16,boxSizing:'border-box'} as const;
const chk={fontSize:13,display:'inline-flex',alignItems:'center',gap:8,minHeight:44,cursor:'pointer'} as const;
const lbl={display:'grid',gap:4,fontSize:13} as const;
const parseList=(s:string)=>s.split(',').map(x=>x.trim()).filter(Boolean);
/** Comma-list input that keeps the raw text while typing. Binding value
 * directly to list.join(', ') ate the comma keystroke (empty item filtered
 * out), making a second city/country impossible to type. Raw text is kept
 * locally, the parsed list is emitted on every keystroke, and the text is
 * tidied on blur. External changes (template load, server normalization)
 * still sync in when they differ from what the current text parses to. */
function ListInput({value,onChange,placeholder}:{value:string[];onChange:(v:string[])=>void;placeholder?:string}){
 const [text,setText]=useState(value.join(', '));
 useEffect(()=>{ if(value.join(', ')!==parseList(text).join(', ')) setText(value.join(', ')); },[value]); // eslint-disable-line react-hooks/exhaustive-deps
 return <input style={inp} value={text} placeholder={placeholder}
  onChange={e=>{setText(e.target.value);onChange(parseList(e.target.value));}}
  onBlur={()=>setText(parseList(text).join(', '))}/>;
}

export function ShippingZonesEditor({slug,initial,starter,flatFee,freeShippingOver,currency,
 pickupLocations:pickup0=[],shippingUncovered:uncovered0='flat',shippingHidePaidWhenFree:hidePaid0=true}:
 {slug:string;initial:ShippingZone[];starter:ShippingZone[]|null;flatFee:number;freeShippingOver:number;currency:string;
  pickupLocations?:PickupLocation[];shippingUncovered?:string;shippingHidePaidWhenFree?:boolean}){
 const [zones,setZones]=useState<ShippingZone[]>(initial);
 const [pickup,setPickup]=useState<PickupLocation[]>(pickup0);
 const [uncovered,setUncovered]=useState(uncovered0==='block'?'block':'flat');
 const [hidePaid,setHidePaid]=useState(hidePaid0!==false);
 const snapshot=()=>JSON.stringify({zones,pickup,uncovered,hidePaid});
 const [baseline,setBaseline]=useState(()=>JSON.stringify({zones:initial,pickup:pickup0,uncovered:uncovered0==='block'?'block':'flat',hidePaid:hidePaid0!==false}));
 const [msg,setMsg]=useState('');
 const dirty=snapshot()!==baseline;
 const curRef=useRef('');curRef.current=snapshot();
 const lockRef=useRef(false);const quoteSeq=useRef(0);
 useUnsavedGuard(dirty,'shipping settings');
 // A saved banner must not sit over new unsaved edits claiming checkout
 // already charges them.
 useEffect(()=>{if(dirty)setMsg('')},[dirty]);
 // Mirror the server exactly (it normalizes, then validates) so duplicate
 // zone names, active zones with no active rate, and min>max order windows
 // are flagged inline as you type instead of only after a failed Save.
 // lib/shipping-zones is pure (no server imports), safe in this client file.
 // Raw checks the normalizer would hide: a -50 price silently saved as
 // FREE (0), and two active rates with one name = duplicate checkout rows.
 const rawError=(()=>{for(const z of zones){const seen=new Set<string>();
   for(const r of z.rates){
     if([r.price,r.perKg,r.perItem,r.freeOver,r.minOrder,r.maxOrder,r.minWeightKg,r.maxWeightKg].some(v=>Number(v)<0))
       return `Rate "${r.name||'Untitled'}" in "${z.name}": amounts cannot be below 0 — a negative price would save as free.`;
     if(r.active){const k=(r.name||'').trim().toLowerCase();
       if(k&&seen.has(k))return `Zone "${z.name}" has two active rates called "${r.name}" — customers would see duplicate choices. Rename one.`;
       seen.add(k);}}}
  for(const pl of pickup)if(Number(pl.fee)<0)return `Pickup "${pl.name||'Untitled'}": fee cannot be below 0 — a negative fee would save as free.`;
  return null})();
 const validationError=rawError||validateZones(normalizeZones(zones),normalizePickupLocations(pickup));
 const confirm=useConfirm();
 const [busy,setBusy]=useState(false);
 const [test,setTest]=useState({city:'',province:'',postalCode:'',country:'Pakistan',subtotal:2000,weightKg:0,itemCount:1});const [quote,setQuote]=useState<any>(null);
 const [quoting,setQuoting]=useState(false);
 const patch=(zi:number,p:Partial<ShippingZone>)=>setZones(z=>z.map((x,i)=>i===zi?{...x,...p}:x));
 const patchRate=(zi:number,ri:number,p:Partial<ShippingRate>)=>setZones(z=>z.map((x,i)=>i===zi?{...x,rates:x.rates.map((r,j)=>j===ri?{...r,...p}:r)}:x));
 async function save(){
  if(lockRef.current)return;
  if(validationError){setMsg(validationError);return;}
  lockRef.current=true;const sentSnap=curRef.current;setBusy(true);setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/shipping-zones`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({zones,pickupLocations:pickup,shippingUncovered:uncovered,shippingHidePaidWhenFree:hidePaid})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.ok!==false){const saved=d.zones||zones;const sp=d.pickupLocations||pickup;
    setBaseline(JSON.stringify({zones:saved,pickup:sp,uncovered,hidePaid}));
    // Edits typed during the save stay on screen and stay dirty —
    // the sent snapshot must not overwrite or falsely "save" them.
    if(curRef.current===sentSnap){setZones(saved);setPickup(sp);setMsg('Checkout now charges these zone rates.')}
    else setMsg('Saved — your newer edits are not saved yet. Tap Save again.');}
   else setMsg(humanError({status:r.status,server:d.error,action:'Shipping save',dataSafe:'Your saved zones are unchanged — checkout still uses them.'}));
  }catch{setMsg(NETWORK_ERROR('Shipping save')+' Your saved zones are unchanged.')}
  finally{lockRef.current=false;setBusy(false)}
 }
 async function runQuote(){
  if(quoting)return;
  const seq=++quoteSeq.current;setQuoting(true);
  try{
   const r=await fetch(`/api/s/${slug}/shipping-quote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(test)});
   const d=await r.json().catch(()=>null);
   // Echo the weight the fee was quoted at, so a per-kg result stays readable
   // even after the seller edits the weight field for the next test.
   if(quoteSeq.current!==seq)return; // fields changed mid-quote: stale result
   setQuote(d?{...d,quotedWeightKg:test.weightKg}:{error:'Could not get a quote. Check your connection and try again.'});
  }catch{ if(quoteSeq.current===seq)setQuote({error:'Could not get a quote. Check your connection and try again.'}); }
  finally{ setQuoting(false); }
 }
 return <div style={{display:'grid',gap:16}}>
  <p className="muted">Zones match postal code, then city, province, country (<b>*</b> = everywhere else).
   Customers choose between rates (Standard / Express / Local delivery) or pickup at checkout.
   No matching zone → {uncovered==='block'?'checkout blocked for that address':`flat fee ${currency} ${flatFee}${freeShippingOver>0?` (free over ${currency} ${freeShippingOver})`:''}`}.</p>
  {zones.length===0&&<div className="card"><p>No zones yet — every order pays the flat fee.</p>
   {starter&&<button className="btn" style={{minHeight:44}} onClick={()=>setZones(starter)}>Start from Pakistan template (same-city / nationwide / international)</button>}
   <p className="muted" style={{fontSize:13}}>Tip: put your own city in the “Same city” zone, then tick it Active so local orders get the cheaper rate.</p></div>}
  {zones.map((z,zi)=><section key={z.id} className="card" style={{display:'grid',gap:12}}>
   <div style={{display:'flex',gap:10,alignItems:'end',flexWrap:'wrap'}}>
    <label style={{...lbl,flex:'1 1 200px'}}>Zone name<input style={inp} value={z.name} onChange={e=>patch(zi,{name:e.target.value})}/></label>
    <label style={{...lbl,flex:'1 1 200px'}}>Cities (comma separated, blank = all)<ListInput value={z.cities}
      onChange={cities=>patch(zi,{cities})} placeholder="Lahore, Karachi"/></label>
    <label style={{...lbl,flex:'1 1 160px'}}>Countries — name or ISO code (blank = all, * = rest of world)<ListInput value={z.countries}
      onChange={countries=>patch(zi,{countries})} placeholder="PK, AE"/></label>
    <label style={{...lbl,flex:'1 1 160px'}}>Provinces (blank = all)<ListInput value={z.provinces||[]}
      onChange={provinces=>patch(zi,{provinces})} placeholder="Punjab, Sindh"/></label>
    <label style={{...lbl,flex:'1 1 160px'}}>Postal codes (blank = all, 54* = prefix)<ListInput value={z.postals||[]}
      onChange={postals=>patch(zi,{postals})} placeholder="54000, 54*"/></label>
    <label style={chk}><input type="checkbox" style={{width:20,height:20}} checked={z.active} onChange={e=>patch(zi,{active:e.target.checked})}/> Active</label>
    <button type="button" className="btn danger small" style={{minHeight:44}} onClick={async()=>{if(lockRef.current)return;lockRef.current=true;try{if(await confirm({title:`Delete zone "${z.name||'Untitled'}"?`,danger:true,confirmLabel:'Delete zone',cancelLabel:'Keep it',description:'Its rates go with it when you save. Until you save, checkout still uses the saved zones.'}))setZones(zs=>zs.filter(x=>x.id!==z.id))}finally{lockRef.current=false}}}>Delete zone</button>
   </div>
   {z.rates.map((r,ri)=><div key={r.id} style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end',borderTop:'1px solid #e5e7eb',paddingTop:10}}>
    <label style={{...lbl,flex:'1 1 130px'}}>Rate name<input style={inp} value={r.name} onChange={e=>patchRate(zi,ri,{name:e.target.value})}/></label>
    <label style={{...lbl,flex:'0 1 140px'}}>Type<CustomSelect style={inp} aria-label="Rate type" value={r.kind||'ship'} onChange={(e:any)=>patchRate(zi,ri,{kind:e.target.value})}>
      <option value="ship">Shipping</option><option value="local">Local delivery</option></CustomSelect></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Price ({currency})<input style={inp} type="number" min={0} value={r.price} onChange={e=>patchRate(zi,ri,{price:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Per kg<input style={inp} type="number" min={0} value={r.perKg} onChange={e=>patchRate(zi,ri,{perKg:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Per item<input style={inp} type="number" min={0} value={r.perItem||0} onChange={e=>patchRate(zi,ri,{perItem:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Min kg<input style={inp} type="number" min={0} step="0.1" value={r.minWeightKg||0} onChange={e=>patchRate(zi,ri,{minWeightKg:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Max kg (0=∞)<input style={inp} type="number" min={0} step="0.1" value={r.maxWeightKg||0} onChange={e=>patchRate(zi,ri,{maxWeightKg:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 120px'}}>Free over (0=off)<input style={inp} type="number" min={0} value={r.freeOver} onChange={e=>patchRate(zi,ri,{freeOver:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Min order<input style={inp} type="number" min={0} value={r.minOrder} onChange={e=>patchRate(zi,ri,{minOrder:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Max order (0=∞)<input style={inp} type="number" min={0} value={r.maxOrder} onChange={e=>patchRate(zi,ri,{maxOrder:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'1 1 150px'}}>Delivery estimate<input style={inp} value={r.estimate} onChange={e=>patchRate(zi,ri,{estimate:e.target.value})} placeholder="2-4 business days"/></label>
    <label style={{...lbl,flex:'1 1 180px'}}>Info shown at checkout<input style={inp} value={r.info||''} onChange={e=>patchRate(zi,ri,{info:e.target.value})} placeholder="Order by 4pm for same-day"/></label>
    <label style={chk}><input type="checkbox" style={{width:20,height:20}} checked={r.active} onChange={e=>patchRate(zi,ri,{active:e.target.checked})}/> Active</label>
    {r.active&&r.price===0&&!r.perKg&&!r.perItem&&<span role="status" style={{fontSize:13,fontWeight:700,alignSelf:'center'}}>FREE shipping at checkout</span>}
    <button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label={`Delete rate ${r.name||ri+1} from zone ${z.name||zi+1}`} title="Delete rate" onClick={async()=>{if(lockRef.current)return;lockRef.current=true;try{if(await confirm({title:`Delete rate "${r.name||'Untitled'}"?`,danger:true,confirmLabel:'Delete rate',cancelLabel:'Keep it',description:'Customers stop seeing this rate when you save.'}))setZones(zs=>zs.map(x=>x.id===z.id?{...x,rates:x.rates.filter(y=>y.id!==r.id)}:x))}finally{lockRef.current=false}}}>✕</button>
   </div>)}
   <div><button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>patch(zi,{rates:[...z.rates,newRate()]})}>+ Add rate</button></div>
  </section>)}
  <section className="card" style={{display:'grid',gap:12}}>
   <h3 style={{margin:0}}>Pickup locations</h3>
   {pickup.length===0&&<p className="muted" style={{margin:0}}>No pickup — customers only get delivery.</p>}
   {pickup.map((pl,pi)=><div key={pl.id} style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end',borderTop:pi?'1px solid #e5e7eb':'none',paddingTop:pi?10:0}}>
    <label style={{...lbl,flex:'1 1 150px'}}>Name<input style={inp} value={pl.name} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,name:e.target.value}:x))}/></label>
    <label style={{...lbl,flex:'2 1 220px'}}>Address<input style={inp} value={pl.address} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,address:e.target.value}:x))} placeholder="Shop address"/></label>
    <label style={{...lbl,flex:'1 1 150px'}}>Ready in<input style={inp} value={pl.processingTime} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,processingTime:e.target.value}:x))} placeholder="Ready in 2-4 hours"/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Fee ({currency})<input style={inp} type="number" min={0} value={pl.fee} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,fee:Number(e.target.value)||0}:x))}/></label>
    <label style={{...lbl,flex:'1 1 200px'}}>Instructions<input style={inp} value={pl.instructions} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,instructions:e.target.value}:x))} placeholder="Bring your order number"/></label>
    <label style={chk}><input type="checkbox" style={{width:20,height:20}} checked={pl.active} onChange={e=>setPickup(a=>a.map((x,j)=>j===pi?{...x,active:e.target.checked}:x))}/> Active</label>
    <button type="button" className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label={`Delete pickup ${pl.name}`} onClick={async()=>{if(lockRef.current)return;lockRef.current=true;try{if(await confirm({title:`Delete pickup "${pl.name||'Untitled'}"?`,danger:true,confirmLabel:'Delete pickup',cancelLabel:'Keep it',description:'Customers stop seeing this pickup option when you save.'}))setPickup(a=>a.filter(x=>x.id!==pl.id))}finally{lockRef.current=false}}}>✕</button>
   </div>)}
   <div><button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>setPickup(a=>[...a,newPickup()])}>+ Add pickup location</button></div>
   <div style={{display:'flex',gap:18,flexWrap:'wrap',alignItems:'end'}}>
    <label style={{...lbl,flex:'0 1 260px'}}>Addresses with no matching zone
     <CustomSelect style={inp} aria-label="Uncovered addresses" value={uncovered} onChange={(e:any)=>setUncovered(e.target.value)}>
      <option value="flat">Charge flat fee</option>
      <option value="block">Block — we don't deliver there</option>
     </CustomSelect></label>
    <label style={chk}><input type="checkbox" style={{width:20,height:20}} checked={hidePaid} onChange={e=>setHidePaid(e.target.checked)}/> Hide paid rates when free shipping applies</label>
   </div>
   {zones.some(z=>z.rates.some(r=>r.perKg>0))&&<p className="muted" style={{margin:0,fontSize:13}}>Per-kg rates use product weights — set Weight (kg) on each product/variant, or they add 0.</p>}
  </section>
  {validationError&&<p id="shipping-validation" role="alert" style={{margin:0,padding:'10px 14px',borderRadius:12,fontSize:14,
    background:'rgba(254,242,242,.85)',border:'1px solid rgba(220,38,38,.35)',color:'#991b1b',backdropFilter:'blur(8px)'}}>
   ⚠ {validationError} Fix this to save.</p>}
  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
   <button className="btn" style={{minHeight:44}} onClick={()=>setZones(z=>[...z,newZone()])}>+ Add zone</button>
   <button className="btn primary" style={{minHeight:44}} disabled={busy||!dirty||!!validationError}
    title={validationError||undefined} aria-describedby={validationError?'shipping-validation':undefined}
    onClick={save}>{busy?'Saving…':'Save shipping'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
   {msg&&<span style={{alignSelf:'center'}} role="status" aria-live="polite">{msg}</span>}
  </div>
  <section className="card" style={{display:'grid',gap:10}}>
   <h3 style={{margin:0}}>Test a quote</h3>
   <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end'}}>
    <label style={lbl}>City<input style={inp} value={test.city} onChange={e=>{quoteSeq.current++;setQuote(null);setTest({...test,city:e.target.value})}} placeholder="Lahore"/></label>
    <label style={lbl}>Province<input style={inp} value={test.province} onChange={e=>{quoteSeq.current++;setQuote(null);setTest({...test,province:e.target.value})}} placeholder="Punjab"/></label>
    <label style={lbl}>Postal code<input style={inp} value={test.postalCode} onChange={e=>{quoteSeq.current++;setQuote(null);setTest({...test,postalCode:e.target.value})}} placeholder="54000"/></label>
    <div style={lbl}>Country<CountrySelect valueMode="name" value={test.country||'Pakistan'} onChange={v=>{quoteSeq.current++;setQuote(null);setTest({...test,country:v})}}/></div>
    <label style={lbl}>Order subtotal<input style={inp} type="number" min={0} value={test.subtotal} onChange={e=>{quoteSeq.current++;setQuote(null);setTest({...test,subtotal:Number(e.target.value)||0})}}/></label>
    <label style={lbl}>Parcel weight (kg)<input style={inp} type="number" min={0} max={1000} step={0.1} value={test.weightKg}
      onChange={e=>{quoteSeq.current++;setQuote(null);setTest({...test,weightKg:Math.min(1000,Math.max(0,Number(e.target.value)||0))})}}/></label>
    <button className="btn" style={{minHeight:44}} disabled={quoting||dirty} title={dirty?'Save first — quotes use saved zones':undefined} onClick={runQuote}>{quoting?'Quoting…':dirty?'Save first, then quote':'Quote'}</button>
   </div>
   {quote&&<div style={{margin:0}} role="status" aria-live="polite">{quote.error
     ?<p style={{margin:0}}>{quote.error}</p>
     :Array.isArray(quote.options)&&quote.options.length
      ?<>{quote.options.map((o:any)=><p key={o.id} style={{margin:'2px 0'}}>{o.kind==='pickup'?'Pickup':o.kind==='local'?'Local delivery':'Shipping'}: <b>{o.free||o.fee===0?'FREE':`${currency} ${o.fee}`}</b>
        {o.rateName?` — ${o.zoneName?o.zoneName+' / ':''}${o.rateName}`:' — flat fee'}{o.estimate?` · ${o.estimate}`:''}</p>)}
        {quote.quotedWeightKg>0&&<p className="muted" style={{margin:0,fontSize:13}}>at {quote.quotedWeightKg} kg</p>}</>
      :<p style={{margin:0}}>No delivery to this address{quote.options?' (pickup only above, or blocked)':''}.</p>}</div>}
   <p className="muted" style={{fontSize:13,margin:0}}>{dirty?'You have unsaved changes — a quote now would test the old saved zones, so save first.':'Quotes use your saved zones.'}</p>
  </section>
 </div>;
}
