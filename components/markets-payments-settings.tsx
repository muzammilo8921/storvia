'use client';
// Markets + Payments settings. Minimal text, white glass + lime (global
// .card/.btn/.input), custom dropdowns anchored below their trigger.
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import CustomSelect from './custom-select';
import {COUNTRIES,PROVIDER_META,ALL_PROVIDERS,countryName,currencyExponent,
  providersForBusinessCountry,providerUnavailableReason,type Market,type ProviderId} from '@/lib/markets';

const card:React.CSSProperties={marginTop:20,maxWidth:860,transition:'box-shadow .2s'};
const greyed:React.CSSProperties={opacity:.5};

export function MarketsSettings({slug,businessCountry:biz0,markets:markets0,connected,bankReady}:{
  slug:string;businessCountry:string;markets:Market[];connected:ProviderId[];bankReady:boolean}){
  const router=useRouter();
  const [biz,setBiz]=useState(biz0);
  const [markets,setMarkets]=useState<Market[]>(markets0);
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  const eligible=providersForBusinessCountry(biz);
  const patch=(i:number,p:Partial<Market>)=>setMarkets(ms=>ms.map((m,k)=>k===i?{...m,...p}:m));
  const major=(m:Market,minor:number|null)=>minor==null?'':String(minor/10**currencyExponent(m.currency));
  const toMinor=(m:Market,v:string)=>v.trim()===''?null:Math.round(Math.max(0,Number(v)||0)*10**currencyExponent(m.currency));

  function addMarket(){
    const used=new Set(markets.map(m=>m.country));
    const next=COUNTRIES.find(c=>!used.has(c.code))||COUNTRIES[0];
    setMarkets(ms=>[...ms,{country:next.code,currency:next.currency,shippingFeeMinor:0,
      freeShippingOverMinor:null,codEnabled:false,deliveryEstimate:'7-14 business days',
      paymentMethods:['bank_transfer'],isDefault:false,exchangeRate:1,taxPercent:null,taxInclusive:null,active:true}]);
  }
  async function save(){
    if(busy)return;setBusy(true);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/markets`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({businessCountry:biz,markets})});
      const d=await r.json().catch(()=>({}));
      if(r.ok){setMarkets(d.markets);setMsg('Saved.');router.refresh();}
      else setErr(d.error||'Failed to save.');
    }catch{setErr('Network error — not saved.')}
    setBusy(false);
  }
  return <div>
    {msg&&<div className="success" style={{maxWidth:860}}>{msg}</div>}
    {err&&<div className="error" style={{maxWidth:860}} role="alert">{err}</div>}
    <section className="card" style={card}>
      <h3 style={{marginTop:0}}>Business country</h3>
      <div style={{maxWidth:360}}>
        <CustomSelect className="input" value={biz} aria-label="Business country"
          onChange={(e:any)=>setBiz(e.target.value)}>
          {COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}
        </CustomSelect>
      </div>
      {biz==='PK'&&<p className="muted" style={{marginBottom:0}}>Stripe isn't available for businesses in Pakistan. Safepay, PayFast and wallets are.</p>}
    </section>
    {markets.map((m,i)=><section className="card" style={card} key={i}>
      <div className="row between" style={{flexWrap:'wrap',gap:10}}>
        <h3 style={{margin:0}}>{countryName(m.country)} · {m.currency}{m.isDefault?' · Default':''}</h3>
        <div className="row" style={{gap:8}}>
          {!m.isDefault&&<button type="button" className="btn secondary small"
            onClick={()=>setMarkets(ms=>ms.map((x,k)=>({...x,isDefault:k===i})))}>Make default</button>}
          {markets.length>1&&<button type="button" className="btn danger small"
            onClick={()=>setMarkets(ms=>ms.filter((_,k)=>k!==i).map((x,k,arr)=>({...x,isDefault:x.isDefault||(k===0&&!arr.some(y=>y.isDefault))})))}>Remove</button>}
        </div>
      </div>
      <div className="form-grid" style={{marginTop:14}}>
        <div><label>Country</label>
          <CustomSelect className="input" value={m.country} aria-label="Market country"
            onChange={(e:any)=>{const c=COUNTRIES.find(x=>x.code===e.target.value);
              patch(i,{country:e.target.value,currency:c?.currency||m.currency});}}>
            {COUNTRIES.map(c=><option key={c.code} value={c.code}
              disabled={c.code!==m.country&&markets.some(x=>x.country===c.code)}>{c.name}</option>)}
          </CustomSelect></div>
        <div><label>Currency</label>
          <input className="input" maxLength={3} value={m.currency}
            onChange={e=>patch(i,{currency:e.target.value.toUpperCase().replace(/[^A-Z]/g,'')})}/></div>
        <div><label>Shipping fee ({m.currency})</label>
          <input className="input" type="number" min={0} value={major(m,m.shippingFeeMinor)}
            onChange={e=>patch(i,{shippingFeeMinor:toMinor(m,e.target.value)??0})}/></div>
        <div><label>Free shipping over ({m.currency})</label>
          <input className="input" type="number" min={0} placeholder="Off" value={major(m,m.freeShippingOverMinor)}
            onChange={e=>patch(i,{freeShippingOverMinor:toMinor(m,e.target.value)})}/></div>
        <div><label>Exchange rate (1 base = ? {m.currency})</label>
          <input className="input" type="number" min={0} step="any" value={m.exchangeRate??1}
            onChange={e=>patch(i,{exchangeRate:Number(e.target.value)||0})}/></div>
        <div><label>Tax % (blank = store tax)</label>
          <input className="input" type="number" min={0} max={100} placeholder="Store tax"
            value={m.taxPercent==null?'':m.taxPercent}
            onChange={e=>patch(i,{taxPercent:e.target.value.trim()===''?null:Math.min(100,Math.max(0,Number(e.target.value)||0))})}/></div>
        <div><label>Prices include tax?</label>
          <CustomSelect className="input" aria-label="Tax included in prices"
            value={m.taxInclusive==null?'store':m.taxInclusive?'included':'added'}
            onChange={(e:any)=>patch(i,{taxInclusive:e.target.value==='store'?null:e.target.value==='included'})}>
            <option value="store">Store tax setting</option>
            <option value="included">Included in price</option>
            <option value="added">Added at checkout</option>
          </CustomSelect></div>
        <div><label>Delivery estimate</label>
          <input className="input" maxLength={80} value={m.deliveryEstimate}
            onChange={e=>patch(i,{deliveryEstimate:e.target.value})}/></div>
      </div>
      <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:14}}>
        <input type="checkbox" checked={m.active!==false} style={{width:20,height:20}}
          onChange={e=>patch(i,{active:e.target.checked})}/><b>Active</b></label>
      <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:8}}>
        <input type="checkbox" checked={m.codEnabled} style={{width:20,height:20}}
          onChange={e=>patch(i,{codEnabled:e.target.checked,
            paymentMethods:e.target.checked?[...new Set([...m.paymentMethods,'cod' as ProviderId])]:m.paymentMethods.filter(x=>x!=='cod')})}/>
        <b>Cash on Delivery</b></label>
      <div style={{marginTop:14}}><b>Payment methods</b>
        <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:8}}>
          {ALL_PROVIDERS.map(p=>{
            const on=m.paymentMethods.includes(p);
            const reason=providerUnavailableReason(p,biz)
              ||(PROVIDER_META[p].kind==='online'&&!connected.includes(p)?'Connect in Payments first.':null)
              ||(p==='bank_transfer'&&!bankReady?'Add bank details in General settings.':null)
              ||(p==='cod'&&!m.codEnabled?'COD is off above.':null);
            const disabled=!!reason&&!on;
            return <button key={p} type="button" disabled={disabled} aria-pressed={on}
              title={reason||undefined}
              className={on?'btn small':'btn secondary small'}
              style={disabled?greyed:undefined}
              onClick={()=>patch(i,{paymentMethods:on?m.paymentMethods.filter(x=>x!==p):[...m.paymentMethods,p],
                ...(p==='cod'?{codEnabled:!on}:{})})}>
              {PROVIDER_META[p].label}{disabled?' — unavailable':''}</button>;
          })}
        </div>
        <p className="muted" style={{marginBottom:0}}>Eligible in {countryName(biz)}: {eligible.map(p=>PROVIDER_META[p].label).join(', ')}. PayFast: PKR markets only. Safepay: PKR/USD only.</p>
      </div>
    </section>)}
    <div className="row" style={{marginTop:20,gap:12}}>
      <button type="button" className="btn secondary" onClick={addMarket}>Add market</button>
      <button type="button" className="btn" disabled={busy} onClick={save}>{busy?'Saving…':'Save markets'}</button>
    </div>
  </div>;
}

interface ProviderRow{provider:ProviderId;label:string;unavailableReason:string|null;
  liveCheckout:boolean;fields:{key:string;label:string;secret:boolean}[];
  status:string;mode:string;publicLabel:string;hasCredentials:boolean}
export function PaymentsSettings({slug,businessCountry,providers:initial,codEnabled,bankTransferEnabled,bankReady}:{
  slug:string;businessCountry:string;providers:ProviderRow[];
  codEnabled:boolean;bankTransferEnabled:boolean;bankReady:boolean}){
  const router=useRouter();
  const [providers,setProviders]=useState(initial);
  const [open,setOpen]=useState<string|null>(null);
  const [creds,setCreds]=useState<Record<string,string>>({});const [mode,setMode]=useState<'test'|'live'>('live');
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState('');
  async function act(provider:ProviderId,action:'save'|'disconnect'){
    if(busy)return;setBusy(provider);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/payments`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({provider,action,credentials:creds,mode})});
      const d=await r.json().catch(()=>({}));
      if(r.ok){
        setProviders(ps=>ps.map(p=>p.provider===provider
          ?{...p,status:d.status,mode:d.mode||p.mode,publicLabel:d.publicLabel||'',hasCredentials:action==='save'}:p));
        setCreds({});setOpen(null);
        setMsg(action==='save'?`${PROVIDER_META[provider].label} keys saved securely.`:`${PROVIDER_META[provider].label} disconnected.`);
        router.refresh();
      }else setErr(d.error||'Failed.');
    }catch{setErr('Network error — not saved.')}
    setBusy('');
  }
  const statusLabel=(p:ProviderRow)=>p.unavailableReason?'Unavailable'
    :p.status==='connected'?'Connected — verified by webhook'
    :p.status==='keys_saved'?(p.liveCheckout?'Keys saved — live at checkout':'Keys saved — direct checkout not live; wallets via Safepay/PayFast')
    :'Ready to connect';
  return <div>
    {msg&&<div className="success" style={{maxWidth:860}}>{msg}</div>}
    {err&&<div className="error" style={{maxWidth:860}} role="alert">{err}</div>}
    <section className="card" style={card}>
      <h3 style={{marginTop:0}}>Manual</h3>
      <p style={{margin:'6px 0'}}>Cash on Delivery — <b>{codEnabled?'On':'Off'}</b></p>
      <p style={{margin:'6px 0'}}>Bank transfer — <b>{bankTransferEnabled?(bankReady?'On':'On, bank details missing'):'Off'}</b></p>
      <a className="btn secondary small" href={`/dashboard/${slug}/settings`}>Edit in General</a>
    </section>
    {providers.map(p=><section className="card" style={{...card,...(p.unavailableReason?greyed:{})}} key={p.provider}>
      <div className="row between" style={{flexWrap:'wrap',gap:10}}>
        <h3 style={{margin:0}}>{p.label}</h3>
        <span className="pill">{statusLabel(p)}{p.hasCredentials?` · ${p.mode}`:''}{p.publicLabel?` · ${p.publicLabel}`:''}</span>
      </div>
      {p.unavailableReason
        ?<p className="muted" style={{marginBottom:0}}>{p.unavailableReason} Business country: {countryName(businessCountry)}.</p>
        :<>
          {open===p.provider
            ?<div style={{marginTop:14}}>
              {p.fields.map(f=><div key={f.key} style={{marginTop:10}}>
                <label>{f.label}</label>
                <input className="input" type={f.secret?'password':'text'} autoComplete="off"
                  value={creds[f.key]||''} onChange={e=>setCreds(c=>({...c,[f.key]:e.target.value}))}/>
              </div>)}
              <div style={{marginTop:10}}><label>Mode</label>
                <CustomSelect className="input" value={mode} aria-label="Provider mode"
                  onChange={(e:any)=>setMode(e.target.value)}>
                  <option value="live">Live</option><option value="test">Test / sandbox</option>
                </CustomSelect></div>
              <p className="muted">Keys are encrypted on the server and never shown again.
                {p.liveCheckout&&<> Webhook URL for {p.label}: <span style={{wordBreak:'break-all'}}>
                {typeof window!=='undefined'?window.location.origin:''}/api/webhooks/payments/{p.provider}</span></>}</p>
              <div className="row" style={{gap:10}}>
                <button type="button" className="btn" disabled={busy===p.provider}
                  onClick={()=>act(p.provider,'save')}>{busy===p.provider?'Saving…':'Save keys'}</button>
                <button type="button" className="btn secondary" onClick={()=>{setOpen(null);setCreds({})}}>Cancel</button>
              </div>
            </div>
            :<div className="row" style={{gap:10,marginTop:14}}>
              <button type="button" className="btn small" onClick={()=>{setOpen(p.provider);setCreds({})}}>
                {p.hasCredentials?'Update keys':'Connect'}</button>
              {p.hasCredentials&&<button type="button" className="btn danger small"
                disabled={busy===p.provider} onClick={()=>act(p.provider,'disconnect')}>Disconnect</button>}
            </div>}
        </>}
    </section>)}
  </div>;
}
