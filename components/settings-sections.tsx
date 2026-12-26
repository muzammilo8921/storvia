'use client';
// Taxes + Notifications settings sections (minimal text, glass + lime).
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {parseRegionRatesText,regionRatesToText,type TaxSettings} from '@/lib/tax-settings';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

const card:React.CSSProperties={marginTop:20};
function useSave(slug:string){
  const router=useRouter();
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  async function save(body:any){
    if(busy)return null;setBusy(true);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/settings-section`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const d=await r.json().catch(()=>({}));
      if(r.ok){setMsg('Saved.');router.refresh();setBusy(false);return d}
      setErr(humanError({status:r.status,server:d.error}));
    }catch{setErr(NETWORK_ERROR())}
    setBusy(false);return null;
  }
  return{msg,err,busy,save};
}
const SaveDot=({busy,dirty}:{busy:boolean;dirty:boolean})=>(
  <span role="status" style={{display:'inline-flex',alignItems:'center',gap:7,marginLeft:12,fontWeight:650,fontSize:13.5}}>
    <span aria-hidden="true" style={{width:10,height:10,borderRadius:'50%',flex:'none',
      background:busy||dirty?'#f59e0b':'#22c55e'}}/>
    {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>);
const toggle=(label:string,checked:boolean,onChange:(v:boolean)=>void)=>(
  <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:12}}>
    <input type="checkbox" checked={checked} style={{width:20,height:20}}
      onChange={e=>onChange(e.target.checked)}/><b>{label}</b></label>);

export function TaxesSettings({slug,initial}:{slug:string;initial:TaxSettings}){
  const [t,setT]=useState<any>({...initial,regionText:regionRatesToText(initial.taxRegionRates)});
  const [snap,setSnap]=useState(()=>JSON.stringify({...initial,regionText:regionRatesToText(initial.taxRegionRates)}));
  const dirty=JSON.stringify(t)!==snap;
  const {msg,err,busy,save}=useSave(slug);
  const set=(k:string,v:any)=>setT((p:any)=>({...p,[k]:v}));
  return <div>
    {msg&&<div className="success" style={{}}>{msg}</div>}
    {err&&<div className="error" style={{}} role="alert">{err}</div>}
    <section className="card" style={card}>
      {toggle('Charge tax',!!t.taxEnabled,v=>set('taxEnabled',v))}
      {!!t.taxEnabled&&<>
        <div className="form-grid" style={{marginTop:14}}>
          <div><label>Tax rate %</label>
            <input className="input" type="number" min={0} max={100} value={t.taxPercent}
              onChange={e=>set('taxPercent',e.target.value)}/></div>
          <div><label>Tax name</label>
            <input className="input" maxLength={30} value={t.taxLabel}
              onChange={e=>set('taxLabel',e.target.value)}/></div>
          <div><label>Tax ID / NTN</label>
            <input className="input" maxLength={50} value={t.taxId}
              onChange={e=>set('taxId',e.target.value)}/></div>
        </div>
        {toggle('Prices already include tax',!!t.taxInclusive,v=>set('taxInclusive',v))}
        {toggle('Charge tax on shipping',!!t.taxOnShipping,v=>set('taxOnShipping',v))}
        <label style={{display:'block',marginTop:14}}>Region rates (one per line)</label>
        <textarea className="input" rows={3} placeholder={'Lahore: 5\nKarachi: 13'}
          value={t.regionText} onChange={e=>set('regionText',e.target.value)}/>
        <p className="muted">Region = city, province or country. Per-market rate and included/added tax can override this in Markets.</p>
      </>}
      <button type="button" className="btn" style={{marginTop:18}} disabled={busy||!dirty}
        onClick={async()=>{const d=await save({section:'taxes',taxes:{...t,taxPercent:Number(t.taxPercent)||0,
          taxRegionRates:parseRegionRatesText(t.regionText)}});if(d)setSnap(JSON.stringify(t))}}>{busy?'Saving…':dirty?'Save taxes':'Saved ✓'}</button>
      <SaveDot busy={busy} dirty={dirty}/>
    </section>
  </div>;
}

export function NotificationsSettings({slug,initial}:{
  slug:string;initial:{orderConfirmation:boolean;newOrderSeller:boolean;sellerEmail:string}}){
  const [n,setN]=useState(initial);const [snap,setSnap]=useState(()=>JSON.stringify(initial));
  const dirty=JSON.stringify(n)!==snap;
  const {msg,err,busy,save}=useSave(slug);
  return <div>
    {msg&&<div className="success" style={{}}>{msg}</div>}
    {err&&<div className="error" style={{}} role="alert">{err}</div>}
    <section className="card" style={card}>
      {toggle('Order confirmation email to customer',n.orderConfirmation,
        v=>setN(p=>({...p,orderConfirmation:v})))}
      {toggle('New-order email to me',n.newOrderSeller,v=>setN(p=>({...p,newOrderSeller:v})))}
      {n.newOrderSeller&&<div style={{maxWidth:420,marginTop:12}}>
        <label>Email</label>
        <input className="input" type="email" value={n.sellerEmail}
          onChange={e=>setN(p=>({...p,sellerEmail:e.target.value}))}/></div>}
      <p className="muted">Email wording: <a href={`/dashboard/${slug}/email-templates`}>Email templates</a>.</p>
      <button type="button" className="btn" style={{marginTop:8}} disabled={busy||!dirty}
        onClick={async()=>{const d=await save({section:'notifications',notifications:n});if(d)setSnap(JSON.stringify(n))}}>{busy?'Saving…':dirty?'Save notifications':'Saved ✓'}</button>
      <SaveDot busy={busy} dirty={dirty}/>
    </section>
  </div>;
}
