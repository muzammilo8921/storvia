'use client';
// Markets + Payments settings. Minimal text, white glass + lime (global
// .card/.btn/.input), custom dropdowns anchored below their trigger.
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {CountrySelect,CurrencySelect} from './country-select';
import {COUNTRIES,PROVIDER_META,ALL_PROVIDERS,countryName,currencyExponent,isValidExchangeRate,
  providersForBusinessCountry,providerUnavailableReason,type Market,type ProviderId} from '@/lib/markets';

const card:React.CSSProperties={marginTop:20,transition:'box-shadow .2s'};
const greyed:React.CSSProperties={opacity:.5};

export function MarketsSettings({slug,businessCountry:biz0,markets:markets0,connected,bankReady}:{
  slug:string;businessCountry:string;markets:Market[];connected:ProviderId[];bankReady:boolean}){
  const router=useRouter();
  const [biz,setBiz]=useState(biz0);
  const [markets,setMarkets]=useState<Market[]>(markets0);
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  const [snap,setSnap]=useState(()=>JSON.stringify({biz:biz0,markets:markets0}));
  const dirty=JSON.stringify({biz,markets})!==snap;
  useEffect(()=>{if(!dirty)return;const w=(e:BeforeUnloadEvent)=>e.preventDefault();
    window.addEventListener('beforeunload',w);return()=>window.removeEventListener('beforeunload',w)},[dirty]);
  const eligible=providersForBusinessCountry(biz);
  const patch=(i:number,p:Partial<Market>)=>setMarkets(ms=>ms.map((m,k)=>k===i?{...m,...p}:m));
  const major=(m:Market,minor:number|null)=>minor==null?'':String(minor/10**currencyExponent(m.currency));
  const toMinor=(m:Market,v:string)=>v.trim()===''?null:Math.round(Math.max(0,Number(v)||0)*10**currencyExponent(m.currency));

  function addMarket(){
    const used=new Set(markets.map(m=>m.country));
    const next=['AE','SA','GB','US','PK'].map(code=>COUNTRIES.find(c=>c.code===code)).find(c=>c&&!used.has(c.code))||COUNTRIES.find(c=>!used.has(c.code))||COUNTRIES[0];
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
      if(r.ok){setMarkets(d.markets);setSnap(JSON.stringify({biz,markets:d.markets}));setMsg('Saved — markets are live at checkout.');router.refresh();}
      else setErr(humanError({status:r.status,server:d.error}));
    }catch{setErr(NETWORK_ERROR())}
    setBusy(false);
  }
  return <div>
    {msg&&<div className="success" style={{}}>{msg}</div>}
    {err&&<div className="error" style={{}} role="alert">{err}</div>}
    <section className="card" style={card}>
      <h3 style={{marginTop:0}}>Business country</h3>
      <div style={{maxWidth:360}}>
        <CountrySelect value={biz} ariaLabel="Business country" onChange={setBiz}/>
      </div>
      {biz==='PK'&&<p className="muted" style={{marginBottom:0}}>Stripe isn't available for businesses in Pakistan. Safepay and PayFast are live at checkout; JazzCash/Easypaisa/Raast appear on their hosted pages.</p>}
    </section>
    {markets.map((m,i)=><section className="card" style={card} key={i}>
      <div className="row between" style={{flexWrap:'wrap',gap:10}}>
        <h3 style={{margin:0,display:'flex',alignItems:'center',gap:8}}><img src={`https://flagcdn.com/w40/${m.country.toLowerCase()}.png`} alt="" width={22} height={16} style={{borderRadius:3,objectFit:'cover'}}/> {countryName(m.country)} · {m.currency}{m.isDefault?' · Default':''}</h3>
        <div className="row" style={{gap:8}}>
          {!m.isDefault&&<button type="button" className="btn secondary small"
            onClick={()=>setMarkets(ms=>ms.map((x,k)=>({...x,isDefault:k===i})))}>Make default</button>}
          {markets.length>1&&<button type="button" className="btn danger small"
            onClick={()=>setMarkets(ms=>ms.filter((_,k)=>k!==i).map((x,k,arr)=>({...x,isDefault:x.isDefault||(k===0&&!arr.some(y=>y.isDefault))})))}>Remove</button>}
        </div>
      </div>
      <div className="form-grid" style={{marginTop:14}}>
        <div><label>Country</label>
          <CountrySelect value={m.country} ariaLabel="Market country"
            disabledValues={markets.filter(x=>x.country!==m.country).map(x=>x.country)}
            onChange={v=>{const c=COUNTRIES.find(x=>x.code===v);
              patch(i,{country:v,currency:c?.currency||m.currency});}}/></div>
        <div><label>Currency</label>
          <CurrencySelect value={m.currency} onChange={v=>patch(i,{currency:v})}/></div>
        <div><label>Shipping fee ({m.currency})</label>
          <input className="input" type="number" min={0} value={major(m,m.shippingFeeMinor)}
            onChange={e=>patch(i,{shippingFeeMinor:toMinor(m,e.target.value)??0})}/></div>
        <div><label>Free shipping over ({m.currency})</label>
          <input className="input" type="number" min={0} placeholder="Off" value={major(m,m.freeShippingOverMinor)}
            onChange={e=>patch(i,{freeShippingOverMinor:toMinor(m,e.target.value)})}/></div>
        <div><label>Exchange rate (1 base = ? {m.currency})</label>
          <input className="input" type="number" min={0} step="any" value={m.exchangeRate??1}
            aria-invalid={!isValidExchangeRate(m.exchangeRate??1)}
            onChange={e=>patch(i,{exchangeRate:e.target.value.trim()===''?0:Number(e.target.value)})}/>
          {!isValidExchangeRate(m.exchangeRate??1)
            ?<p role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>
              Exchange rate must be above 0 — this market cannot be saved until it is fixed.</p>
            :(m.exchangeRate??1)===1&&m.currency!==(markets.find(x=>x.isDefault)?.currency||m.currency)
            ?<p role="alert" style={{color:'#b45309',fontWeight:700,margin:'6px 0 0',fontSize:13}}>
              Rate is 1 — shoppers in {countryName(m.country)} pay base prices converted 1:1 into {m.currency}. Set the real rate if that is not intended.</p>
            :null}</div>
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
          {ALL_PROVIDERS.filter(p=>PROVIDER_META[p].liveCheckout||m.paymentMethods.includes(p)).map(p=>{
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
        <p className="muted" style={{marginBottom:0}}>Live at checkout in {countryName(biz)}: {eligible.map(p=>PROVIDER_META[p].label).join(', ')}. Other methods are keys-ready in Payments — not offered here until checkout is live. PayFast: PKR only. Safepay: PKR/USD only.</p>
      </div>
    </section>)}
    <div className="row" style={{marginTop:20,gap:12}}>
      <button type="button" className="btn secondary" onClick={addMarket}>Add market</button>
      <button type="button" className="btn" disabled={busy||!dirty||markets.some(m=>!isValidExchangeRate(m.exchangeRate??1))} onClick={save}>{busy?'Saving…':dirty?'Save markets':'Saved ✓'}</button>
      <span role="status" style={{alignSelf:'center',display:'inline-flex',alignItems:'center',gap:7,fontSize:13.5,fontWeight:650}}>
        <span aria-hidden="true" style={{width:9,height:9,borderRadius:99,background:busy||dirty?'#f59e0b':'#22c55e'}}/>
        {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>
    </div>
  </div>;
}

interface ProviderRow{provider:ProviderId;label:string;unavailableReason:string|null;keysUnavailableReason?:string|null;
  liveCheckout:boolean;fields:{key:string;label:string;secret:boolean}[];
  status:string;mode:string;publicLabel:string;hasCredentials:boolean;lastVerifiedAt?:string|null}
export function PaymentsSettings({slug,businessCountry,providers:initial,codEnabled,bankTransferEnabled,bankReady,onlineOffered=[]}:{
  slug:string;businessCountry:string;providers:ProviderRow[];
  codEnabled:boolean;bankTransferEnabled:boolean;bankReady:boolean;
  /** Labels of online methods actually offered at checkout (Markets). */
  onlineOffered?:string[]}){
  const router=useRouter();
  const [providers,setProviders]=useState(initial);
  const [box,setBox]=useState(false);
  const [q,setQ]=useState('');const [showAll,setShowAll]=useState(false);
  const [sel,setSel]=useState<ProviderRow|null>(null);
  const [creds,setCreds]=useState<Record<string,string>>({});const [mode,setMode]=useState<'test'|'live'>('live');
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState('');
  async function act(provider:ProviderId,action:'save'|'disconnect'|'test',force=false){
    if(action==='disconnect'&&!force&&!confirm('Disconnect this payment method?'))return;
    if(busy)return;setBusy(provider);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/payments`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({provider,action,credentials:creds,mode,force})});
      const d=await r.json().catch(()=>({}));
      if(r.ok&&d.ok===false){setErr(d.message||'Test did not pass — nothing was changed.');}
      else if(r.ok){
        setProviders(ps=>ps.map(p=>p.provider===provider
          ?{...p,status:d.status||p.status,mode:d.mode||p.mode,publicLabel:d.publicLabel??p.publicLabel,
            hasCredentials:action!=='disconnect',
            lastVerifiedAt:action==='disconnect'?null:action==='save'?null:(d.lastVerifiedAt??p.lastVerifiedAt??null)}:p));
        setCreds({});setSel(null);setBox(false);
        setMsg(action==='test'?(d.message||'Test done.'):action==='save'
          ?(PROVIDER_META[provider].liveCheckout
            ?`${PROVIDER_META[provider].label} keys saved. Offer it in Markets to show it at checkout${mode==='test'?' (test mode keys never show at checkout)':''}.`
            :`${PROVIDER_META[provider].label} keys saved (keys-ready). Checkout is not live for it yet, so shoppers won't see it.`)
          :`${PROVIDER_META[provider].label} disconnected.`);
        router.refresh();
      }else if(r.status===409&&d.pending&&confirm(d.error)){setBusy('');return act(provider,'disconnect',true);}
      else setErr(humanError({status:r.status,server:d.error,action:'Payment setup',dataSafe:'Your saved payment setup is unchanged.'}));
    }catch{setErr(NETWORK_ERROR('Payment setup'))}
    setBusy('');
  }
  const connected=providers.filter(p=>p.hasCredentials);
  const list=providers.filter(p=>(showAll||!p.keysUnavailableReason)&&p.label.toLowerCase().includes(q.trim().toLowerCase()));
  return <div>
    {msg&&<div className="success">{msg}</div>}
    {err&&<div className="error" role="alert">{err}</div>}
    <section className="card" style={card} aria-label="How customers can pay you">
      <h3 style={{marginTop:0}}>How customers can pay you</h3>
      {([
        {label:'Cash on Delivery',ok:codEnabled,
         state:codEnabled?'On — customers pay cash when the order arrives.':'Off — customers cannot choose cash.',
         action:codEnabled?null:'Turn on',href:`/dashboard/${slug}/settings#settings-payments`},
        {label:'Bank transfer',ok:bankTransferEnabled&&bankReady,
         state:bankTransferEnabled?(bankReady?'On — your bank details show at checkout.':'On, but bank details are missing — customers cannot pay.')
           :'Off — customers cannot pay by bank transfer.',
         action:bankTransferEnabled&&bankReady?null:(bankTransferEnabled?'Add bank details':'Turn on'),
         href:`/dashboard/${slug}/settings#settings-payments`},
        {label:'Online payment',ok:onlineOffered.length>0,
         state:onlineOffered.length?`On — ${onlineOffered.join(', ')} at checkout.`
           :connected.some(p=>p.liveCheckout&&p.mode!=='test')
             ?'Keys saved, but not offered yet — turn it on in Markets so shoppers can use it.'
             :connected.some(p=>p.mode==='test')
               ?'Test keys saved only — shoppers cannot pay online yet. Add live keys.'
               :connected.length
                 ?'Keys saved, but checkout is not live for that method yet — shoppers cannot pay online with it.'
                 :'Not set up — shoppers cannot pay online yet.',
         action:onlineOffered.length?null:(connected.some(p=>p.liveCheckout&&p.mode!=='test')?'Open Markets':'Add online payment'),
         href:connected.some(p=>p.liveCheckout&&p.mode!=='test')&&!onlineOffered.length?`/dashboard/${slug}/settings/markets`:null},
      ] as const).map(r=><div key={r.label} className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.25)'}}>
        <span style={{flex:'1 1 220px',minWidth:0}}><b>{r.ok?'✓':'!'} {r.label}</b><br/>
          <span className="muted" style={{fontSize:13.5}}>{r.state}</span></span>
        {r.action&&(r.href
          ?<a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={r.href}>{r.action}</a>
          :<button type="button" className="btn secondary small" style={{minHeight:44}}
             onClick={()=>{setBox(true);setSel(null);setQ('');}}>{r.action}</button>)}
      </div>)}
      {!codEnabled&&!(bankTransferEnabled&&bankReady)&&!onlineOffered.length&&
        <p role="alert" style={{color:'#991b1b',fontWeight:700,marginBottom:0}}>
          No way to pay is on — shoppers cannot finish checkout. Turn on at least one above.</p>}
      <div className="row between" style={{flexWrap:'wrap',gap:10,marginTop:16,paddingTop:14,borderTop:'1px solid rgba(101,163,13,.25)'}}>
        <h4 style={{margin:0}}>Online methods · {countryName(businessCountry)}</h4>
        {onlineOffered.length>0&&<button type="button" className="btn" onClick={()=>{setBox(true);setSel(null);setQ('');}}>＋ Add another method</button>}
      </div>
      <p className="muted">Live at checkout: Safepay, PayFast, Stripe (where available), COD, bank transfer. Others are keys-ready — save keys now, shoppers see them only when checkout goes live.</p>
      <div style={{display:'grid',gap:8}}>
        {connected.map(p=><div key={p.provider} className="row between" style={{flexWrap:'wrap',gap:8}}>
          <span><b>{p.label}</b> <span className="muted">{p.lastVerifiedAt?`Connected · verified ${new Date(p.lastVerifiedAt).toLocaleDateString()}`:p.mode==='test'?'Set · Not tested — test keys, not at checkout':p.liveCheckout?'Set · Not tested — offer in Markets, first verified payment proves it':'Set · Not tested — checkout not live yet'}</span></span>
          <span className="row" style={{gap:8}}>
            <button type="button" className="btn secondary small" onClick={()=>{setSel(p);setBox(true);setCreds({});setMode(p.mode==='test'?'test':'live');}}>Update keys</button>
            <button type="button" className="btn secondary small" disabled={busy===p.provider} onClick={()=>act(p.provider,'test')}>Test</button>
            <button type="button" className="btn danger small" disabled={busy===p.provider} onClick={()=>act(p.provider,'disconnect')}>Disconnect</button>
          </span></div>)}
        {!connected.length&&<p className="muted" style={{margin:0}}>No online method yet.</p>}
      </div>
    </section>

    {box&&<div role="dialog" aria-modal="true" aria-label="Add payment method"
      style={{position:'fixed',inset:0,zIndex:80,background:'rgba(20,30,20,.45)',backdropFilter:'blur(6px)',
        display:'flex',alignItems:'center',justifyContent:'center',padding:16}}
      onClick={()=>setBox(false)}>
      <div className="card" style={{width:'min(860px,100%)',maxHeight:'88vh',overflowY:'auto',overflowX:'clip',margin:0}}
        onClick={e=>e.stopPropagation()}>
        {!sel?<>
          <div className="row between" style={{flexWrap:'wrap',gap:10}}>
            <h3 style={{margin:0}}>Add payment method</h3>
            <button type="button" className="btn secondary small" onClick={()=>setBox(false)}>Close</button>
          </div>
          <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:12}}>
            <input className="input" style={{flex:'1 1 240px'}} placeholder="Search payment methods…"
              value={q} onChange={e=>setQ(e.target.value)} aria-label="Search payment methods"/>
            <button type="button" className={showAll?'btn small':'btn secondary small'}
              onClick={()=>setShowAll(v=>!v)}>{showAll?'Showing all countries':'Showing '+countryName(businessCountry)+' only'}</button>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(190px,100%),1fr))',gap:10,marginTop:14}}>
            {list.map(p=><button key={p.provider} type="button" disabled={!!p.keysUnavailableReason}
              onClick={()=>{setSel(p);setCreds({});setMode(p.mode==='test'?'test':'live');}}
              style={{textAlign:'left',padding:'14px 16px',borderRadius:16,cursor:p.keysUnavailableReason?'not-allowed':'pointer',
                border:'1px solid rgba(163,230,53,.9)',background:'rgba(255,255,255,.75)',opacity:p.keysUnavailableReason?.45:1}}>
              <b>{p.label}</b><br/>
              <span className="muted" style={{fontSize:12}}>{p.keysUnavailableReason?p.keysUnavailableReason:p.hasCredentials?(p.liveCheckout?'Keys saved · update':'Keys saved · checkout not live yet'):p.liveCheckout?'Live at checkout · add keys':'Keys ready · checkout not live yet'}</span>
            </button>)}
          </div>
          {!list.length&&<p className="muted">No method matches.</p>}
        </>:<>
          <div className="row between" style={{flexWrap:'wrap',gap:10}}>
            <h3 style={{margin:0}}>Connect {sel.label}</h3>
            <button type="button" className="btn secondary small" onClick={()=>setSel(null)}>← All methods</button>
          </div>
          {sel.fields.map(f=><div key={f.key} style={{marginTop:10}}>
            <label>{f.label}</label>
            <input className="input" type={f.secret?'password':'text'} autoComplete="off"
              placeholder={sel.hasCredentials?'Saved — leave blank to keep':''} value={creds[f.key]||''} onChange={e=>setCreds(c=>({...c,[f.key]:e.target.value}))}/>
          </div>)}
          <div style={{marginTop:10}}><label>Mode</label>
            <CustomSelect className="input" value={mode} aria-label="Provider mode"
              onChange={(e:any)=>setMode(e.target.value)}>
              <option value="live">Live</option><option value="test">Test / sandbox</option>
            </CustomSelect></div>
          <p className="muted">Keys encrypted, never shown again.
            {sel.liveCheckout?<> Offer it in Markets after saving. Test keys never show at checkout. Payment updates address — paste this in the provider if it asks for one: <span style={{wordBreak:'break-all'}}>{typeof window!=='undefined'?window.location.origin:''}/api/webhooks/payments/{sel.provider}</span></>
            :['applepay','googlepay','samsungpay','pix','upi','ideal','bancontact','blik','twint','vipps','swish','mobilepay','mbway','bizum','oxxo','boleto'].includes(sel.provider)
            ?' Keys-ready only: this is usually switched on inside a gateway (e.g. Stripe/Adyen), not connected directly. Checkout is not live for it yet, so it will not appear in Markets or at checkout.'
            :' Keys-ready only: checkout is not live for this provider yet, so it will not appear in Markets or at checkout.'}</p>
          <div className="row" style={{gap:10}}>
            <button type="button" className="btn" disabled={busy===sel.provider}
              onClick={()=>act(sel.provider,'save')}>{busy===sel.provider?'Saving…':'Save keys'}</button>
            <button type="button" className="btn secondary" onClick={()=>setBox(false)}>Cancel</button>
          </div>
        </>}
      </div>
    </div>}
  </div>;
}
