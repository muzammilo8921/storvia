'use client';
// Taxes + Notifications settings sections (minimal text, glass + lime).
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {parseRegionRatesText,regionRatesToText,type TaxSettings} from '@/lib/tax-settings';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
import {canonicalCountryCode} from '@/lib/countries';

const card:React.CSSProperties={marginTop:20};
function useSave(slug:string){
  const router=useRouter();
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  // Same-tick double-tap: `busy` is state, Save fired twice.
  const lock=useRef(false);
  async function save(body:any){
    if(lock.current)return null;lock.current=true;setBusy(true);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/settings-section`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const d=await r.json().catch(()=>({}));
      if(r.ok&&d.ok!==false){setMsg('');router.refresh();lock.current=false;setBusy(false);return d}
      setErr(humanError({status:r.status,server:d.error}));
    }catch{setErr(NETWORK_ERROR())}
    lock.current=false;setBusy(false);return null;
  }
  return{msg,err,busy,save,clearErr:()=>setErr('')};
}
const toggle=(label:string,checked:boolean,onChange:(v:boolean)=>void)=>(
  <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:4,minHeight:44,padding:'6px 0'}}>
    <input type="checkbox" checked={checked} style={{width:20,height:20}}
      onChange={e=>onChange(e.target.checked)}/><b>{label}</b></label>);

export function TaxesSettings({slug,initial}:{slug:string;initial:TaxSettings}){
  const [t,setT]=useState<any>({...initial,regionText:regionRatesToText(initial.taxRegionRates)});
  const [snap,setSnap]=useState(()=>JSON.stringify({...initial,regionText:regionRatesToText(initial.taxRegionRates)}));
  const dirty=JSON.stringify(t)!==snap;
  useUnsavedGuard(dirty,'tax settings');
  const {err,busy,save,clearErr}=useSave(slug);
  const set=(k:string,v:any)=>{clearErr();setT((p:any)=>({...p,[k]:v}));
    setFieldErr(f=>({...f,[k]:''}))};
  const [fieldErr,setFieldErr]=useState<Record<string,string>>({});
  // Field-near errors (was one banner at the top). Also mirrors the server
  // rules the form let through: 0% with tax on, region rate >100 silently
  // clamped to 100, "Pakistan" + "PK" duplicate only caught server-side.
  function validate():Record<string,string>{
    if(!t.taxEnabled)return {};
    const fe:Record<string,string>={};
    const pct=String(t.taxPercent).trim();
    const lines=String(t.regionText||'').split('\n').map((l:string)=>l.trim()).filter(Boolean);
    const regionRates=lines.map((l:string)=>l.match(/^.+?\s*[:=]\s*([\d.]+)\s*%?$/)?.[1])
      .filter((x:any)=>x!==undefined).map(Number);
    if(pct===''||Number.isNaN(Number(pct))||Number(pct)<0||Number(pct)>100)
      fe.taxPercent='Tax rate must be a number between 0 and 100 — or turn Charge tax off.';
    else if(Number(pct)===0&&!regionRates.some((r:number)=>r>0))
      fe.taxPercent='Tax is on but the rate is 0% — set a rate, add a region rate, or turn Charge tax off.';
    if(!String(t.taxLabel||'').trim())
      fe.taxLabel='Give the tax a name customers will see, like GST or VAT.';
    const bad=lines.filter((l:string)=>!/^.+?\s*[:=]\s*[\d.]+\s*%?$/.test(l));
    const over=lines.filter((l:string)=>{const m=l.match(/[:=]\s*([\d.]+)\s*%?$/);
      return m&&Number(m[1])>100});
    const regions=lines.map((l:string)=>l.split(/[:=]/)[0].trim()).filter(Boolean);
    const keys=regions.map((r:string)=>canonicalCountryCode(r)||r.toLowerCase());
    const dupIx=keys.findIndex((r:string,i:number)=>keys.indexOf(r)!==i);
    if(bad.length)fe.regionText=`These lines won't be saved as written: ${bad.join(' · ')}. Use "City: rate", one per line.`;
    else if(over.length)fe.regionText=`Region rate over 100% in: ${over.join(' · ')} — it would silently save as 100.`;
    else if(dupIx>=0)fe.regionText=`"${regions[dupIx]}" duplicates an earlier region (Pakistan and PK are the same) — keep one line per region.`;
    return fe;
  }
  const fe=(k:string)=>fieldErr[k]
    ?<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13.5}}>{fieldErr[k]}</p>:null;
  return <div>
    <section className="card" style={card}>
      {toggle('Charge tax',!!t.taxEnabled,v=>set('taxEnabled',v))}
      {!!t.taxEnabled&&<>
        <div className="form-grid" style={{marginTop:14}}>
          <div><label htmlFor="tax-rate">Tax rate %</label>
            <input id="tax-rate" className="input" type="number" inputMode="decimal" step="any" min={0} max={100} value={t.taxPercent}
              onChange={e=>set('taxPercent',e.target.value)}/>{fe('taxPercent')}</div>
          <div><label htmlFor="tax-name">Tax name</label>
            <input id="tax-name" className="input" autoComplete="off" maxLength={30} value={t.taxLabel}
              onChange={e=>set('taxLabel',e.target.value)}/>{fe('taxLabel')}</div>
          <div><label htmlFor="tax-id">Tax ID / NTN</label>
            <input id="tax-id" className="input" autoComplete="off" maxLength={50} value={t.taxId}
              onChange={e=>set('taxId',e.target.value)}/></div>
        </div>
        {toggle('Prices already include tax',!!t.taxInclusive,v=>set('taxInclusive',v))}
        {toggle('Charge tax on shipping',!!t.taxOnShipping,v=>set('taxOnShipping',v))}
        <label htmlFor="tax-regions" style={{display:'block',marginTop:14}}>Region rates (one per line)</label>
        <textarea id="tax-regions" className="input" rows={3} placeholder={'Example — Lahore: 5\nKarachi: 13'}
          value={t.regionText} onChange={e=>set('regionText',e.target.value)}/>{fe('regionText')}
        <p className="muted">Region = city, province or country. Per-market rate and included/added tax can override this in Markets.</p>
      </>}
      {err&&<div className="error" role="alert" style={{marginTop:18}}>{err}</div>}
      <button type="button" className="btn" style={{marginTop:18,minHeight:44}} disabled={busy||!dirty}
        onClick={async()=>{const v=validate();setFieldErr(v);
          if(Object.keys(v).length)return;
          const d=await save({section:'taxes',taxes:{...t,taxPercent:Number(t.taxPercent)||0,
          taxRegionRates:parseRegionRatesText(t.regionText)}});if(d)setSnap(JSON.stringify(t))}}>{busy?'Saving…':'Save taxes'}</button>
      <span style={{marginLeft:12}}><SaveStatus busy={busy} dirty={dirty}/></span>
    </section>
  </div>;
}

