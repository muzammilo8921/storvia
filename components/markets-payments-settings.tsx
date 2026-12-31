'use client';
// Markets + Payments settings. Minimal text, white glass + lime (global
// .card/.btn/.input), custom dropdowns anchored below their trigger.
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
import {matchPanelSearch} from './panel-search';
import {useConfirm} from './modal-drawer';
import {CountrySelect,CurrencySelect} from './country-select';
import {COUNTRIES,PROVIDER_META,ALL_PROVIDERS,countryName,currencyExponent,isValidExchangeRate,
  providersForBusinessCountry,providerUnavailableReason,type Market,type ProviderId} from '@/lib/markets';
import {panelDate} from './panel-date';

const card:React.CSSProperties={marginTop:20,transition:'box-shadow .2s'};
// Corrupt market rows (null, object country/ETA, string methods/fees)
// crashed Markets or read NaN as truth; normalize props + echoes alike.
const fin=(v:any,d=0)=>Number.isFinite(Number(v))?Number(v):d;
function normMarkets(raw:any):Market[]{
 return (Array.isArray(raw)?raw:[]).filter((m:any)=>m&&typeof m==='object'&&typeof m.country==='string'&&m.country)
  .map((m:any)=>({country:m.country,currency:typeof m.currency==='string'&&m.currency?m.currency:'PKR',
   shippingFeeMinor:Math.max(0,fin(m.shippingFeeMinor)),
   freeShippingOverMinor:m.freeShippingOverMinor==null?null:Math.max(0,fin(m.freeShippingOverMinor)),
   codEnabled:m.codEnabled===true,
   deliveryEstimate:typeof m.deliveryEstimate==='string'?m.deliveryEstimate:'',
   paymentMethods:(Array.isArray(m.paymentMethods)?m.paymentMethods:[]).filter((x:any)=>ALL_PROVIDERS.includes(x)),
   isDefault:m.isDefault===true,exchangeRate:isValidExchangeRate(m.exchangeRate)?m.exchangeRate:1,
   taxPercent:m.taxPercent==null||!Number.isFinite(Number(m.taxPercent))?null:Math.min(100,Math.max(0,Number(m.taxPercent))),
   taxInclusive:typeof m.taxInclusive==='boolean'?m.taxInclusive:null,active:m.active!==false}));}
const greyed:React.CSSProperties={opacity:.5};
// Clearing shipping fee / exchange rate snapped to 0 (FREE shipping /
// "must be above 0") mid-retype (next88 probe). Raw text is kept; the
// parsed value still emits on every keystroke (blank fee = free, as
// the warning says; blank fx = invalid until typed, Save stays off).
function RawNum({id,value,onText,step,invalid}:{id:string;value:string;onText:(v:string)=>void;step?:string;invalid?:boolean}){
 const [text,setText]=useState(value);
 useEffect(()=>{ if(text.trim()!==''&&Number(text)!==Number(value)) setText(value); },[value]); // eslint-disable-line
 return <input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} step={step} inputMode="decimal" id={id} value={text}
  aria-invalid={invalid||undefined}
  onChange={e=>{setText(e.target.value);onText(e.target.value);}}/>;
}

