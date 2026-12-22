'use client';
import {useEffect,useState} from 'react';
import {normalizeZones,validateZones} from '@/lib/shipping-zones';
import type {ShippingZone,ShippingRate} from '@/lib/shipping-zones';

const uid=(p:string)=>p+'-'+Math.random().toString(36).slice(2,9);
const newRate=():ShippingRate=>({id:uid('rate'),name:'Standard',price:250,perKg:0,freeOver:0,minOrder:0,maxOrder:0,estimate:'2-4 business days',active:true});
const newZone=():ShippingZone=>({id:uid('zone'),name:'New zone',cities:[],countries:['Pakistan'],rates:[newRate()],active:true});
const inp={padding:'8px 10px',border:'1px solid #d1d5db',borderRadius:8,width:'100%'} as const;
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

export function ShippingZonesEditor({slug,initial,starter,flatFee,freeShippingOver,currency}:
 {slug:string;initial:ShippingZone[];starter:ShippingZone[]|null;flatFee:number;freeShippingOver:number;currency:string}){
 const [zones,setZones]=useState<ShippingZone[]>(initial);
 const [baseline,setBaseline]=useState(()=>JSON.stringify(initial));
 const dirty=JSON.stringify(zones)!==baseline;
 // Mirror the server exactly (it normalizes, then validates) so duplicate
 // zone names, active zones with no active rate, and min>max order windows
 // are flagged inline as you type instead of only after a failed Save.
 // lib/shipping-zones is pure (no server imports), safe in this client file.
 const validationError=validateZones(normalizeZones(zones));
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [test,setTest]=useState({city:'',country:'Pakistan',subtotal:2000,weightKg:0});const [quote,setQuote]=useState<any>(null);
 const [quoting,setQuoting]=useState(false);
 const patch=(zi:number,p:Partial<ShippingZone>)=>setZones(z=>z.map((x,i)=>i===zi?{...x,...p}:x));
 const patchRate=(zi:number,ri:number,p:Partial<ShippingRate>)=>setZones(z=>z.map((x,i)=>i===zi?{...x,rates:x.rates.map((r,j)=>j===ri?{...r,...p}:r)}:x));
 async function save(){
  if(validationError){setMsg(validationError);return;}
  setBusy(true);setMsg('');
  const r=await fetch(`/api/dashboard/${slug}/shipping-zones`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({zones})});
  const d=await r.json().catch(()=>({}));
  setBusy(false);setMsg(r.ok?'Saved. Checkout now charges these zone rates.':(d.error||'Could not save.'));
  if(r.ok){const saved=d.zones||zones;setZones(saved);setBaseline(JSON.stringify(saved));}
 }
 async function runQuote(){
  if(quoting)return;
  setQuoting(true);
  try{
   const r=await fetch(`/api/s/${slug}/shipping-quote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(test)});
   const d=await r.json().catch(()=>null);
   // Echo the weight the fee was quoted at, so a per-kg result stays readable
   // even after the seller edits the weight field for the next test.
   setQuote(d?{...d,quotedWeightKg:test.weightKg}:{error:'Could not get a quote. Check your connection and try again.'});
  }catch{ setQuote({error:'Could not get a quote. Check your connection and try again.'}); }
  finally{ setQuoting(false); }
 }
 return <div style={{display:'grid',gap:16,maxWidth:860}}>
  <p className="muted">Zones match the customer&apos;s city/country at checkout (city match wins over country; country <b>*</b> = everywhere else).
   The cheapest applicable rate is charged. No matching zone → flat fee {currency} {flatFee}
   {freeShippingOver>0?` (free over ${currency} ${freeShippingOver})`:''} from Settings.</p>
  {zones.length===0&&<div className="card"><p>No zones yet — every order pays the flat fee.</p>
   {starter&&<button className="btn" onClick={()=>setZones(starter)}>Start from Pakistan template (same-city / nationwide / international)</button>}
   <p className="muted" style={{fontSize:13}}>Tip: after loading the template, put your own city in the “Same city” zone so local orders get the cheaper rate.</p></div>}
  {zones.map((z,zi)=><section key={z.id} className="card" style={{display:'grid',gap:12}}>
   <div style={{display:'flex',gap:10,alignItems:'end',flexWrap:'wrap'}}>
    <label style={{...lbl,flex:'1 1 200px'}}>Zone name<input style={inp} value={z.name} onChange={e=>patch(zi,{name:e.target.value})}/></label>
    <label style={{...lbl,flex:'1 1 200px'}}>Cities (comma separated, blank = all)<ListInput value={z.cities}
      onChange={cities=>patch(zi,{cities})} placeholder="Lahore, Karachi"/></label>
    <label style={{...lbl,flex:'1 1 160px'}}>Countries (blank = all, * = rest of world)<ListInput value={z.countries}
      onChange={countries=>patch(zi,{countries})} placeholder="Pakistan"/></label>
    <label style={{fontSize:13}}><input type="checkbox" checked={z.active} onChange={e=>patch(zi,{active:e.target.checked})}/> Active</label>
    <button className="btn small" onClick={()=>setZones(zs=>zs.filter((_,i)=>i!==zi))}>Delete zone</button>
   </div>
   {z.rates.map((r,ri)=><div key={r.id} style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end',borderTop:'1px solid #e5e7eb',paddingTop:10}}>
    <label style={{...lbl,flex:'1 1 130px'}}>Rate name<input style={inp} value={r.name} onChange={e=>patchRate(zi,ri,{name:e.target.value})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Price ({currency})<input style={inp} type="number" min={0} value={r.price} onChange={e=>patchRate(zi,ri,{price:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Per kg<input style={inp} type="number" min={0} value={r.perKg} onChange={e=>patchRate(zi,ri,{perKg:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 120px'}}>Free over (0=off)<input style={inp} type="number" min={0} value={r.freeOver} onChange={e=>patchRate(zi,ri,{freeOver:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Min order<input style={inp} type="number" min={0} value={r.minOrder} onChange={e=>patchRate(zi,ri,{minOrder:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'0 1 110px'}}>Max order (0=∞)<input style={inp} type="number" min={0} value={r.maxOrder} onChange={e=>patchRate(zi,ri,{maxOrder:Number(e.target.value)||0})}/></label>
    <label style={{...lbl,flex:'1 1 150px'}}>Delivery estimate<input style={inp} value={r.estimate} onChange={e=>patchRate(zi,ri,{estimate:e.target.value})} placeholder="2-4 business days"/></label>
    <label style={{fontSize:13}}><input type="checkbox" checked={r.active} onChange={e=>patchRate(zi,ri,{active:e.target.checked})}/> Active</label>
    <button className="btn small" aria-label={`Delete rate ${r.name||ri+1} from zone ${z.name||zi+1}`} title="Delete rate" onClick={()=>patch(zi,{rates:z.rates.filter((_,j)=>j!==ri)})}>✕</button>
   </div>)}
   <div><button className="btn small" onClick={()=>patch(zi,{rates:[...z.rates,newRate()]})}>+ Add rate</button></div>
  </section>)}
  {validationError&&<p id="shipping-validation" role="alert" style={{margin:0,padding:'10px 14px',borderRadius:12,fontSize:14,
    background:'rgba(254,242,242,.85)',border:'1px solid rgba(220,38,38,.35)',color:'#991b1b',backdropFilter:'blur(8px)'}}>
   ⚠ {validationError} Fix this to save.</p>}
  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
   <button className="btn" onClick={()=>setZones(z=>[...z,newZone()])}>+ Add zone</button>
   <button className="btn primary" disabled={busy||!!validationError}
    title={validationError||undefined} aria-describedby={validationError?'shipping-validation':undefined}
    onClick={save}>{busy?'Saving…':'Save zones & rates'}</button>
   {dirty&&!busy&&<span style={{alignSelf:'center',fontSize:13}} role="status">● Unsaved changes</span>}
   {msg&&<span style={{alignSelf:'center'}} role="status" aria-live="polite">{msg}</span>}
  </div>
  <section className="card" style={{display:'grid',gap:10}}>
   <h3 style={{margin:0}}>Test a quote</h3>
   <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end'}}>
    <label style={lbl}>City<input style={inp} value={test.city} onChange={e=>setTest({...test,city:e.target.value})} placeholder="Lahore"/></label>
    <label style={lbl}>Country<input style={inp} value={test.country} onChange={e=>setTest({...test,country:e.target.value})}/></label>
    <label style={lbl}>Order subtotal<input style={inp} type="number" min={0} value={test.subtotal} onChange={e=>setTest({...test,subtotal:Number(e.target.value)||0})}/></label>
    <label style={lbl}>Parcel weight (kg)<input style={inp} type="number" min={0} max={1000} step={0.1} value={test.weightKg}
      onChange={e=>setTest({...test,weightKg:Math.min(1000,Math.max(0,Number(e.target.value)||0))})}/></label>
    <button className="btn" disabled={quoting} onClick={runQuote}>{quoting?'Quoting…':'Quote'}</button>
   </div>
   {quote&&<p style={{margin:0}} role="status" aria-live="polite">{quote.error||<>Shipping: <b>{quote.free?'FREE':`${currency} ${quote.fee}`}</b>
     {quote.zoneName?` — ${quote.zoneName} / ${quote.rateName}`:' — flat fee (no zone matched)'}
     {quote.quotedWeightKg>0?` · at ${quote.quotedWeightKg} kg (per-kg surcharge included if the rate has one)`:''}
     {quote.estimate?` · ${quote.estimate}`:''}</>}</p>}
   <p className="muted" style={{fontSize:13,margin:0}}>{dirty?'You have unsaved changes — quotes use saved zones, so save first, then test.':'Quotes use saved zones — save first, then test.'}</p>
  </section>
 </div>;
}