export function NotificationsSettings({slug,initial}:{
  slug:string;initial:{orderConfirmation:boolean;newOrderSeller:boolean;sellerEmail:string}}){
  const [n,setN]=useState(initial);const [snap,setSnap]=useState(()=>JSON.stringify(initial));
  const dirty=JSON.stringify(n)!==snap;
  useUnsavedGuard(dirty,'notification settings');
  const {err,busy,save,clearErr}=useSave(slug);
  const [emailErr,setEmailErr]=useState('');
  const setN2=(fn:(p:any)=>any)=>{clearErr();setN(fn);};
  return <div>
    <section className="card" style={card}>
      {toggle('Order confirmation email to customer',n.orderConfirmation,
        v=>setN2(p=>({...p,orderConfirmation:v})))}
      {toggle('New-order email to me',n.newOrderSeller,v=>setN2(p=>({...p,newOrderSeller:v})))}
      {n.newOrderSeller&&<div style={{maxWidth:420,marginTop:12}}>
        <label htmlFor="notify-email">Email</label>
        <input id="notify-email" className="input" type="email" inputMode="email" autoComplete="email" value={n.sellerEmail}
          onChange={e=>{setN2(p=>({...p,sellerEmail:e.target.value}));setEmailErr('')}}/>
        {emailErr&&<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13.5}}>{emailErr}</p>}</div>}
      {err&&<div className="error" role="alert" style={{marginTop:12}}>{err}</div>}
      <button type="button" className="btn" style={{marginTop:8,minHeight:44}} disabled={busy||!dirty}
        onClick={async()=>{
          if(n.newOrderSeller&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.sellerEmail.trim())){
            setEmailErr('Enter the email new-order alerts should go to — or turn that alert off.');return}
          setEmailErr('');
          const d=await save({section:'notifications',notifications:n});if(d)setSnap(JSON.stringify(n))}}>{busy?'Saving…':'Save notifications'}</button>
      <span style={{marginLeft:12}}><SaveStatus busy={busy} dirty={dirty}/></span>
    </section>
  </div>;
}
