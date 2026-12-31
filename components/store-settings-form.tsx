'use client';
import CustomSelect from './custom-select';
// Agent 27 — full store settings form (replaces the minimal SettingsForm in
// theme-editor.tsx for the settings page; that export stays for compatibility).
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {STORE_TIMEZONES} from '@/lib/store-settings';
import {STORE_CATEGORY_OPTIONS} from '@/lib/store-categories';
import {PhoneInput,CurrencySelect,CountrySelect} from './country-select';
import {PixelStatus} from '@/components/pixel-status';
import {matchesSettingsQuery} from '@/lib/settings-search';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {normalizeWhatsAppNumber,whatsappNumberWarning} from '@/lib/whatsapp';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';
import {sellerPlanLabel} from '@/components/panel-entry-labels'; // dec31-next133

type Props={slug:string;role?:string;name:string;category:string;description:string;plan:string;status:string;initial:any;whatsappInstalled?:boolean};
// Meta Pixel is owned by the MetaPixelConnect card below this form (connect /
// CAPI token / disconnect). Never send metaPixelId/metaCapiToken from here:
// a stale copy would resurrect a disconnected pixel on the next settings save,
// and the server merge preserves the stored value when the key is absent.
const stripMeta=(o:any)=>{const{metaPixelId:_,metaCapiToken:__,metaCapiTokenEnc:___,domainToken:____, ...rest}=o||{};return rest;};
// Corrupt/legacy initial crashed the whole General tab (object field
// values, returns as text) or read "FALSE" as on (next61 probe).
// Scalars only; known booleans only real true (undefined kept so
// default-on return rules stay default-on); numbers finite.
const BOOL_KEYS=['storeOpen','whatsappOff','codEnabled','bankTransferEnabled','taxEnabled','taxInclusive','taxOnShipping'];
const RET_BOOL=['enabled','selfServe','storeCreditEnabled','exchangeEnabled'];
const cleanSettings=(o:any)=>{const src=o&&typeof o==='object'&&!Array.isArray(o)?o:{};const out:any={};
 for(const [k,v] of Object.entries(src)){
  if(k==='returns'){const r=v&&typeof v==='object'&&!Array.isArray(v)?v:{};const ro:any={};
   for(const [rk,rv] of Object.entries(r)){if(RET_BOOL.includes(rk))ro[rk]=rv===true;
    else if(['windowDays','restockingFeePercent','storeCreditExpiryDays','returnShippingFeeMinor'].includes(rk))
     ro[rk]=Number.isFinite(Number(rv))?Number(rv):(rk==='windowDays'?7:0);
    else if(typeof rv==='string'||typeof rv==='number'||typeof rv==='boolean')ro[rk]=rv;}
   out.returns=ro;continue;}
  if(BOOL_KEYS.includes(k)){out[k]=v===true;continue;}
  if(k==='minOrderAmount'||k==='lowStockThreshold'){out[k]=Number.isFinite(Number(v))?Number(v):(k==='lowStockThreshold'?5:0);continue;}
  if(typeof v==='string'||typeof v==='number'||typeof v==='boolean')out[k]=v;}
 if(typeof out.currency!=='string'||!out.currency)out.currency='PKR';
 return out;};