export function MarketsSettings({slug,businessCountry:bizRaw,markets:marketsRaw,connected:connectedRaw,bankReady}:{
  slug:string;businessCountry:string;markets:Market[];connected:ProviderId[];bankReady:boolean}){
  const router=useRouter();const confirmDialog=useConfirm();
  const biz0=typeof bizRaw==='string'&&bizRaw?bizRaw:'PK';
  const markets0=normMarkets(marketsRaw);
  const connected=(Array.isArray(connectedRaw)?connectedRaw:[]).filter((x:any)=>ALL_PROVIDERS.includes(x));
  const [biz,setBiz]=useState(biz0);
  const [markets,setMarkets]=useState<Market[]>(markets0);
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
  const [snap,setSnap]=useState(()=>JSON.stringify({biz:biz0,markets:markets0}));
  const dirty=JSON.stringify({biz,markets})!==snap;
  const curRef=useRef('');curRef.current=JSON.stringify({biz,markets});
  const lockRef=useRef(false);
  useUnsavedGuard(dirty,'market settings');
  useEffect(()=>{if(dirty)setMsg('')},[dirty]); // stale "live" banner over unsaved edits
  const eligible=providersForBusinessCountry(biz);
  const patch=(i:number,p:Partial<Market>)=>{setErr('');setMarkets(ms=>ms.map((m,k)=>k===i?{...m,...p}:m))};
  const major=(m:Market,minor:number|null)=>minor==null?'':String(minor/10**currencyExponent(m.currency));
  // Changing currency must keep the numbers the seller typed (500 stays
  // 500), not reinterpret minor units (500 PKR became 50000 JPY).
  const rescale=(m:Market,cur:string)=>{const f=10**(currencyExponent(cur)-currencyExponent(m.currency));
    return {currency:cur,shippingFeeMinor:Math.round(m.shippingFeeMinor*f),
      freeShippingOverMinor:m.freeShippingOverMinor==null?null:Math.round(m.freeShippingOverMinor*f)};};
  // Why a picked method cannot actually take money right now (same rules
  // as the method buttons below — one definition, no drift).
  const methodUnusable=(m:Market,p:ProviderId)=>providerUnavailableReason(p,biz)
    ||(PROVIDER_META[p].kind==='online'&&!connected.includes(p)?'Connect in Payments first.':null)
    ||(p==='bank_transfer'&&!bankReady?'Add bank details in Settings → Payments.':null)
    ||(p==='cod'&&!m.codEnabled?'COD is off above.':null);
  // Per-market problems, rendered next to their field (ETA input /
  // payment-method group), never as a pile after every card.
  const perMarket=markets.map(m=>{
    if(m.active===false)return{eta:'',pay:'',payWarn:''};
    const unusable=m.paymentMethods.filter(p=>methodUnusable(m,p));
    const usable=m.paymentMethods.filter(p=>!methodUnusable(m,p));
    return{
      eta:m.deliveryEstimate.trim()?''
        :`${countryName(m.country)} delivery estimate is blank — shoppers see no delivery time. Write one, e.g. “3-5 business days”, to save.`,
      pay:!m.paymentMethods.length
        ?`${countryName(m.country)} is active but has no payment method — shoppers there cannot pay. Pick one or turn Active off to save.`
        :!usable.length
        ?`${countryName(m.country)} is active but its only payment method${unusable.length===1?'':'s'} can't take money yet (${unusable.map(p=>`${PROVIDER_META[p].label}: ${methodUnusable(m,p)}`).join(' ')}) Shoppers there cannot pay — fix that, pick another method, or turn Active off to save.`
        :'',
      payWarn:usable.length&&unusable.length
        ?`Not usable yet in ${countryName(m.country)}: ${unusable.map(p=>`${PROVIDER_META[p].label} (${methodUnusable(m,p)})`).join(' · ')} Shoppers only see the usable method${usable.length===1?'':'s'}.`
        :'',
    };
  });
  const marketProblems=perMarket.flatMap(x=>[x.eta,x.pay].filter(Boolean));
  const toMinor=(m:Market,v:string)=>v.trim()===''?null:Math.round(Math.max(0,Number(v)||0)*10**currencyExponent(m.currency));

  function addMarket(){
    const used=new Set(markets.map(m=>m.country));
    const next=['AE','SA','GB','US','PK'].map(code=>COUNTRIES.find(c=>c.code===code)).find(c=>c&&!used.has(c.code))||COUNTRIES.find(c=>!used.has(c.code))||COUNTRIES[0];
    setMarkets(ms=>[...ms,{country:next.code,currency:next.currency,shippingFeeMinor:0,
      freeShippingOverMinor:null,codEnabled:false,deliveryEstimate:'7-14 business days',
      paymentMethods:['bank_transfer'],isDefault:false,exchangeRate:1,taxPercent:null,taxInclusive:null,active:true}]);
  }
  async function save(){
    if(lockRef.current)return;lockRef.current=true;const sentSnap=curRef.current;
    setBusy(true);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/markets`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({businessCountry:biz,markets})});
      const d=await r.json().catch(()=>({}));
      // Snapshot the server's canonical values (business country is
      // normalised server-side) so "Saved" never hides a difference.
      // ok:"false"/empty-200 read "Markets are live at checkout."
      // and cleared dirty (next67 probe); API returns ok:true + echo.
      // Echo identity (next77): a ghost echo (another country/market)
      // was adopted wholesale under "live at checkout", eating the
      // typed markets. The echo must equal what was sent (method
      // order aside — the server dedupes/syncs COD).
      const canon=(ms:Market[])=>JSON.stringify(normMarkets(ms).map(m=>({...m,
        paymentMethods:[...m.paymentMethods].sort()})));
      const echoOk=r.ok&&d.ok===true&&d.businessCountry===biz&&Array.isArray(d.markets)
        &&canon(d.markets)===canon(markets);
      if(echoOk){const savedBiz=d.businessCountry;const savedMarkets=normMarkets(d.markets);
        setSnap(JSON.stringify({biz:savedBiz,markets:savedMarkets}));
        // Edits typed during the save stay + stay dirty, never eaten
        // by the sent snapshot under a "live at checkout" banner.
        if(curRef.current===sentSnap){setBiz(savedBiz);setMarkets(savedMarkets);setMsg('Markets are live at checkout.')}
        else setMsg('Saved — your newer edits are not saved yet. Tap Save again.');
        router.refresh();}
      else setErr(r.ok?'That save could not be confirmed — your edits are still here and not saved yet. Tap Save markets again.':humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined}));
    }catch{setErr(NETWORK_ERROR())}
    lockRef.current=false;setBusy(false);
  }
  return <div>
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
          {!m.isDefault&&<button type="button" className="btn secondary small" style={{minHeight:44}}
            onClick={()=>setMarkets(ms=>ms.map((x,k)=>({...x,isDefault:k===i})))}>Make default</button>}
          {markets.length>1&&<button type="button" className="btn danger small" style={{minHeight:44}}
            onClick={async()=>{if(lockRef.current)return;lockRef.current=true;
              try{if(await confirmDialog({title:`Remove ${countryName(m.country)} market?`,danger:true,
              description:'Shoppers there can no longer check out in this market after you save. Nothing changes until you tap Save markets — leave without saving to undo.',
              confirmLabel:'Remove market',cancelLabel:'Keep market'}))
              // By country, not row index: a queued 2nd confirm used to
              // delete whichever market slid into this row.
              setMarkets(ms=>ms.filter(x=>x.country!==m.country).map((x,k,arr)=>({...x,isDefault:x.isDefault||(k===0&&!arr.some(y=>y.isDefault))})));}
              finally{lockRef.current=false}}}>Remove</button>}
        </div>
      </div>
      <div className="form-grid" style={{marginTop:14}}>
        <div><label htmlFor={`mkt-${i}-country`}>Country</label>
          <CountrySelect id={`mkt-${i}-country`} value={m.country} ariaLabel="Market country"
            disabledValues={markets.filter(x=>x.country!==m.country).map(x=>x.country)}
            onChange={v=>{const c=COUNTRIES.find(x=>x.code===v);
              patch(i,{country:v,...rescale(m,c?.currency||m.currency)});}}/></div>
        <div><label htmlFor={`mkt-${i}-currency`}>Currency</label>
          <CurrencySelect id={`mkt-${i}-currency`} ariaLabel="Market currency" value={m.currency} onChange={v=>patch(i,rescale(m,v))}/></div>
        <div><label htmlFor={`mkt-${i}-ship`}>Shipping fee ({m.currency})</label>
          <RawNum id={`mkt-${i}-ship`} value={major(m,m.shippingFeeMinor)}
            onText={v=>patch(i,{shippingFeeMinor:toMinor(m,v)??0})}/>
          {m.shippingFeeMinor===0&&<p role="status" style={{color:'#b45309',fontWeight:700,margin:'6px 0 0',fontSize:13}}>FREE shipping in {countryName(m.country)} — blank or 0 means shoppers pay no shipping here.</p>}</div>
        <div><label htmlFor={`mkt-${i}-free`}>Free shipping over ({m.currency})</label>
          <input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} placeholder="Off" id={`mkt-${i}-free`} value={major(m,m.freeShippingOverMinor)}
            onChange={e=>patch(i,{freeShippingOverMinor:toMinor(m,e.target.value)})}/>
          {m.freeShippingOverMinor===0&&<p role="alert" style={{color:'#b45309',fontWeight:700,margin:'6px 0 0',fontSize:13}}>0 means every order ships free here. Leave blank for off, or set the amount orders must reach.</p>}</div>
        <div><label htmlFor={`mkt-${i}-fx`}>Exchange rate (1 base = ? {m.currency})</label>
          <RawNum id={`mkt-${i}-fx`} step="any" value={String(m.exchangeRate??1)}
            invalid={!isValidExchangeRate(m.exchangeRate??1)}
            onText={v=>patch(i,{exchangeRate:v.trim()===''?0:Number(v)})}/>
          {!isValidExchangeRate(m.exchangeRate??1)
            ?<p role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>
              Exchange rate must be above 0 — this market cannot be saved until it is fixed.</p>
            :(m.exchangeRate??1)===1&&m.currency!==(markets.find(x=>x.isDefault)?.currency||m.currency)
            ?<p role="alert" style={{color:'#b45309',fontWeight:700,margin:'6px 0 0',fontSize:13}}>
              Rate is 1 — shoppers in {countryName(m.country)} pay base prices converted 1:1 into {m.currency}. Set the real rate if that is not intended.</p>
            :null}</div>
        <div><label htmlFor={`mkt-${i}-tax`}>Tax % (blank = store tax)</label>
          <input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} max={100} placeholder="Store tax"
            id={`mkt-${i}-tax`} value={m.taxPercent==null?'':m.taxPercent}
            onChange={e=>patch(i,{taxPercent:e.target.value.trim()===''?null:Math.min(100,Math.max(0,Number(e.target.value)||0))})}/></div>
        <div><label htmlFor={`mkt-${i}-taxincl`}>Prices include tax?</label>
          <CustomSelect id={`mkt-${i}-taxincl`} className="input" aria-label="Tax included in prices"
            value={m.taxInclusive==null?'store':m.taxInclusive?'included':'added'}
            onChange={(e:any)=>patch(i,{taxInclusive:e.target.value==='store'?null:e.target.value==='included'})}>
            <option value="store">Store tax setting</option>
            <option value="included">Included in price</option>
            <option value="added">Added at checkout</option>
          </CustomSelect></div>
        <div><label htmlFor={`mkt-${i}-eta`}>Delivery estimate</label>
          <input className="input" maxLength={80} id={`mkt-${i}-eta`} value={m.deliveryEstimate}
            aria-invalid={!!perMarket[i].eta} aria-describedby={perMarket[i].eta?`mkt-${i}-eta-err`:undefined}
            onChange={e=>patch(i,{deliveryEstimate:e.target.value})}/>
          {perMarket[i].eta&&<p id={`mkt-${i}-eta-err`} role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{perMarket[i].eta}</p>}</div>
      </div>
      <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:8,minHeight:44}}>
        <input type="checkbox" checked={m.active!==false} style={{width:20,height:20}}
          onChange={e=>patch(i,{active:e.target.checked})}/><b>Active</b></label>
      <label style={{display:'flex',gap:10,alignItems:'center',cursor:'pointer',marginTop:0,minHeight:44}}>
        <input type="checkbox" checked={m.codEnabled} style={{width:20,height:20}}
          onChange={e=>patch(i,{codEnabled:e.target.checked,
            paymentMethods:e.target.checked?[...new Set([...m.paymentMethods,'cod' as ProviderId])]:m.paymentMethods.filter(x=>x!=='cod')})}/>
        <b>Cash on Delivery</b></label>
      <div style={{marginTop:14}}><b>Payment methods</b>
        <div className="row" role="group" aria-label={`Payment methods for ${countryName(m.country)}`}
          aria-describedby={perMarket[i].pay?`mkt-${i}-pay-err`:perMarket[i].payWarn?`mkt-${i}-pay-warn`:undefined}
          style={{gap:8,flexWrap:'wrap',marginTop:8}}>
          {ALL_PROVIDERS.filter(p=>PROVIDER_META[p].liveCheckout||m.paymentMethods.includes(p)).map(p=>{
            const on=m.paymentMethods.includes(p);
            const reason=methodUnusable(m,p);
            const disabled=!!reason&&!on;
            return <button key={p} type="button" disabled={disabled} aria-pressed={on}
              title={reason||undefined}
              className={on?'btn small':'btn secondary small'} style={{minHeight:44,textAlign:'left',...(disabled?greyed:{})}}
              onClick={()=>patch(i,{paymentMethods:on?m.paymentMethods.filter(x=>x!==p):[...m.paymentMethods,p],
                ...(p==='cod'?{codEnabled:!on}:{})})}>
              {PROVIDER_META[p].label}{disabled&&reason?<span style={{display:'block',fontSize:13,fontWeight:600}}>{reason}</span>:null}</button>;
          })}
        </div>
        {perMarket[i].pay&&<p id={`mkt-${i}-pay-err`} role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'8px 0 0',fontSize:13}}>{perMarket[i].pay}</p>}
        {perMarket[i].payWarn&&<p id={`mkt-${i}-pay-warn`} role="status" style={{color:'#b45309',fontWeight:700,margin:'8px 0 0',fontSize:13}}>{perMarket[i].payWarn}</p>}
        <p className="muted" style={{marginBottom:0}}>Live at checkout in {countryName(biz)}: {eligible.map(p=>PROVIDER_META[p].label).join(', ')}. Other methods are keys-ready in Payments — not offered here until checkout is live. PayFast: PKR only. Safepay: PKR/USD only.</p>
      </div>
    </section>)}
    {msg&&<div className="success" role="status" style={{marginTop:20}}>{msg}</div>}
    {err&&<div className="error" role="alert" style={{marginTop:20}}>{err}</div>}
    <div className={`row${dirty||busy?' set-savebar':''}`} style={{marginTop:20,gap:12,flexWrap:'wrap',alignItems:'center',padding:'10px 14px',borderRadius:16,background:'rgba(255,255,255,.92)',border:'1px solid rgba(132,204,22,.45)',boxShadow:'0 12px 30px rgba(80,110,40,.16)',backdropFilter:'blur(10px)'}}>
      <button type="button" className="btn secondary" style={{minHeight:48}} onClick={addMarket}>Add market</button>
      <button type="button" className="btn" style={{minHeight:48}} disabled={busy||!dirty||marketProblems.length>0||markets.some(m=>!isValidExchangeRate(m.exchangeRate??1))} onClick={save}>{busy?'Saving…':'Save markets'}</button>
      <SaveStatus busy={busy} dirty={dirty}/>
    </div>
  </div>;
}

interface ProviderRow{provider:ProviderId;label:string;unavailableReason:string|null;keysUnavailableReason?:string|null;
  liveCheckout:boolean;fields:{key:string;label:string;secret:boolean}[];
  status:string;mode:string;publicLabel:string;hasCredentials:boolean;lastVerifiedAt?:string|null}
export type CodBank={codEnabled:boolean;codFee:number;codMinOrder:number;codMaxOrder:number;
  codInstructions:string;bankTransferEnabled:boolean;bankDetails:string;currency:string};
export function PaymentsSettings({slug,businessCountry:bizRaw,providers:initialRaw,codBank:codRaw,onlineOffered:onlineRaw=[]}:{
  slug:string;businessCountry:string;providers:ProviderRow[];codBank:CodBank;
  /** Labels of online methods actually offered at checkout (Markets). */
  onlineOffered?:string[]}){
  const router=useRouter();const confirmDialog=useConfirm();
  // Corrupt provider/cod rows (null, object label/bank details, bad
  // date, string fee) crashed Payments (next67 probe).
  const businessCountry=typeof bizRaw==='string'&&bizRaw?bizRaw:'PK';
  const onlineOffered=(Array.isArray(onlineRaw)?onlineRaw:[]).filter((x:any)=>typeof x==='string');
  const initial:ProviderRow[]=(Array.isArray(initialRaw)?initialRaw:[])
   .filter((x:any)=>x&&typeof x==='object'&&ALL_PROVIDERS.includes(x.provider)&&typeof x.label==='string')
   .map((x:any)=>({provider:x.provider,label:x.label,
    unavailableReason:typeof x.unavailableReason==='string'?x.unavailableReason:null,
    keysUnavailableReason:typeof x.keysUnavailableReason==='string'?x.keysUnavailableReason:null,
    liveCheckout:x.liveCheckout===true,
    fields:(Array.isArray(x.fields)?x.fields:[]).filter((f:any)=>f&&typeof f.key==='string'&&typeof f.label==='string')
     .map((f:any)=>({key:f.key,label:f.label,secret:f.secret===true})),
    status:typeof x.status==='string'?x.status:'',mode:typeof x.mode==='string'?x.mode:'live',
    publicLabel:typeof x.publicLabel==='string'?x.publicLabel:x.label,hasCredentials:x.hasCredentials===true,
    lastVerifiedAt:typeof x.lastVerifiedAt==='string'&&!Number.isNaN(Date.parse(x.lastVerifiedAt))?x.lastVerifiedAt:null}));
  const codBank:CodBank={codEnabled:(codRaw as any)?.codEnabled===true,
   codFee:Math.max(0,fin((codRaw as any)?.codFee)),codMinOrder:Math.max(0,fin((codRaw as any)?.codMinOrder)),
   codMaxOrder:Math.max(0,fin((codRaw as any)?.codMaxOrder)),
   codInstructions:typeof (codRaw as any)?.codInstructions==='string'?(codRaw as any).codInstructions:'',
   bankTransferEnabled:(codRaw as any)?.bankTransferEnabled===true,
   bankDetails:typeof (codRaw as any)?.bankDetails==='string'?(codRaw as any).bankDetails:'',
   currency:typeof (codRaw as any)?.currency==='string'&&(codRaw as any).currency?(codRaw as any).currency:'PKR'};
  const [providers,setProviders]=useState(initial);
  const [box,setBox]=useState(false);
  const [q,setQ]=useState('');const [showAll,setShowAll]=useState(false);
  const [sel,setSel]=useState<ProviderRow|null>(null);
  const [creds,setCreds]=useState<Record<string,string>>({});const [mode,setMode]=useState<'test'|'live'>('live');
  const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState('');
  const [msgAt,setMsgAt]=useState('online'); // 'cod' | provider id | 'online'
  const [addrCopied,setAddrCopied]=useState(false);const [addrShown,setAddrShown]=useState(false);
  // COD + bank transfer: ONE home, here in Payments (was duplicated in General).
  const [cb,setCb]=useState<CodBank>(codBank);
  // dec31-next123: bank-destination change needs the seller's password
  // (settings-section gate). Never in cb/snapshot; cleared after a save.
  const [cbPassword,setCbPassword]=useState('');
  const [cbPwNeeded,setCbPwNeeded]=useState(false); // server 401 (incl. other-tab race)
  // dec31-next124: provider key save/replace + disconnect need the
  // seller's password (payments route gate). Never in cb/snapshot;
  // cleared after every attempt and when the dialog/row closes.
  const [keysPassword,setKeysPassword]=useState('');
  const [discFor,setDiscFor]=useState<ProviderId|null>(null);
  const [discPassword,setDiscPassword]=useState('');
  const [cbSnap,setCbSnap]=useState(()=>JSON.stringify(codBank));
  const boxRef=useRef<HTMLDivElement>(null);const returnFocus=useRef<Element|null>(null);
  // Typed keys never linger after the dialog closes, whichever way it closes.
  const closeBox=()=>{setBox(false);setSel(null);setCreds({});setKeysPassword('');setAddrCopied(false);setAddrShown(false);};
  const credsRef=useRef(creds);credsRef.current=creds;
  const cbRef=useRef(cb);cbRef.current=cb;
  const lockRef=useRef(false);
  const keysTyped=()=>Object.values(credsRef.current).some(v=>String(v||'').trim());
  const requestClose=async()=>{if(lockRef.current)return;lockRef.current=true;
    try{if(keysTyped()&&!(await confirmDialog({title:'Discard typed keys?',danger:true,
    description:'The keys you typed have not been saved. Closing discards them — your saved payment setup is unchanged.',
    confirmLabel:'Discard keys',cancelLabel:'Keep typing'})))return;closeBox();}
    finally{lockRef.current=false}};
  const requestBack=async()=>{if(lockRef.current)return;lockRef.current=true;
    try{if(keysTyped()&&!(await confirmDialog({title:'Discard typed keys?',danger:true,
    description:'The keys you typed have not been saved. Going back discards them — your saved payment setup is unchanged.',
    confirmLabel:'Discard keys',cancelLabel:'Keep typing'})))return;setSel(null);setCreds({});setKeysPassword('');}
    finally{lockRef.current=false}};
  useEffect(()=>{ // Add-method dialog: Esc closes, Tab stays inside, focus returns.
    if(!box)return;returnFocus.current=document.activeElement;
    const t=setTimeout(()=>(boxRef.current?.querySelector<HTMLElement>('input:not([disabled])')||boxRef.current?.querySelector<HTMLElement>('button:not([disabled])'))?.focus(),30);
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();requestClose();return;}
      if(e.key!=='Tab'||!boxRef.current)return;
      const els=[...boxRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')]
        .filter(el=>el.getClientRects().length>0);
      if(!els.length)return;const first=els[0],last=els[els.length-1];
      if(!boxRef.current.contains(document.activeElement)){e.preventDefault();(e.shiftKey?last:first).focus();}
      else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',onKey,true);
    return ()=>{clearTimeout(t);document.removeEventListener('keydown',onKey,true);
      const r=returnFocus.current as HTMLElement|null;if(r&&document.contains(r))r.focus?.();};
  },[box]);
  const cbDirty=JSON.stringify(cb)!==cbSnap;
  useUnsavedGuard(cbDirty,'payment settings');
  // Summary = SAVED state (snapshot), never unsaved toggles: flipping COD
  // off must not claim shoppers already cannot pay before Save is tapped.
  const savedCb:CodBank=JSON.parse(cbSnap);
  const codEnabled=savedCb.codEnabled,bankTransferEnabled=savedCb.bankTransferEnabled;
  const bankReady=!!savedCb.bankDetails.trim();
  // Mirrors lib/payment-destination-reauth vs the SAVED snapshot:
  // changed/cleared details or switching bank on need the password;
  // COD-only, unchanged-bank and bank-off saves do not.
  const bankDestChanged=cb.bankDetails.slice(0,2000)!==savedCb.bankDetails.slice(0,2000)
    ||(cb.bankTransferEnabled&&!savedCb.bankTransferEnabled);
  const bankPwShown=bankDestChanged||cbPwNeeded;
  useEffect(()=>{if(!bankPwShown)setCbPassword('')},[bankPwShown]); // reverting the edit drops the typed password
  const setCbField=(k:keyof CodBank,v:any)=>{if(msgAt==='cod'){setMsg('');setErr('')}setCb(p=>({...p,[k]:v}));};
  const cbNeg=[['COD fee',cb.codFee],['COD minimum',cb.codMinOrder],['COD maximum',cb.codMaxOrder]]
    .filter(([,v])=>Number(v)<0).map(([n])=>n);
  const cbBankBlank=cb.bankTransferEnabled&&!cb.bankDetails.trim();
  const cbInvalid=cbNeg.length>0||cbBankBlank||(Number(cb.codMinOrder)>0&&Number(cb.codMaxOrder)>0&&Number(cb.codMinOrder)>Number(cb.codMaxOrder));
  async function saveCodBank(){
    if(lockRef.current||cbInvalid)return;lockRef.current=true;const sentCb=JSON.stringify(cb);
    setBusy('codbank');setMsgAt('cod');setMsg('');setErr('');
    try{
      const {currency:_c,...payments}=cb;
      const r=await fetch(`/api/dashboard/${slug}/settings-section`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({section:'payments',password:bankPwShown?cbPassword:'',payments:{...payments,
          codFee:Math.max(0,Number(cb.codFee)||0),codMinOrder:Math.max(0,Number(cb.codMinOrder)||0),
          codMaxOrder:Math.max(0,Number(cb.codMaxOrder)||0)}})});
      const d=await r.json().catch(()=>({}));
      // Snapshot exactly what was sent (blank fee = 0 server-side): the
      // form must show the saved 0, not a blank under a green dot.
      // ok:"false"/empty-200 read "Checkout now uses these values."
      // and cleared dirty (next67); settings-section returns ok:true.
      // Present-echo identity (next84): API echoes no payments
      // fields, but a present ghost payments echo (COD off, fee
      // 999, other bank) still read "Checkout now uses these".
      const payEchoOk=(d.section===undefined||d.section==='payments')
        &&(d.payments===undefined||(d.payments&&typeof d.payments==='object'
          &&d.payments.codEnabled===cb.codEnabled
          &&Number(d.payments.codFee)===Math.max(0,Number(cb.codFee)||0)
          &&Number(d.payments.codMinOrder)===Math.max(0,Number(cb.codMinOrder)||0)
          &&Number(d.payments.codMaxOrder)===Math.max(0,Number(cb.codMaxOrder)||0)
          &&String(d.payments.codInstructions??'')===cb.codInstructions.slice(0,1000)
          &&d.payments.bankTransferEnabled===cb.bankTransferEnabled
          &&String(d.payments.bankDetails??'')===cb.bankDetails.slice(0,2000)));
      if(r.ok&&d.ok===true&&payEchoOk){const saved={...cb,codFee:Math.max(0,Number(cb.codFee)||0),
        codMinOrder:Math.max(0,Number(cb.codMinOrder)||0),codMaxOrder:Math.max(0,Number(cb.codMaxOrder)||0)};
        setCbSnap(JSON.stringify(saved));setCbPwNeeded(false);
        if(JSON.stringify(cbRef.current)===sentCb){setCb(saved);setMsg('Checkout now uses these values.')}
        else setMsg('Saved — your newer edits are not saved yet. Tap Save again.');
        router.refresh();}
      else{if(r.status===401)setCbPwNeeded(true);
        setErr(r.ok?'That save could not be confirmed — your edits are still here and not saved yet. Tap Save COD & bank again.':humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined}));}
    }catch{setErr(NETWORK_ERROR())}
    setCbPassword(''); // typed password never lingers after a save attempt
    lockRef.current=false;setBusy('');
  }
  async function act(provider:ProviderId,action:'save'|'disconnect'|'test',force=false,passwordOverride?:string){
    // Lock from the first tap: a double-tap used to run the action twice.
    if(!force){if(lockRef.current)return;lockRef.current=true;}
    // dec31-next124: save/disconnect carry the typed password (the
    // inline disconnect row replaced the old confirm dialog, warning
    // text kept there); test changes no destination, sends none.
    const pw=passwordOverride??(action==='save'?keysPassword:action==='disconnect'?discPassword:'');
    try{
    setBusy(provider);setMsgAt(provider);setMsg('');setErr('');
    try{
      const r=await fetch(`/api/dashboard/${slug}/payments`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({provider,action,credentials:creds,mode,force,
          password:action==='test'?'':pw})});
      const d=await r.json().catch(()=>({}));
      // ok:"false" + message read "Test passed" / keys saved /
      // disconnected (next67); payments API returns ok:true.
      // Echo identity (next77): an echo naming another provider /
      // still keys_saved read "disconnected" and dropped the row;
      // a ghost test message read as passed. Save/disconnect must
      // echo this provider in its new state; test must carry one
      // of the server's two real messages (Stripe: connected).
      const expectMode=mode==='test'||Object.values(creds).some(v=>/^(sk|rk)_test_/.test(String(v||'').trim()))
        ?'test':'live';
      const echoOk=action==='disconnect'?d.provider===provider&&d.status==='ready'
        :action==='save'?d.provider===provider&&d.status==='keys_saved'&&d.mode===expectMode
        :['Stripe keys verified with Stripe.',
           'Keys saved and complete. Live proof comes from the first verified webhook.'].includes(d.message)
          &&(d.status===undefined||d.status==='connected');
      if(r.ok&&d.ok===true&&!echoOk){setErr(action==='test'
        ?"Test didn't pass — that result could not be confirmed. Your saved payment setup is unchanged — check the keys and try again."
        :'That could not be confirmed — your saved payment setup is unchanged. Try again.');}
      else if(r.ok&&d.ok!==true){setErr(action==='test'
        ?`Test didn't pass${typeof d.message==='string'&&d.ok===false?`: ${d.message.replace(/\.$/,'')}`:''}. Your saved payment setup is unchanged — check the keys and try again.`
        :'That could not be confirmed — your saved payment setup is unchanged. Try again.');}
      else if(r.ok){
        setProviders(ps=>ps.map(p=>p.provider===provider
          ?{...p,status:typeof d.status==='string'?d.status:p.status,mode:typeof d.mode==='string'?d.mode:p.mode,publicLabel:typeof d.publicLabel==='string'?d.publicLabel:p.publicLabel,
            hasCredentials:action!=='disconnect',
            lastVerifiedAt:action==='disconnect'?null:action==='save'?null:(typeof d.lastVerifiedAt==='string'&&!Number.isNaN(Date.parse(d.lastVerifiedAt))?d.lastVerifiedAt:p.lastVerifiedAt??null)}:p));
        if(action==='disconnect')setDiscFor(null);
        closeBox();
        setMsg(action==='test'?(typeof d.message==='string'&&d.message?d.message:'Test done.'):action==='save'
          ?(PROVIDER_META[provider].liveCheckout
            ?`${PROVIDER_META[provider].label} keys saved. Offer it in Markets to show it at checkout${mode==='test'?' (test mode keys never show at checkout)':''}.`
            :`${PROVIDER_META[provider].label} keys saved (keys-ready). Checkout is not live for it yet, so shoppers won't see it.`)
          :`${PROVIDER_META[provider].label} disconnected.`);
        router.refresh();
      }else if(r.status===409&&d.pending&&(await confirmDialog({title:'Payments still pending',danger:true,
        description:'Some payments are still pending for this method. Disconnect anyway? Pending payments may not finish.',
        confirmLabel:'Disconnect anyway',cancelLabel:'Keep it'}))){setBusy('');return act(provider,'disconnect',true,pw);}
      else if(r.status===401&&action!=='test')setErr(action==='save'
        ?'Password did not match — keys were NOT saved.'
        :'Password did not match — nothing was disconnected.');
      else setErr(humanError({status:r.status,server:d.error,action:'Payment setup',dataSafe:'Your saved payment setup is unchanged.'}));
    }catch{setErr(NETWORK_ERROR('Payment setup'))}
    }finally{if(!force)lockRef.current=false;setBusy('');
      if(action==='save')setKeysPassword('');
      if(action==='disconnect')setDiscPassword('');}
  }
  const connected=providers.filter(p=>p.hasCredentials);
  const list=providers.filter(p=>(showAll||!p.keysUnavailableReason)&&matchPanelSearch(`${p.label} ${p.provider}`,q));
  const zoneResult=(zone:string)=>(msg||err)&&msgAt===zone
    ?<div className={err?'error':'success'} role={err?'alert':'status'} style={{marginTop:10}}>{err||msg}</div>:null;
  return <div>
    <section className="card" style={card} aria-label="How customers can pay you">
      <h3 style={{marginTop:0}}>How customers can pay you</h3>
      {cbDirty&&<p role="status" style={{margin:'0 0 4px',color:'#b45309',fontWeight:700}}>Checkout still uses the saved setup until you tap Save COD &amp; bank.</p>}
      <p role="status" style={{margin:'0 0 4px',fontWeight:700}}>
        {(()=>{const ways=[codEnabled?'Cash on Delivery':null,
          bankTransferEnabled&&bankReady?'Bank transfer':null,
          ...onlineOffered].filter(Boolean);
          return ways.length?`✓ Customers can pay by: ${ways.join(' · ')}`
            :'✕ No way to pay is on yet — fix one row below.'})()}
      </p>
      {([
        {label:'Cash on Delivery',ok:codEnabled,
         state:codEnabled?'On — customers pay cash when the order arrives.':'Off — customers cannot choose cash.',
         action:null,href:null},
        {label:'Bank transfer',ok:bankTransferEnabled&&bankReady,
         state:bankTransferEnabled?(bankReady?'On — your bank details show at checkout.':'On, but bank details are missing — customers cannot pay.')
           :'Off — customers cannot pay by bank transfer.',
         action:null,href:null},
        {label:'Online payment',ok:onlineOffered.length>0,
         state:onlineOffered.length?`On — ${onlineOffered.join(', ')} at checkout.`
           :connected.some(p=>p.liveCheckout&&p.mode!=='test')
             ?'Keys saved, but not offered yet — turn it on in Markets so shoppers can use it.'
             :connected.some(p=>p.mode==='test')
               ?'Test keys saved only — shoppers cannot pay online yet. Add live keys.'
               :connected.length
                 ?'Keys saved, but checkout is not live for that method yet — shoppers cannot pay online with it.'
                 :'Not set up — shoppers cannot pay online yet.',
         action:!onlineOffered.length&&connected.some(p=>p.liveCheckout&&p.mode!=='test')?'Open Markets':null,
         href:connected.some(p=>p.liveCheckout&&p.mode!=='test')&&!onlineOffered.length?`/dashboard/${slug}/settings/markets`:null},
      ] as const).map(r=><div key={r.label} className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.25)'}}>
        <span style={{flex:'1 1 220px',minWidth:0}}><b>{r.ok?'✓':'!'} {r.label}</b><br/>
          <span className="muted" style={{fontSize:13}}>{r.state}</span></span>
        {r.action&&(r.href
          ?<a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={r.href}>{r.action}</a>
          :<button type="button" className="btn secondary small" style={{minHeight:44}}
             onClick={()=>{setBox(true);setSel(null);setQ('');}}>{r.action}</button>)}
      </div>)}
      <div id="cod-bank" style={{scrollMarginTop:90,marginTop:16,paddingTop:14,borderTop:'1px solid rgba(101,163,13,.25)'}}>
        <h4 style={{margin:'0 0 4px'}}>Cash on Delivery &amp; bank transfer</h4>
        <label id="pay-cod" style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0',minHeight:44,scrollMarginTop:90}}>
          <input type="checkbox" checked={cb.codEnabled} onChange={e=>setCbField('codEnabled',e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
          <span><b>Cash on Delivery</b><span className="muted" style={{display:'block',fontSize:13}}>Customers pay in cash when the order arrives.</span></span></label>
        {cb.codEnabled&&<>
          <div className="form-grid">
            <div><label htmlFor="pay-cod-fee">COD fee ({cb.currency})</label><input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} id="pay-cod-fee" value={cb.codFee} onChange={e=>setCbField('codFee',e.target.value)}/>
              <p className="muted" style={{fontSize:13,marginTop:4}}>Extra charge on COD orders. 0 = no fee.</p></div>
            <div><label htmlFor="pay-cod-min">COD minimum order</label><input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} id="pay-cod-min" value={cb.codMinOrder} onChange={e=>setCbField('codMinOrder',e.target.value)}/>
              <p className="muted" style={{fontSize:13,marginTop:4}}>On items total, before shipping. 0 = no minimum.</p></div>
            <div><label htmlFor="pay-cod-max">COD maximum order</label><input className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} id="pay-cod-max" value={cb.codMaxOrder} onChange={e=>setCbField('codMaxOrder',e.target.value)}/>
              <p className="muted" style={{fontSize:13,marginTop:4}}>Above this, customers pay another way. 0 = no maximum.</p></div>
          </div>
          {Number(cb.codMinOrder)>0&&Number(cb.codMaxOrder)>0&&Number(cb.codMinOrder)>Number(cb.codMaxOrder)&&<p className="error" role="alert">COD minimum is higher than COD maximum — fix this to save.</p>}
          {cbNeg.length>0&&<p className="error" role="alert">{cbNeg.join(' and ')} cannot be below 0 — fix this to save (it is not silently changed to 0).</p>}
          <label htmlFor="pay-cod-note">COD instructions for customers</label>
          <textarea className="input" rows={2} maxLength={1000} placeholder="e.g. Please keep exact cash ready. Our rider will call before arriving." id="pay-cod-note" value={cb.codInstructions} onChange={e=>setCbField('codInstructions',e.target.value)}/>
        </>}
        <label id="pay-bank" style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0',minHeight:44,scrollMarginTop:90}}>
          <input type="checkbox" checked={cb.bankTransferEnabled} onChange={e=>setCbField('bankTransferEnabled',e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
          <span><b>Bank transfer</b><span className="muted" style={{display:'block',fontSize:13}}>Show your bank details at checkout for advance payment.</span></span></label>
        {cb.bankTransferEnabled&&<><label htmlFor="pay-bank-details">Bank account details</label>
          <p className="muted" style={{fontSize:13,margin:'2px 0 6px'}}>Shown to customers at checkout. Double-check the account/IBAN — wrong digits send money to the wrong account.</p>
          <textarea className="input" rows={3} maxLength={2000} autoCorrect="off" spellCheck={false} placeholder={'Bank name\nAccount title\nAccount / IBAN number'} id="pay-bank-details" value={cb.bankDetails} onChange={e=>setCbField('bankDetails',e.target.value)}/>
          {cbBankBlank&&<p className="error" role="alert">Bank transfer is on but the bank details are blank — customers would have nowhere to send money. Add the details, or turn bank transfer off, to save.</p>}</>}
        {bankPwShown&&<><label htmlFor="pay-bank-password">Your password</label>
          <p className="muted" style={{fontSize:13,margin:'2px 0 6px'}}>Changing where bank payments go needs your password.</p>
          <input id="pay-bank-password" className="input" type="password" autoComplete="current-password" maxLength={200} placeholder="Your password" value={cbPassword} onChange={e=>setCbPassword(e.target.value)}/></>}
        {zoneResult('cod')}
        <div className="row" style={{gap:12,alignItems:'center',flexWrap:'wrap',marginTop:14}}>
          {(cbDirty||busy==='codbank')&&<button type="button" className="btn" style={{minHeight:48}} disabled={!!busy||cbInvalid||(bankPwShown&&!cbPassword)} onClick={saveCodBank}>{busy==='codbank'?'Saving…':'Save COD & bank'}</button>}
          <SaveStatus busy={busy==='codbank'} dirty={cbDirty}/>
        </div>
      </div>
      <div className="row between" style={{flexWrap:'wrap',gap:10,marginTop:16,paddingTop:14,borderTop:'1px solid rgba(101,163,13,.25)'}}>
        <h4 style={{margin:0}}>Online methods · {countryName(businessCountry)}</h4>
        <button type="button" className="btn" style={{minHeight:44}} onClick={()=>{setBox(true);setSel(null);setQ('');}}>+ Add method</button>
      </div>
      <p className="muted">Live: Safepay · PayFast · Stripe (where available). Others: keys only — not at checkout yet.</p>
      {zoneResult('online')}
      {(msg||err)&&msgAt!=='cod'&&msgAt!=='online'&&!connected.some(p=>p.provider===msgAt)&&zoneResult(msgAt)}
      <div style={{display:'grid',gap:8}}>
        {connected.map(p=><div key={p.provider} className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.18)'}}>
          <span style={{flex:'1 1 220px',minWidth:0,overflowWrap:'anywhere'}}><b>{p.label}</b> <span className="muted">{p.lastVerifiedAt?`Connected · verified ${panelDate(p.lastVerifiedAt)}`:p.mode==='test'?'Set · Not tested — test keys, not at checkout':p.liveCheckout?'Set · Not tested — offer in Markets, first verified payment proves it':'Set · Not tested — checkout not live yet'}</span></span>
          <span className="row" style={{gap:8,flex:'1 1 260px',flexWrap:'wrap'}}>
            <button type="button" className="btn secondary small" style={{flex:'1 1 auto',minHeight:44,justifyContent:'center'}} onClick={()=>{setSel(p);setBox(true);setCreds({});setKeysPassword('');setAddrCopied(false);setAddrShown(false);setMode(p.mode==='test'?'test':'live');}}>Update keys</button>
            <button type="button" className="btn secondary small" style={{flex:'1 1 auto',minHeight:44,justifyContent:'center'}} disabled={busy===p.provider} onClick={()=>act(p.provider,'test')}>Test</button>
            <button type="button" className="btn secondary small" aria-expanded={discFor===p.provider} style={{flex:'1 1 auto',minHeight:44,justifyContent:'center',color:'#b91c1c',borderColor:'#fca5a5'}} disabled={busy===p.provider} onClick={()=>{setDiscFor(cur=>cur===p.provider?null:p.provider);setDiscPassword('');}}>Disconnect</button>
          </span>{zoneResult(p.provider)}
          {discFor===p.provider&&<div style={{flex:'1 1 100%',marginTop:10}}>
            <p className="muted" style={{margin:'0 0 6px',fontSize:13}}>Shoppers will no longer see this method at checkout. Cash on Delivery and bank transfer are not changed. You can reconnect later with your keys. Disconnecting needs your password.</p>
            <label htmlFor="pay-disc-password">Your password</label>
            <input id="pay-disc-password" className="input" type="password" autoComplete="current-password" maxLength={200} placeholder="Your password" value={discPassword} onChange={e=>setDiscPassword(e.target.value)}/>
            <div className="row" style={{gap:10,marginTop:10,flexWrap:'wrap'}}>
              <button type="button" className="btn danger" style={{minHeight:44}} disabled={busy===p.provider||!discPassword} onClick={()=>act(p.provider,'disconnect')}>{busy===p.provider?'Disconnecting…':'Confirm disconnect'}</button>
              <button type="button" className="btn secondary" style={{minHeight:44}} onClick={()=>{setDiscFor(null);setDiscPassword('');}}>Cancel</button>
            </div>
          </div>}
          </div>)}
        {!connected.length&&<p className="muted" style={{margin:0}}>No online method yet.</p>}
      </div>
    </section>

    {box&&<div role="dialog" aria-modal="true" aria-label="Add payment method"
      style={{position:'fixed',inset:0,zIndex:120,background:'rgba(20,30,20,.45)',backdropFilter:'blur(6px)',
        display:'flex',alignItems:'center',justifyContent:'center',padding:16}}
      onClick={requestClose}>
      <div ref={boxRef} className="card" style={{width:'min(860px,100%)',maxHeight:'88vh',overflowY:'auto',overflowX:'clip',margin:0}}
        onClick={e=>e.stopPropagation()}>
        {!sel?<>
          <div className="row between" style={{flexWrap:'wrap',gap:10}}>
            <h3 style={{margin:0}}>Add payment method</h3>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={requestClose}>Close</button>
          </div>
          <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:12}}>
            <input dir="auto" className="input" style={{flex:'1 1 240px'}} placeholder="Search payment methods…"
              value={q} onChange={e=>setQ(e.target.value)} aria-label="Search payment methods"/>
            <button type="button" style={{minHeight:44}} className={showAll?'btn small':'btn secondary small'}
              onClick={()=>setShowAll(v=>!v)}>{showAll?'Showing all countries':'Showing '+countryName(businessCountry)+' only'}</button>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(190px,100%),1fr))',gap:10,marginTop:14}}>
            {list.map(p=><button key={p.provider} type="button" disabled={!!p.keysUnavailableReason}
              onClick={()=>{setSel(p);setCreds({});setKeysPassword('');setAddrCopied(false);setAddrShown(false);setMode(p.mode==='test'?'test':'live');}}
              style={{textAlign:'left',padding:'14px 16px',borderRadius:16,cursor:p.keysUnavailableReason?'not-allowed':'pointer',
                border:'1px solid rgba(163,230,53,.9)',background:'rgba(255,255,255,.75)',opacity:p.keysUnavailableReason?.45:1}}>
              <b>{p.label}</b><br/>
              <span className="muted" style={{fontSize:13}}>{p.keysUnavailableReason?p.keysUnavailableReason:p.hasCredentials?(p.liveCheckout?'Keys saved · update':'Keys saved · checkout not live yet'):p.liveCheckout?'Live at checkout · add keys':'Keys ready · checkout not live yet'}</span>
            </button>)}
          </div>
          {!list.length&&<p className="muted">No method matches.</p>}
        </>:<>
          <div className="row between" style={{flexWrap:'wrap',gap:10}}>
            <h3 style={{margin:0}}>Connect {sel.label}</h3>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={requestBack}>← All methods</button>
          </div>
          {sel.fields.map(f=><div key={f.key} style={{marginTop:10}}>
            <label htmlFor={`pay-cred-${f.key}`}>{f.label}</label>
            <input id={`pay-cred-${f.key}`} className="input" type={f.secret?'password':'text'} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              placeholder={sel.hasCredentials?'Saved — leave blank to keep':''} value={creds[f.key]||''} onChange={e=>setCreds(c=>({...c,[f.key]:e.target.value}))}/>
          </div>)}
          <div style={{marginTop:10}}><label htmlFor="pay-mode">Mode</label>
            <CustomSelect id="pay-mode" className="input" value={mode} aria-label="Provider mode"
              onChange={(e:any)=>setMode(e.target.value)}>
              <option value="live">Live</option><option value="test">Test / sandbox</option>
            </CustomSelect></div>
          <div style={{marginTop:10}}><label htmlFor="pay-keys-password">Your password</label>
            <p className="muted" style={{fontSize:13,margin:'2px 0 6px'}}>Saving payment keys needs your password.</p>
            <input id="pay-keys-password" className="input" type="password" autoComplete="current-password" maxLength={200} placeholder="Your password" value={keysPassword} onChange={e=>setKeysPassword(e.target.value)}/></div>
          <p className="muted">Keys encrypted, never shown again.
            {sel.liveCheckout?<> Offer it in Markets after saving. Test keys never show at checkout. If the provider asks for a payment updates address, <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={async()=>{const u=`${window.location.origin}/api/webhooks/payments/${sel.provider}`;try{await navigator.clipboard.writeText(u);setAddrCopied(true);setAddrShown(false)}catch{setAddrShown(true)}}}>{addrCopied?'Copied ✓':'Copy payment updates address'}</button>{addrShown&&<span style={{display:'block',wordBreak:'break-all',userSelect:'all',marginTop:6}}>{typeof window!=='undefined'?window.location.origin:''}/api/webhooks/payments/{sel.provider}</span>}</>
            :['applepay','googlepay','samsungpay','pix','upi','ideal','bancontact','blik','twint','vipps','swish','mobilepay','mbway','bizum','oxxo','boleto'].includes(sel.provider)
            ?' Keys-ready only: this is usually switched on inside a gateway (e.g. Stripe/Adyen), not connected directly. Checkout is not live for it yet, so it will not appear in Markets or at checkout.'
            :' Keys-ready only: checkout is not live for this provider yet, so it will not appear in Markets or at checkout.'}</p>
          {!sel.hasCredentials&&sel.fields.some(f=>!String(creds[f.key]||'').trim())&&<p className="muted" role="status">Fill every field above to save — half a set of keys cannot take payments.</p>}
          {zoneResult(sel.provider)}
          <div className="row" style={{gap:10,marginTop:10,flexWrap:'wrap'}}>
            <button type="button" className="btn" style={{minHeight:44}} disabled={busy===sel.provider||!keysPassword||(!sel.hasCredentials&&sel.fields.some(f=>!String(creds[f.key]||'').trim()))}
              onClick={()=>act(sel.provider,'save')}>{busy===sel.provider?'Saving…':'Save keys'}</button>
            <button type="button" className="btn secondary" style={{minHeight:44}} onClick={requestClose}>Cancel</button>
          </div>
        </>}
      </div>
    </div>}
  </div>;
}
