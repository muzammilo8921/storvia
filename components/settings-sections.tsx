'use client';
// Taxes + Notifications settings sections (minimal text, glass + lime).
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {parseRegionRatesText,regionRatesToText,normalizeTaxSettings,type TaxSettings} from '@/lib/tax-settings';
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
      const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/settings-section`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const d=await r.json().catch(()=>({}));
      // ok:'false' + echo set the snapshot: green Saved, nothing saved (next69).
      if(r.ok&&d?.ok===true){setMsg('');router.refresh();lock.current=false;setBusy(false);return d}
      setErr(r.ok?'Save could not be confirmed — your typing is kept and not saved yet. Try again.':humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined}));
    }catch{setErr(NETWORK_ERROR())}
    lock.current=false;setBusy(false);return null;
  }
  return{msg,err,busy,save,clearErr:()=>setErr(''),setErr};
}
const toggle=(label:string,checked:boolean,onChange:(v:boolean)=>void)=>(
  <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:4,minHeight:44,padding:'6px 0'}}>
    <input type="checkbox" checked={checked} style={{width:20,height:20}}
      onChange={e=>onChange(e.target.checked)}/><b>{label}</b></label>);

export function TaxesSettings({slug,initial}:{slug:string;initial:TaxSettings}){
  // Corrupt initial (null rows / "FALSE") crashed or read tax as on.
  const [t,setT]=useState<any>(()=>{const n=normalizeTaxSettings(initial||{} as any);
    return {...n,regionText:regionRatesToText(n.taxRegionRates)};});
  const [snap,setSnap]=useState(()=>{const n=normalizeTaxSettings(initial||{} as any);
    return JSON.stringify({...n,regionText:regionRatesToText(n.taxRegionRates)});});
  const dirty=JSON.stringify(t)!==snap;
  useUnsavedGuard(dirty,'tax settings');
  const {err,busy,save,clearErr,setErr}=useSave(slug);
  const tRef=useRef(t);tRef.current=t;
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
  const saveTaxes=async()=>{
          const v=validate();setFieldErr(v);
          if(Object.keys(v).length){ // error sat by the field, focus stayed on Save
            const id=v.taxPercent?'tax-rate':v.taxLabel?'tax-name':'tax-regions';
            document.getElementById(id)?.focus();return;}
          const sent=t;
          const d=await save({section:'taxes',taxes:{...sent,taxPercent:Number(sent.taxPercent)||0,
          taxRegionRates:parseRegionRatesText(sent.regionText)}});
          if(d){const e=d.taxes;
            // Echo must equal sent, server-normalised (next79 ghost).
            const want={taxPercent:Math.min(100,Math.max(0,Number(sent.taxPercent)||0)),
              taxEnabled:!!sent.taxEnabled,
              taxLabel:(String(sent.taxLabel||'').trim()||'Tax').slice(0,30),
              taxInclusive:!!sent.taxInclusive,taxOnShipping:!!sent.taxOnShipping,
              taxId:String(sent.taxId||'').trim().slice(0,50),
              taxRegionRates:parseRegionRatesText(sent.regionText)
                .map(r=>({region:r.region.trim(),rate:Math.min(100,Math.max(0,r.rate))}))};
            if(!e||typeof e!=='object'||!Array.isArray(e.taxRegionRates)
              ||e.taxPercent!==want.taxPercent||e.taxEnabled!==want.taxEnabled
              ||e.taxLabel!==want.taxLabel||e.taxInclusive!==want.taxInclusive
              ||e.taxOnShipping!==want.taxOnShipping||e.taxId!==want.taxId
              ||JSON.stringify(e.taxRegionRates)!==JSON.stringify(want.taxRegionRates))
              setErr('Save could not be confirmed — your typing is kept. Try again.');
            else{const echo={...e,regionText:regionRatesToText(e.taxRegionRates)};
              setSnap(JSON.stringify(echo));
              if(JSON.stringify(tRef.current)===JSON.stringify(sent))setT(echo);
              // Save disables itself once clean; focus fell to body.
              setTimeout(()=>document.getElementById('tax-save-status')?.focus(),300);}}};
  const enterSave=(e:any)=>{if(e.key==='Enter'&&!e.nativeEvent?.isComposing
    &&e.target.tagName==='INPUT'){e.preventDefault();saveTaxes();}};
  return <div onKeyDown={enterSave}>
    <section className="card" style={card}>
      {toggle('Charge tax',!!t.taxEnabled,v=>set('taxEnabled',v))}
      {!!t.taxEnabled&&<>
        <div className="form-grid" style={{marginTop:14}}>
          <div><label htmlFor="tax-rate">Tax rate %</label>
            <input id="tax-rate" className="input" type="number" inputMode="decimal" step="any" min={0} max={100} onWheel={e=>e.currentTarget.blur()} value={t.taxPercent}
              onChange={e=>set('taxPercent',e.target.value)}/>{fe('taxPercent')}</div>
          <div><label htmlFor="tax-name">Tax name</label>
            <input id="tax-name" className="input" autoComplete="off" maxLength={30} value={t.taxLabel}
              onChange={e=>set('taxLabel',e.target.value)}/>{fe('taxLabel')}</div>
          <div><label htmlFor="tax-id">Tax ID / NTN</label>
            <input id="tax-id" className="input" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={50} value={t.taxId}
              onChange={e=>set('taxId',e.target.value)}/></div>
        </div>
        {toggle('Prices already include tax',!!t.taxInclusive,v=>set('taxInclusive',v))}
        {toggle('Charge tax on shipping',!!t.taxOnShipping,v=>set('taxOnShipping',v))}
        <label htmlFor="tax-regions" style={{display:'block',marginTop:14}}>Region rates (one per line)</label>
        <textarea id="tax-regions" className="input" rows={3} maxLength={4000} placeholder={'Example — Lahore: 5\nKarachi: 13'}
          value={t.regionText} onChange={e=>set('regionText',e.target.value)}/>{fe('regionText')}
        <p className="muted">Region = city, province or country. Per-market rate and included/added tax can override this in Markets.</p>
      </>}
      {err&&<div className="error" role="alert" style={{marginTop:18}}>{err}</div>}
      {/* dec30-next87: dirty Save sticks above the bottom nav. */}
      <div className={dirty||busy?'set-savebar':undefined} style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',marginTop:18,padding:'10px 14px',borderRadius:16,background:'rgba(255,255,255,.92)',border:'1px solid rgba(132,204,22,.45)',boxShadow:'0 12px 30px rgba(80,110,40,.16)',backdropFilter:'blur(10px)'}}>
      <button type="button" className="btn" style={{minHeight:44}} disabled={busy||!dirty}
        onClick={saveTaxes}>{busy?'Saving…':'Save taxes'}</button>
      <span id="tax-save-status" tabIndex={-1} style={{outline:'none'}}><SaveStatus busy={busy} dirty={dirty}/></span></div>
    </section>
  </div>;
}

export function NotificationsSettings({slug,initial}:{
  slug:string;initial:{orderConfirmation:boolean;newOrderSeller:boolean;sellerEmail:string}}){
  const normN=(v:any)=>({orderConfirmation:v?.orderConfirmation===true,
    newOrderSeller:v?.newOrderSeller===true,
    sellerEmail:typeof v?.sellerEmail==='string'?v.sellerEmail:''});
  const [n,setN]=useState(()=>normN(initial));const [snap,setSnap]=useState(()=>JSON.stringify(normN(initial)));
  const dirty=JSON.stringify(n)!==snap;
  useUnsavedGuard(dirty,'notification settings');
  const {err,busy,save,clearErr,setErr}=useSave(slug);
  const nRef=useRef(n);nRef.current=n;
  const [emailErr,setEmailErr]=useState('');
  const setN2=(fn:(p:any)=>any)=>{clearErr();setN(fn);};
  const saveNotifications=async()=>{
          if(n.newOrderSeller&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.sellerEmail.trim())){
            setEmailErr('Enter the email new-order alerts should go to — or turn that alert off.');
            document.getElementById('notify-email')?.focus();return}
          setEmailErr('');
          const sent=n;
          const d=await save({section:'notifications',notifications:sent});
          if(d){const e=d.notifications;
            // Strict echo identity (next79): ghost email was adopted.
            if(!e||typeof e!=='object'||typeof e.sellerEmail!=='string'
              ||e.orderConfirmation!==sent.orderConfirmation
              ||e.newOrderSeller!==sent.newOrderSeller
              ||e.sellerEmail!==sent.sellerEmail.trim().toLowerCase().slice(0,200))
              setErr('Save could not be confirmed — your typing is kept. Try again.');
            else{const echo={orderConfirmation:e.orderConfirmation,
                newOrderSeller:e.newOrderSeller,sellerEmail:e.sellerEmail};
              setSnap(JSON.stringify(echo));
              if(JSON.stringify(nRef.current)===JSON.stringify(sent))setN(echo);
              setTimeout(()=>document.getElementById('notify-save-status')?.focus(),300);}}};
  return <div onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent?.isComposing
      &&(e.target as HTMLElement).tagName==='INPUT'){e.preventDefault();saveNotifications();}}}>
    <section className="card" style={card}>
      {toggle('Order confirmation email to customer',n.orderConfirmation,
        v=>setN2(p=>({...p,orderConfirmation:v})))}
      {toggle('New-order email to me',n.newOrderSeller,v=>setN2(p=>({...p,newOrderSeller:v})))}
      {n.newOrderSeller&&<div style={{maxWidth:420,marginTop:12}}>
        <label htmlFor="notify-email">Email</label>
        <input id="notify-email" className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} value={n.sellerEmail}
          onChange={e=>{setN2(p=>({...p,sellerEmail:e.target.value}));setEmailErr('')}}/>
        {emailErr&&<p role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13.5}}>{emailErr}</p>}</div>}
      {err&&<div className="error" role="alert" style={{marginTop:12}}>{err}</div>}
      <button type="button" className="btn" style={{marginTop:8,minHeight:44}} disabled={busy||!dirty}
        onClick={saveNotifications}>{busy?'Saving…':'Save notifications'}</button>
      <span id="notify-save-status" tabIndex={-1} style={{marginLeft:12,outline:'none'}}><SaveStatus busy={busy} dirty={dirty}/></span>
    </section>
  </div>;
}