const strProp=(v:any,fb='')=>typeof v==='string'?v:fb;
export function StoreSettingsForm({slug,role,name,category,description,plan,status,initial,whatsappInstalled}:Props){
 const router=useRouter();
 const [storeName,setStoreName]=useState(strProp(name));
 const [cat,setCat]=useState(strProp(category)||'General');
 const [desc,setDesc]=useState(strProp(description));
 const [s,setS]=useState<any>(()=>cleanSettings(initial));
 const [err,setErr]=useState('');const [warn,setWarn]=useState('');const [delErr,setDelErr]=useState('');
 const [busy,setBusy]=useState(false);const [confirmSlug,setConfirmSlug]=useState('');
 const [delPassword,setDelPassword]=useState(''); // dec31-next121: delete reauth
 const [query,setQuery]=useState('');
 const set=(k:string,v:any)=>{setErr('');setS((p:any)=>({...p,[k]:v}));};
 // Same-tick double submit: `busy` is state, Save fired twice.
 const saveLock=useRef(false);
 const stateRef=useRef<any>(null);
 const ret=s.returns||{}; const setRet=(k:string,v:any)=>{setErr('');setS((p:any)=>({...p,returns:{...(p.returns||{}),[k]:v}}));};
 // Clearing a return number snapped it to 0 and typing appended to
 // that 0 ("014") — keep the raw text, commit only real numbers.
 const [retText,setRetText]=useState(()=>{const r=cleanSettings(initial).returns||{};
  return {windowDays:String(r.windowDays??7),restockingFeePercent:String(r.restockingFeePercent??0),
   storeCreditExpiryDays:String(r.storeCreditExpiryDays??0)};});
 const retNum=(k:'windowDays'|'restockingFeePercent'|'storeCreditExpiryDays')=>
  (e:React.ChangeEvent<HTMLInputElement>)=>{const v=e.target.value;
   setRetText(t=>({...t,[k]:v})); if(v.trim()!==''&&Number.isFinite(Number(v)))setRet(k,Number(v));};
 // Snapshot the state as the form actually initialised it (category/description
 // defaults applied) and refresh it after a successful save with the server's
 // normalised settings — otherwise the form stays "dirty" forever after saving.
 const [snapshot,setSnapshot]=useState(()=>JSON.stringify({name:strProp(name),category:strProp(category)||'General',description:strProp(description),initial:stripMeta(cleanSettings(initial))}));
 const dirty=JSON.stringify({name:storeName,category:cat,description:desc,initial:stripMeta(s)})!==snapshot
  ||(['windowDays','restockingFeePercent','storeCreditExpiryDays'] as const)
    .some(k=>retText[k]!==String((JSON.parse(snapshot).initial?.returns||{})[k]??(k==='windowDays'?7:0)));
 // Named before save, never silently clamped/saved broken: invalid WhatsApp
 // number, restocking fee outside 0-100 (server clamps), negative return
 // window / credit expiry / minimum order.
 const problems:string[]=[];
 {const raw=String(s.whatsapp||'').trim();
  if(raw&&!normalizeWhatsAppNumber(raw))problems.push('WhatsApp number is not valid yet — use country code, e.g. 923001234567, or clear it.');
  const r=s.returns||{};
  if(Number(r.restockingFeePercent??0)<0||Number(r.restockingFeePercent??0)>100)problems.push('Restocking fee must be between 0% and 100%.');
  if(Number(r.windowDays??7)<0)problems.push('Return window cannot be negative (0 = unlimited).');
  if(Number(r.storeCreditExpiryDays??0)<0)problems.push('Store credit expiry cannot be negative (0 = never).');
  if(Number(s.minOrderAmount||0)<0)problems.push('Minimum order amount cannot be negative (0 = no minimum).');
  if(retText.windowDays.trim()===''||!Number.isFinite(Number(retText.windowDays)))problems.push('Return window needs a number of days (0 = unlimited).');
  if(retText.restockingFeePercent.trim()===''||!Number.isFinite(Number(retText.restockingFeePercent)))problems.push('Restocking fee needs a percentage (0 = none).');
  if(retText.storeCreditExpiryDays.trim()===''||!Number.isFinite(Number(retText.storeCreditExpiryDays)))problems.push('Store credit expiry needs a number of days (0 = never).');
  // dec30-next93: 7.5-day window / 2.5 threshold saved as fractional counts.
  if(Number.isFinite(Number(retText.windowDays))&&!Number.isInteger(Number(retText.windowDays)))problems.push('Return window must be whole days.');
  if(Number.isFinite(Number(retText.storeCreditExpiryDays))&&!Number.isInteger(Number(retText.storeCreditExpiryDays)))problems.push('Store credit expiry must be whole days.');
  if(String(s.lowStockThreshold??'').trim()!==''&&!Number.isInteger(Number(s.lowStockThreshold)))problems.push('Low-stock threshold must be a whole number.');}
 const savedCurrency=(()=>{try{return JSON.parse(snapshot).initial?.currency||'PKR'}catch{return 'PKR'}})();
 useUnsavedGuard(dirty,'store settings');
 stateRef.current={name:storeName,category:cat,description:desc,s};
 const num=(k:string,label:string,hint?:string)=>(
  <div><label htmlFor={`gen-${k}`}>{label}</label>
   <input id={`gen-${k}`} className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={0} value={s[k]??0} onChange={e=>set(k,e.target.value)}/>
   {hint&&<p className="muted" style={{fontSize:13,marginTop:4}}>{hint}</p>}</div>);
 const text=(k:string,label:string,ph='')=>{
  const type=k==='email'?'email':/url|image/i.test(k)?'url':'text';
  // dec30-next100: verification/pixel/GA/GTM codes + links are exact-match
  // machine values — phone autocapitalize/autocorrect silently changed them.
  const machine=type!=='text'||/verification|pixel|gaId|gtmId/i.test(k);
  return <div><label htmlFor={`gen-${k}`}>{label}</label>
   <input id={`gen-${k}`} className="input" type={type} inputMode={type==='email'?'email':type==='url'?'url':undefined}
    {...(machine?{autoCapitalize:'none' as const,autoCorrect:'off',spellCheck:false}:{})}
    autoComplete={k==='email'?'email':k==='address'?'street-address':k==='city'?'address-level2':'off'}
    placeholder={ph} value={s[k]||''} onChange={e=>set(k,e.target.value)}/></div>;};
 const tapLink:React.CSSProperties={display:'inline-flex',alignItems:'center',minHeight:44};
 const toggle=(k:string,label:string,hint:string)=>(
  <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'6px 0',minHeight:44}}>
   <input type="checkbox" checked={s[k]===true} onChange={e=>set(k,e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
   <span><b>{label}</b><span className="muted" style={{display:'block',fontSize:13}}>{hint}</span></span></label>);

 async function save(e:React.FormEvent){
  e.preventDefault();if(saveLock.current||problems.length)return;
  saveLock.current=true;
  setBusy(true);setErr('');setWarn('');
  const sentName=storeName,sentCat=cat,sentDesc=desc,sentS=s;
  // Shipping / Taxes / Payments (COD + bank) have ONE home each in their
  // own Settings tab — never send those keys from General, or a stale
  // copy here would overwrite edits made there (server merges by presence).
  const {shippingFee:_sf,freeShippingOver:_fs,shippingZones:_sz,pickupLocations:_pl,
   shippingUncovered:_su,shippingHidePaidWhenFree:_sh,taxEnabled:_te,taxPercent:_tp,
   taxLabel:_tl,taxId:_ti,taxInclusive:_tin,taxOnShipping:_tos,taxRegionRates:_tr,
   taxRegionRatesText:_trt,codEnabled:_ce,codFee:_cf,codMinOrder:_cmin,codMaxOrder:_cmax,
   codInstructions:_ci,bankTransferEnabled:_be,bankDetails:_bd,...general}=stripMeta(sentS);
  const settings={...general,
   minOrderAmount:Math.max(0,Number(sentS.minOrderAmount)||0),lowStockThreshold:Math.min(100000,Math.max(0,Math.floor(Number(sentS.lowStockThreshold??5)||0)))};
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/store-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:sentName,category:sentCat,description:sentDesc,settings})});
   const d=await r.json().catch(()=>({}));
   // ok:true with no settings echo is unconfirmed — snapshotting the
   // sent copy called it Saved over nothing proven (next61).
   // Echo identity (next79): any settings object was adopted and
   // snapshotted Saved — a ghost email/currency/store-closed echo
   // replaced the typing. Sent non-blank contact + currency +
   // open/closed must come back server-normalised.
   const echoOk=d.settings&&typeof d.settings==='object'&&!Array.isArray(d.settings)
    &&(!String(settings.email||'').trim()||d.settings.email===String(settings.email).trim().toLowerCase().slice(0,200))
    &&(!String(settings.whatsapp||'').trim()||d.settings.whatsapp===String(settings.whatsapp).replace(/[^0-9+]/g,'').slice(0,30))
    &&d.settings.currency===settings.currency
    &&(!('storeOpen' in settings)||d.settings.storeOpen===(settings.storeOpen===true));
   if(r.ok&&d.ok===true&&echoOk){const saved=cleanSettings(d.settings);
    setSnapshot(JSON.stringify({name:sentName,category:sentCat,description:sentDesc,initial:stripMeta(saved)}));
    // Edits typed during the save were overwritten by the saved copy
    // and then called Saved.
    const cur=stateRef.current;
    const newer=cur&&(cur.name!==sentName||cur.category!==sentCat||cur.description!==sentDesc||
     JSON.stringify(stripMeta(cur.s))!==JSON.stringify(stripMeta(sentS)));
    if(!newer)setS(saved);
    setWarn([typeof d.warning==='string'?d.warning:'',newer?'Saved — newer edits are not saved yet.':''].filter(Boolean).join(' '));
    router.refresh();} // SaveStatus says Saved, once
   else if(r.ok)setErr('Save could not be confirmed — your typing is kept. Try again.');
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,permissionFrom:'the store owner/admin'}));
  }catch{setErr(NETWORK_ERROR());}
  saveLock.current=false;setBusy(false);
 }
 async function deleteStore(){
  if(saveLock.current||confirmSlug!==slug||!delPassword)return;
  saveLock.current=true;
  setBusy(true);setDelErr('');
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/store-settings`,{method:'DELETE',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmSlug,password:delPassword})});
   const d=await r.json().catch(()=>({}));
   // 200 {} redirected away as if deleted (next61 ghost).
   if(r.ok&&d.ok===true){setDelPassword('');router.push('/dashboard');router.refresh();return;}
   if(r.ok){setDelErr('Delete could not be confirmed — your store was NOT deleted. Try again.');}
   else if(d.code==='reauth_required')setDelErr('Password did not match — your store was NOT deleted. Enter your account password and try again.');
   else setDelErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Delete',permissionFrom:'the store owner (only the owner can delete)',dataSafe:'Your store was NOT deleted — everything is still there.'}));
  }catch{setDelErr('Delete didn\'t go through — connection problem. Your store was NOT deleted.');}
  setDelPassword('');
  saveLock.current=false;setBusy(false);
 }
 const q=query.trim().toLowerCase();
 const section=(title:string,sub:string,children:React.ReactNode,keywords='')=>{
  if(q&&!matchesSettingsQuery(title+' '+sub+' '+keywords,q))return null;
  const id='settings-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  return <section id={id} className="card" style={{marginTop:20,scrollMarginTop:90}}>
   <h3 style={{marginTop:0}}>{title}</h3>{sub&&<p className="muted" style={{marginTop:-8}}>{sub}</p>}{children}</section>;};
 const SECTIONS:[string,string][]=[['General','name category email phone whatsapp address city country currency timezone'],
  ['Orders & returns','minimum order return exchange policy'],
  ['Selling','shipping delivery tax gst vat cod cash on delivery bank transfer iban account payments'],
  ['Store availability','open pause closed paused message'],
  ['SEO & social links','seo google search console sitemap robots instagram facebook tiktok'],
  ['Pixels & analytics','meta facebook tiktok pixel ga4 google analytics gtm tag manager']];
 const visibleSections=SECTIONS.filter(([t,k])=>matchesSettingsQuery(t+' '+k,q));

 return <form onSubmit={save}>
  {status==='suspended'&&<div className="error" role="alert" style={{}}>
   <b>Store suspended by the Storvia owner.</b> Customers cannot open your storefront or order.
   Your products, orders and settings are safe and you can still edit here.
   This is reversible — ask Storvia support to reactivate: <Link href="/support" style={{...tapLink,fontWeight:700}}>Contact support</Link>.</div>}
  <div style={{marginTop:16}}>
   <input dir="auto" className="input" type="search" aria-label="Search general settings on this page" placeholder="Search this page — e.g. phone, returns, pixel…"
    value={query} onChange={e=>setQuery(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
   <nav className="row" style={{gap:8,flexWrap:'wrap',marginTop:10}} aria-label="Settings sections">
    {visibleSections.map(([t])=><a key={t} className="pill" style={{display:'inline-flex',alignItems:'center',minHeight:44,padding:'8px 14px',fontSize:13}} href={'#settings-'+t.toLowerCase().replace(/[^a-z0-9]+/g,'-')}>{t}</a>)}
    {/* No Checkout pill: it duplicated the Settings left tab. */}
   </nav>
   {q&&visibleSections.length===0&&<p className="muted" role="status">No settings match “{query}”. <button type="button" className="btn small secondary" style={{minHeight:44}} onClick={()=>setQuery('')}>Clear search</button></p>}
  </div>

  {section('General','',<>
   <div className="form-grid">
    <div><label htmlFor="gen-name">Store name</label><input dir="auto" id="gen-name" className="input" autoComplete="organization" required minLength={2} maxLength={80} value={storeName} onChange={e=>setStoreName(e.target.value)}/></div>
    <div><label htmlFor="gen-category">Category</label><CustomSelect id="gen-category" className="input" value={cat} searchable menuWidth={320}
     searchPlaceholder="Search category…" aria-label="Category" onChange={e=>setCat(e.target.value)}>
     {STORE_CATEGORY_OPTIONS.map(c=><option key={c.key} value={c.key} data-short={`${c.icon} ${c.label}`}>{c.icon} {c.label} — {c.blurb}</option>)}
     {!STORE_CATEGORY_OPTIONS.some(c=>c.key===cat)&&<option value={cat}>{cat}</option>}
    </CustomSelect></div>
    <div><label htmlFor="gen-link">Your store link</label><input id="gen-link" className="input" value={`/s/${slug}`} readOnly disabled/>
     <p className="muted" style={{fontSize:13,marginTop:4}}>Change your store link or add a custom domain in <Link href={`/dashboard/${encodeURIComponent(slug)}/settings/domains`} style={tapLink}>Settings → Domains</Link>. <Link href={`/s/${encodeURIComponent(slug)}`} target="_blank" style={tapLink}>Open storefront</Link></p></div>
    <div><label htmlFor="gen-plan">Plan</label><input id="gen-plan" className="input" value={sellerPlanLabel(plan)} readOnly disabled/>
     <p className="muted" style={{fontSize:13,marginTop:4}}>See Settings → Billing for your plan and free-month days.</p></div>
   </div>
   <label htmlFor="gen-description">Description</label><textarea id="gen-description" className="input" rows={3} maxLength={5000} value={desc} onChange={e=>setDesc(e.target.value)}/>
   <div className="form-grid">
    {text('email','Store email','orders@yourstore.com')}
    <div><label htmlFor="gen-phone">Phone</label><PhoneInput id="gen-phone" ariaLabel="Phone" value={s.phone||''} onChange={v=>set('phone',v)}/>
     <p className="muted" style={{fontSize:13,marginTop:4}}>Shown to customers on your store. Leave blank to hide.</p></div>
    <div><label htmlFor="gen-whatsapp">WhatsApp</label><PhoneInput id="gen-whatsapp" ariaLabel="WhatsApp number" format="digits" value={s.whatsapp||''} onChange={v=>set('whatsapp',v)}/>
     <p className="muted" style={{fontSize:13,marginTop:4}}>{whatsappInstalled
       ? 'Same number as Apps → WhatsApp Chat. Button label/greeting there.'
       : 'Number only here — no store button until WhatsApp Chat is installed in Apps.'}{' '}
      <Link href={`/dashboard/${encodeURIComponent(slug)}/apps#app-whatsapp`} style={{...tapLink,fontWeight:700,whiteSpace:'nowrap'}}>Apps → WhatsApp</Link></p>
     {(()=>{const raw=String(s.whatsapp||'').trim();const eff=raw||(s.whatsappOff?'':String(s.phone||''));
       const w=eff?whatsappNumberWarning(eff,raw?String(s.phone||''):''):null;
       if(raw&&!normalizeWhatsAppNumber(raw))return <p role="alert" style={{margin:'6px 0 0',padding:'10px 12px',borderRadius:10,background:'#fef3c7',color:'#92400e',fontWeight:600}}>This WhatsApp number is not valid yet — use country code, e.g. 923001234567. No button can open it.</p>;
       return w?<p role="alert" style={{margin:'6px 0 0',padding:'10px 12px',borderRadius:10,background:'#fef3c7',color:'#92400e',fontWeight:600}}>{w}</p>:null;})()}</div>
    {text('address','Address')}{text('city','City')}
    <div><label htmlFor="gen-country">Country</label><CountrySelect id="gen-country" valueMode="name" value={s.country||'Pakistan'} onChange={v=>set('country',v)}/></div>
    <div><label htmlFor="gen-currency">Currency</label><CurrencySelect id="gen-currency" value={s.currency||'PKR'} onChange={v=>set('currency',v)}/>
     {(s.currency||'PKR')!==savedCurrency&&<p role="alert" style={{margin:'6px 0 0',padding:'10px 12px',borderRadius:10,background:'#fef3c7',color:'#92400e',fontWeight:600}}>Currency change only changes the label — every price and amount stays the same number in {s.currency||'PKR'} until you edit it. Nothing is converted.</p>}</div>
    <div><label htmlFor="gen-timezone">Timezone</label><CustomSelect id="gen-timezone" aria-label="Timezone" className="input" value={s.timezone||'Asia/Karachi'} onChange={e=>set('timezone',e.target.value)}>
     {STORE_TIMEZONES.map(t=><option key={t} value={t}>{t}</option>)}</CustomSelect></div>
   </div></>,'name category email phone whatsapp address city country currency timezone')}

  {section('Orders & returns','Used at checkout.',<>
   <div className="form-grid">
    {num('minOrderAmount','Minimum order amount','Set 0 for no minimum.')}
    {num('lowStockThreshold','Low-stock threshold','Items at or below this show as low stock. Per-item override in Inventory.')}
    {text('deliveryEstimate','Delivery estimate','2-4 business days')}
   </div>
   <h4 style={{margin:'18px 0 4px'}}>Return rules</h4>
   <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'4px 0',minHeight:44}}>
    <input type="checkbox" checked={ret.enabled!==false} onChange={e=>setRet('enabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Accept returns</b></span></label>
   <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'4px 0',minHeight:44}}>
    <input type="checkbox" checked={ret.selfServe!==false} onChange={e=>setRet('selfServe',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Customers can request returns</b><span className="muted" style={{display:'block',fontSize:13}}>From the order tracking page, with order number + email/phone.</span></span></label>
   <div className="form-grid">
    <div><label htmlFor="gen-ret-window">Return window (days, 0 = unlimited)</label>
     <input id="gen-ret-window" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={0} value={retText.windowDays} onChange={retNum('windowDays')} onBlur={()=>{if(retText.windowDays.trim()!==''&&Number.isFinite(Number(retText.windowDays)))setRetText(t=>({...t,windowDays:String(Number(t.windowDays))}))}}/></div>
    <div><label htmlFor="gen-ret-fee">Restocking fee %</label>
     <input id="gen-ret-fee" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} max={100} step="0.1" value={retText.restockingFeePercent} onChange={retNum('restockingFeePercent')} onBlur={()=>{if(retText.restockingFeePercent.trim()!==''&&Number.isFinite(Number(retText.restockingFeePercent)))setRetText(t=>({...t,restockingFeePercent:String(Number(t.restockingFeePercent))}))}}/></div>
    <div><label htmlFor="gen-ret-shipping">Return shipping</label>
     <CustomSelect id="gen-ret-shipping" aria-label="Return shipping" className="input" value={ret.returnShippingPayer||'customer'} onChange={e=>setRet('returnShippingPayer',e.target.value)}>
      <option value="customer">Customer pays</option><option value="seller">Free (seller pays)</option>
      <option value="flat">Flat fee deducted</option></CustomSelect></div>
    {(ret.returnShippingPayer||'customer')==='flat'&&<div><label htmlFor="gen-ret-flat">Flat return fee ({s.currency||'PKR'}, deducted from refund)</label>
     <input id="gen-ret-flat" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} step="0.01"
      value={((ret.returnShippingFeeMinor??0)/(['JPY','KRW','VND'].includes(String(s.currency||'PKR').toUpperCase())?1:100))||''}
      placeholder="0"
      onChange={e=>setRet('returnShippingFeeMinor',Math.round((Number(e.target.value)||0)*(['JPY','KRW','VND'].includes(String(s.currency||'PKR').toUpperCase())?1:100)))}/></div>}
    <div><label htmlFor="gen-ret-credit-expiry">Store credit expiry (days, 0 = never)</label>
     <input id="gen-ret-credit-expiry" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={0} value={retText.storeCreditExpiryDays} onChange={retNum('storeCreditExpiryDays')} onBlur={()=>{if(retText.storeCreditExpiryDays.trim()!==''&&Number.isFinite(Number(retText.storeCreditExpiryDays)))setRetText(t=>({...t,storeCreditExpiryDays:String(Number(t.storeCreditExpiryDays))}))}}/></div>
   </div>
   <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'4px 0',minHeight:44}}>
    <input type="checkbox" checked={ret.storeCreditEnabled!==false} onChange={e=>setRet('storeCreditEnabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Offer store credit</b></span></label>
   <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'4px 0',minHeight:44}}>
    <input type="checkbox" checked={ret.exchangeEnabled!==false} onChange={e=>setRet('exchangeEnabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Offer exchanges</b></span></label>
   <label htmlFor="gen-ret-instructions">Return instructions (sent on approval)</label>
   <textarea id="gen-ret-instructions" className="input" rows={2} maxLength={1000} placeholder="Send items to… with your order number inside."
    value={ret.instructions||''} onChange={e=>setRet('instructions',e.target.value)}/>
   <label htmlFor="gen-return-policy">Return / exchange policy</label>
   <textarea id="gen-return-policy" className="input" rows={3} maxLength={5000} placeholder="e.g. 7-day exchange for damaged items…" value={s.returnPolicy||''} onChange={e=>set('returnPolicy',e.target.value)}/>
  </>,'minimum order return exchange policy')}

  {section('Selling','One home each — edit there.',<>
   <div className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.25)'}}>
    <span style={{flex:'1 1 220px',minWidth:0}}><b>Payments · COD & bank</b><br/><span className="muted" style={{fontSize:13}}>{'Cash on Delivery '+(s.codEnabled===false?'off':'on')+' · Bank transfer '+(s.bankTransferEnabled?(String(s.bankDetails||'').trim()?'on':'on, but bank details missing — customers cannot pay by bank'):'off')}</span></span>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/payments`}>Open</Link></div>
   <div className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.25)'}}>
    <span style={{flex:'1 1 220px',minWidth:0}}><b>Shipping</b><br/><span className="muted" style={{fontSize:13}}>{'Fee '+(s.shippingFee??250)+' · Free over '+(Number(s.freeShippingOver)>0?s.freeShippingOver:'off')}</span></span>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/shipping`}>Open</Link></div>
   <div className="row between" style={{flexWrap:'wrap',gap:8,padding:'10px 0',borderTop:'1px solid rgba(101,163,13,.25)'}}>
    <span style={{flex:'1 1 220px',minWidth:0}}><b>Taxes</b><br/><span className="muted" style={{fontSize:13}}>{s.taxEnabled?((s.taxLabel||'Tax')+' '+(s.taxPercent||0)+'%'):'Off'}</span></span>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/taxes`}>Open</Link></div>
  </>,'shipping delivery tax gst vat cod cash on delivery bank transfer iban account payments')}

  {section('Store availability','',<>
   {toggle('storeOpen','Store is open','When off, visitors see your paused message and checkout is blocked.')}
   {!s.storeOpen&&<><label htmlFor="gen-paused">Paused message</label>
    <input id="gen-paused" className="input" maxLength={300} value={s.pausedMessage||''} onChange={e=>set('pausedMessage',e.target.value)}/></>}
  </>,'open pause closed paused message')}

  {section('SEO & social links','',<>
   <div className="form-grid">
    {text('seoTitle','SEO title','Defaults to your store name')}
    {text('ogImage','Social image URL','https://… shown when your store is shared')}
    {text('googleVerification','Google Search Console code','From the HTML tag verification method')}
    {text('bingVerification','Bing Webmaster code','msvalidate.01 content value')}
    {text('instagramUrl','Instagram URL','https://instagram.com/yourstore')}
    {text('facebookUrl','Facebook URL','https://facebook.com/yourstore')}
    {text('tiktokUrl','TikTok URL','https://tiktok.com/@yourstore')}
   </div>
   <label htmlFor="gen-seo-description">SEO description</label>
   <textarea id="gen-seo-description" className="input" rows={2} maxLength={300} value={s.seoDescription||''} onChange={e=>set('seoDescription',e.target.value)}/>
   <p className="muted" style={{fontSize:13,marginTop:12}}>Your store files:{' '}
    <a href={`/s/${encodeURIComponent(slug)}/sitemap.xml`} target="_blank" rel="noreferrer" style={tapLink}>sitemap.xml</a>{' · '}
    <a href={`/s/${encodeURIComponent(slug)}/robots.txt`} target="_blank" rel="noreferrer" style={tapLink}>robots.txt</a>
    {' '}— submit the sitemap in Google Search Console.</p>
  </>,'seo google search console sitemap robots instagram facebook tiktok')}

  {section('Pixels & analytics','Storefront only.',<>
   <p className="muted" style={{fontSize:13,marginTop:0}}>Meta Pixel: <a href="#settings-meta-pixel" style={{...tapLink,fontWeight:700}}>Meta Pixel card ↓</a> — one place only, so disconnecting there really turns it off.</p>
   <div className="form-grid">
    {text('tiktokPixelId','TikTok Pixel ID','CXXXXXXXXXXXXXXXXXXX')}
    {text('gaId','Google Analytics ID (GA4)','G-XXXXXXXXXX')}
    {text('gtmId','Google Tag Manager ID','GTM-XXXXXXX')}
   </div>
   <PixelStatus tiktokPixelId={s.tiktokPixelId} gaId={s.gaId} gtmId={s.gtmId}/></>,'meta facebook tiktok pixel ga4 google analytics gtm tag manager')}

  {/* Result by the Save bar tapped — was at the form top, screens away. */}
  {warn&&<div role="alert" style={{margin:'20px 0 0',padding:'10px 12px',borderRadius:10,background:'#fef3c7',color:'#92400e',fontWeight:600}}>{warn}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:20}}>{err}</div>}
  <div className={`row${dirty||busy?' set-savebar':''}`} role="status" style={{marginTop:20,gap:12,alignItems:'center',
   flexWrap:'wrap',padding:'10px 14px',borderRadius:16,background:'rgba(255,255,255,.92)',
   border:'1px solid rgba(132,204,22,.45)',boxShadow:'0 12px 30px rgba(80,110,40,.16)',backdropFilter:'blur(10px)'}}>
   <button className="btn" style={{minHeight:48}} disabled={busy||!dirty||problems.length>0}>{busy?'Saving…':'Save settings'}</button>
   <SaveStatus dirty={dirty} busy={busy}/>
   {problems.filter(p=>!/^WhatsApp number/.test(p)||(q&&!matchesSettingsQuery('name category email phone whatsapp address city country currency timezone',q))).length>0&&<span role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13}}>{problems.filter(p=>!/^WhatsApp number/.test(p)||(q&&!matchesSettingsQuery('name category email phone whatsapp address city country currency timezone',q))).join(' ')}</span>}
   <span className="muted" style={{fontSize:13}}>Save = live straight away.</span>
  </div>

  {role==='owner'&&(!q||matchesSettingsQuery('danger zone delete store remove close',q))&&<section className="card" style={{marginTop:28,borderColor:'#fecaca'}}>
   <h3 style={{marginTop:0,color:'#b91c1c'}}>Danger zone</h3>
   <p className="muted"><b>Pause</b> above hides the store, undo anytime. <b>Delete</b> is permanent — everything is removed. Type <b>{slug}</b> and enter your password to confirm.</p>
   <label htmlFor="gen-delete-confirm">Type {slug} to confirm delete</label>
   <div className="row" style={{gap:12,flexWrap:'wrap'}}>
    <input id="gen-delete-confirm" className="input" style={{maxWidth:320,flex:'1 1 200px',minWidth:0}} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={slug} value={confirmSlug} onChange={e=>setConfirmSlug(e.target.value)}/>
    <input id="gen-delete-password" aria-label="Your account password" className="input" style={{maxWidth:320,flex:'1 1 200px',minWidth:0}} type="password" autoComplete="current-password" maxLength={200} placeholder="Your password" value={delPassword} onChange={e=>setDelPassword(e.target.value)}/>
    <button type="button" className="btn danger" style={{minHeight:44}} disabled={busy||confirmSlug!==slug||!delPassword} onClick={deleteStore}>Delete store</button>
   </div>
   {delErr&&<div className="error" role="alert" style={{marginTop:12}}>{delErr}</div>}
  </section>}
 </form>;
}
