'use client';
import CustomSelect from './custom-select';
// Agent 27 — full store settings form (replaces the minimal SettingsForm in
// theme-editor.tsx for the settings page; that export stays for compatibility).
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {STORE_TIMEZONES} from '@/lib/store-settings';
import {STORE_CATEGORY_OPTIONS} from '@/lib/store-categories';
import {PhoneInput,CurrencySelect,CountrySelect} from './country-select';
import {parseRegionRatesText,regionRatesToText} from '@/lib/tax-settings';
import {TaxPreview} from '@/components/tax-preview';
import {PixelStatus} from '@/components/pixel-status';
import {matchesSettingsQuery} from '@/lib/settings-search';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

type Props={slug:string;role?:string;name:string;category:string;description:string;plan:string;status:string;initial:any};
// Meta Pixel is owned by the MetaPixelConnect card below this form (connect /
// CAPI token / disconnect). Never send metaPixelId/metaCapiToken from here:
// a stale copy would resurrect a disconnected pixel on the next settings save,
// and the server merge preserves the stored value when the key is absent.
const stripMeta=(o:any)=>{const{metaPixelId:_,metaCapiToken:__,metaCapiTokenEnc:___,domainToken:____, ...rest}=o||{};return rest;};
export function StoreSettingsForm({slug,role,name,category,description,plan,status,initial}:Props){
 const router=useRouter();
 const [storeName,setStoreName]=useState(name);
 const [cat,setCat]=useState(category||'General');
 const [desc,setDesc]=useState(description||'');
 const [s,setS]=useState<any>(initial);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const [busy,setBusy]=useState(false);const [confirmSlug,setConfirmSlug]=useState('');
 const [query,setQuery]=useState('');
 const set=(k:string,v:any)=>setS((p:any)=>({...p,[k]:v}));
 const ret=s.returns||{}; const setRet=(k:string,v:any)=>setS((p:any)=>({...p,returns:{...(p.returns||{}),[k]:v}}));
 // Snapshot the state as the form actually initialised it (category/description
 // defaults applied) and refresh it after a successful save with the server's
 // normalised settings — otherwise the form stays "dirty" forever after saving.
 const [snapshot,setSnapshot]=useState(()=>JSON.stringify({name,category:category||'General',description:description||'',initial:stripMeta(initial)}));
 const dirty=JSON.stringify({name:storeName,category:cat,description:desc,initial:stripMeta(s)})!==snapshot;
 const num=(k:string,label:string,hint?:string)=>(
  <div><label>{label}</label>
   <input className="input" type="number" min={0} value={s[k]??0} onChange={e=>set(k,e.target.value)}/>
   {hint&&<p className="muted" style={{fontSize:12,marginTop:4}}>{hint}</p>}</div>);
 const text=(k:string,label:string,ph='')=>(
  <div><label>{label}</label><input className="input" placeholder={ph} value={s[k]||''} onChange={e=>set(k,e.target.value)}/></div>);
 const toggle=(k:string,label:string,hint:string)=>(
  <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'14px 0'}}>
   <input type="checkbox" checked={!!s[k]} onChange={e=>set(k,e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
   <span><b>{label}</b><span className="muted" style={{display:'block',fontSize:13}}>{hint}</span></span></label>);

 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  if(Number(s.codMinOrder)>0&&Number(s.codMaxOrder)>0&&Number(s.codMinOrder)>Number(s.codMaxOrder)){
   setErr('COD minimum order cannot be higher than the COD maximum order.');return;}
  setBusy(true);setMsg('');setErr('');
  const settings={...stripMeta(s),
   shippingFee:Math.max(0,Number(s.shippingFee)||0),
   freeShippingOver:Math.max(0,Number(s.freeShippingOver)||0),
   taxPercent:Math.min(100,Math.max(0,Number(s.taxPercent)||0)),
   taxRegionRates:parseRegionRatesText(s.taxRegionRatesText??regionRatesToText(s.taxRegionRates)),
   minOrderAmount:Math.max(0,Number(s.minOrderAmount)||0),lowStockThreshold:Math.min(100000,Math.max(0,Math.floor(Number(s.lowStockThreshold??5)||0))),
   codFee:Math.max(0,Number(s.codFee)||0),codMinOrder:Math.max(0,Number(s.codMinOrder)||0),codMaxOrder:Math.max(0,Number(s.codMaxOrder)||0)};
  try{
   const r=await fetch(`/api/dashboard/${slug}/store-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:storeName,category:cat,description:desc,settings})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){const saved=d.settings||settings;setS(saved);
    setSnapshot(JSON.stringify({name:storeName,category:cat,description:desc,initial:stripMeta(saved)}));
    setMsg('Settings saved. Your storefront now uses these values.');router.refresh();}
   else setErr(humanError({status:r.status,server:d.error,permissionFrom:'the store owner/admin'}));
  }catch{setErr(NETWORK_ERROR());}
  setBusy(false);
 }
 async function deleteStore(){
  if(busy||confirmSlug!==slug)return;
  setBusy(true);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/store-settings`,{method:'DELETE',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmSlug})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){router.push('/dashboard');router.refresh();return;}
   setErr(humanError({status:r.status,server:d.error,action:'Delete',permissionFrom:'the store owner (only the owner can delete)',dataSafe:'Your store was NOT deleted — everything is still there.'}));
  }catch{setErr('Delete didn\'t go through — connection problem. Your store was NOT deleted.');}
  setBusy(false);
 }
 const q=query.trim().toLowerCase();
 const section=(title:string,sub:string,children:React.ReactNode,keywords='')=>{
  if(q&&!matchesSettingsQuery(title+' '+sub+' '+keywords,q))return null;
  const id='settings-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  return <section id={id} className="card" style={{marginTop:20,scrollMarginTop:90}}>
   <h3 style={{marginTop:0}}>{title}</h3><p className="muted" style={{marginTop:-8}}>{sub}</p>{children}</section>;};
 const SECTIONS:[string,string][]=[['General','name category email phone whatsapp address city country currency timezone'],
  ['Shipping, tax & orders','shipping fee free delivery tax gst vat minimum order return exchange policy'],
  ['Payments','cod cash on delivery bank transfer iban account'],
  ['Store availability','open pause closed paused message'],
  ['SEO & social links','seo google search console sitemap robots instagram facebook tiktok'],
  ['Pixels & analytics','meta facebook tiktok pixel ga4 google analytics gtm tag manager']];
 const visibleSections=SECTIONS.filter(([t,k])=>matchesSettingsQuery(t+' '+k,q));

 return <form onSubmit={save}>
  {msg&&<div className="success" style={{}}>{msg}</div>}
  {err&&<div className="error" style={{}}>{err}</div>}
  {status==='suspended'&&<div className="error" role="alert" style={{}}>
   <b>Store suspended by the Storvia owner.</b> Customers cannot open your storefront or order.
   Your products, orders and settings are safe and you can still edit here.
   This is reversible — ask Storvia support to reactivate: <Link href="/support" style={{fontWeight:700}}>Contact support</Link>.</div>}
  <div style={{marginTop:16}}>
   <input className="input" type="search" aria-label="Search general settings on this page" placeholder="Search this page — e.g. bank, tax, pixel, shipping…"
    value={query} onChange={e=>setQuery(e.target.value)}/>
   <nav className="row" style={{gap:8,flexWrap:'wrap',marginTop:10}} aria-label="Settings sections">
    {visibleSections.map(([t])=><a key={t} className="pill" href={'#settings-'+t.toLowerCase().replace(/[^a-z0-9]+/g,'-')}>{t}</a>)}
    {/* No Checkout pill: it duplicated the Settings left tab. */}
   </nav>
   {q&&visibleSections.length===0&&<p className="muted" role="status">No settings match “{query}”. <button type="button" className="btn small secondary" onClick={()=>setQuery('')}>Clear search</button></p>}
  </div>

  {section('General','How your store appears and how customers reach you.',<>
   <div className="form-grid">
    <div><label>Store name</label><input className="input" required minLength={2} maxLength={80} value={storeName} onChange={e=>setStoreName(e.target.value)}/></div>
    <div><label>Category</label><CustomSelect className="input" value={cat} searchable menuWidth={320}
     searchPlaceholder="Search category…" aria-label="Category" onChange={e=>setCat(e.target.value)}>
     {STORE_CATEGORY_OPTIONS.map(c=><option key={c.key} value={c.key} data-short={`${c.icon} ${c.label}`}>{c.icon} {c.label} — {c.blurb}</option>)}
     {!STORE_CATEGORY_OPTIONS.some(c=>c.key===cat)&&<option value={cat}>{cat}</option>}
    </CustomSelect></div>
    <div><label>Your store link</label><input className="input" value={`/s/${slug}`} readOnly disabled/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>Change your store link or add a custom domain in <Link href={`/dashboard/${slug}/settings/domains`}>Settings → Domains</Link>. <Link href={`/s/${slug}`} target="_blank">Open storefront</Link></p></div>
    <div><label>Plan</label><input className="input" value={plan||'trial'} readOnly disabled/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>See Settings → Billing for your plan and free-month days.</p></div>
   </div>
   <label>Description</label><textarea className="input" rows={3} maxLength={5000} value={desc} onChange={e=>setDesc(e.target.value)}/>
   <div className="form-grid">
    {text('email','Store email','orders@yourstore.com')}
    <div><label>Phone</label><PhoneInput value={s.phone||''} onChange={v=>set('phone',v)}/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>Shown to customers on your store. Leave blank to hide.</p></div>
    <div><label>WhatsApp</label><PhoneInput format="digits" value={s.whatsapp||''} onChange={v=>set('whatsapp',v)}/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>Customers tap this to message you. Use a number you answer.</p></div>
    {text('address','Address')}{text('city','City')}
    <div><label>Country</label><CountrySelect valueMode="name" value={s.country||'Pakistan'} onChange={v=>set('country',v)}/></div>
    <div><label>Currency</label><CurrencySelect value={s.currency||'PKR'} onChange={v=>set('currency',v)}/></div>
    <div><label>Timezone</label><CustomSelect className="input" value={s.timezone||'Asia/Karachi'} onChange={e=>set('timezone',e.target.value)}>
     {STORE_TIMEZONES.map(t=><option key={t} value={t}>{t}</option>)}</CustomSelect></div>
   </div></>,'name category email phone whatsapp address city country currency timezone')}

  {section('Shipping, tax & orders','These values are used at checkout for every order.',<>
   <div className="form-grid">
    {num('shippingFee','Shipping fee')}
    {num('freeShippingOver','Free shipping over','Set 0 to turn the free-shipping threshold off.')}
    {num('minOrderAmount','Minimum order amount','Set 0 for no minimum.')}
    {num('lowStockThreshold','Low-stock threshold','Items at or below this show as low stock. Per-item override in Inventory.')}
    {text('deliveryEstimate','Delivery estimate','2-4 business days')}
   </div>
   {toggle('taxEnabled','Charge tax','When off, no tax is added at checkout (rate below is kept).')}
   {!!s.taxEnabled&&<>
    <div className="form-grid">
     {num('taxPercent','Tax rate %','Applied to the discounted subtotal.')}
     {text('taxLabel','Tax name','GST / VAT / Sales Tax')}
     {text('taxId','Tax ID / NTN (optional)','Shown on invoices')}
    </div>
    {toggle('taxInclusive','Prices already include tax','Tax is extracted from your prices for reporting, not added on top.')}
    {toggle('taxOnShipping','Charge tax on shipping too','Includes the shipping fee in the taxable amount.')}
    <label>Region tax rates (optional, one per line — overrides the rate above for that city/country)</label>
    <textarea className="input" rows={3} placeholder={'Lahore: 5\nKarachi: 13'} value={s.taxRegionRatesText??regionRatesToText(s.taxRegionRates)} onChange={e=>set('taxRegionRatesText',e.target.value)}/>
    <TaxPreview s={s}/>
   </>}
   <h4 style={{margin:'18px 0 4px'}}>Return rules</h4>
   <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0'}}>
    <input type="checkbox" checked={ret.enabled!==false} onChange={e=>setRet('enabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Accept returns</b></span></label>
   <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0'}}>
    <input type="checkbox" checked={ret.selfServe!==false} onChange={e=>setRet('selfServe',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Customers can request returns</b><span className="muted" style={{display:'block',fontSize:13}}>From the order tracking page, with order number + email/phone.</span></span></label>
   <div className="form-grid">
    <div><label>Return window (days, 0 = unlimited)</label>
     <input className="input" type="number" min={0} value={ret.windowDays??7} onChange={e=>setRet('windowDays',Number(e.target.value))}/></div>
    <div><label>Restocking fee %</label>
     <input className="input" type="number" min={0} max={100} step="0.1" value={ret.restockingFeePercent??0} onChange={e=>setRet('restockingFeePercent',Number(e.target.value))}/></div>
    <div><label>Return shipping</label>
     <CustomSelect className="input" value={ret.returnShippingPayer||'customer'} onChange={e=>setRet('returnShippingPayer',e.target.value)}>
      <option value="customer">Customer pays</option><option value="seller">Free (seller pays)</option>
      <option value="flat">Flat fee deducted</option></CustomSelect></div>
    {(ret.returnShippingPayer||'customer')==='flat'&&<div><label>Flat return fee ({s.currency||'PKR'}, deducted from refund)</label>
     <input className="input" type="number" min={0} step="0.01"
      value={((ret.returnShippingFeeMinor??0)/(['JPY','KRW','VND'].includes(String(s.currency||'PKR').toUpperCase())?1:100))||''}
      placeholder="0"
      onChange={e=>setRet('returnShippingFeeMinor',Math.round((Number(e.target.value)||0)*(['JPY','KRW','VND'].includes(String(s.currency||'PKR').toUpperCase())?1:100)))}/></div>}
    <div><label>Store credit expiry (days, 0 = never)</label>
     <input className="input" type="number" min={0} value={ret.storeCreditExpiryDays??0} onChange={e=>setRet('storeCreditExpiryDays',Number(e.target.value))}/></div>
   </div>
   <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0'}}>
    <input type="checkbox" checked={ret.storeCreditEnabled!==false} onChange={e=>setRet('storeCreditEnabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Offer store credit</b></span></label>
   <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'10px 0'}}>
    <input type="checkbox" checked={ret.exchangeEnabled!==false} onChange={e=>setRet('exchangeEnabled',e.target.checked)} style={{width:22,height:22}}/>
    <span><b>Offer exchanges</b></span></label>
   <label>Return instructions (sent on approval)</label>
   <textarea className="input" rows={2} maxLength={1000} placeholder="Send items to… with your order number inside."
    value={ret.instructions||''} onChange={e=>setRet('instructions',e.target.value)}/>
   <label>Return / exchange policy</label>
   <textarea className="input" rows={3} maxLength={5000} placeholder="e.g. 7-day exchange for damaged items…" value={s.returnPolicy||''} onChange={e=>set('returnPolicy',e.target.value)}/>
  </>,'shipping fee free delivery tax gst vat minimum order return exchange policy')}

  {section('Payments','At least one payment method must stay on while the store is open.',<>
   {toggle('codEnabled','Cash on Delivery','Customers pay in cash when the order arrives.')}
   {s.codEnabled&&<><div className="form-grid">
    {num('codFee',`COD fee (${s.currency||'PKR'})`,'Extra charge added to Cash on Delivery orders. Set 0 for no fee.')}
    {num('codMinOrder','COD minimum order','On the discounted items total, before shipping. Set 0 for no minimum.')}
    {num('codMaxOrder','COD maximum order','On the discounted items total, before shipping. Above this, customers must pay another way. Set 0 for no maximum.')}
   </div>
   {Number(s.codMinOrder)>0&&Number(s.codMaxOrder)>0&&Number(s.codMinOrder)>Number(s.codMaxOrder)&&
    <p className="error" role="alert">COD minimum is higher than COD maximum — fix this to save.</p>}
   <label>COD instructions for customers</label>
   <textarea className="input" rows={2} maxLength={1000} placeholder="e.g. Please keep exact cash ready. Our rider will call before arriving." value={s.codInstructions||''} onChange={e=>set('codInstructions',e.target.value)}/></>}
   {toggle('bankTransferEnabled','Bank transfer','Show your bank details at checkout for advance payment.')}
   {s.bankTransferEnabled&&<><label>Bank account details</label>
    <p className="muted" style={{fontSize:12,margin:'2px 0 6px'}}>Shown to customers at checkout so they can pay you. Double-check the account/IBAN — wrong digits send money to the wrong account.</p>
    <textarea className="input" rows={3} maxLength={2000} placeholder={'Bank name\nAccount title\nAccount / IBAN number'} value={s.bankDetails||''} onChange={e=>set('bankDetails',e.target.value)}/></>}
  </>,'cod cash on delivery bank transfer iban account')}

  {section('Store availability','Pause your store without deleting anything.',<>
   {toggle('storeOpen','Store is open','When off, visitors see your paused message and checkout is blocked.')}
   {!s.storeOpen&&<><label>Paused message</label>
    <input className="input" maxLength={300} value={s.pausedMessage||''} onChange={e=>set('pausedMessage',e.target.value)}/></>}
  </>,'open pause closed paused message')}

  {section('SEO & social links','Used for search results and your storefront footer.',<>
   <div className="form-grid">
    {text('seoTitle','SEO title','Defaults to your store name')}
    {text('ogImage','Social image URL','https://… shown when your store is shared')}
    {text('googleVerification','Google Search Console code','From the HTML tag verification method')}
    {text('bingVerification','Bing Webmaster code','msvalidate.01 content value')}
    {text('instagramUrl','Instagram URL','https://instagram.com/yourstore')}
    {text('facebookUrl','Facebook URL','https://facebook.com/yourstore')}
    {text('tiktokUrl','TikTok URL','https://tiktok.com/@yourstore')}
   </div>
   <label>SEO description</label>
   <textarea className="input" rows={2} maxLength={300} value={s.seoDescription||''} onChange={e=>set('seoDescription',e.target.value)}/>
   <p className="muted" style={{fontSize:13,marginTop:12}}>Your store files:{' '}
    <a href={`/s/${slug}/sitemap.xml`} target="_blank" rel="noreferrer">sitemap.xml</a>{' · '}
    <a href={`/s/${slug}/robots.txt`} target="_blank" rel="noreferrer">robots.txt</a>
    {' '}— submit the sitemap in Google Search Console.</p>
  </>,'seo google search console sitemap robots instagram facebook tiktok')}

  {section('Pixels & analytics','They load only on your storefront; a Purchase event fires on order confirmation.',<>
   <p className="muted" style={{fontSize:13,marginTop:0}}>Meta (Facebook) Pixel is connected in the Meta Pixel card below — one place only, so disconnecting there really turns it off.</p>
   <div className="form-grid">
    {text('tiktokPixelId','TikTok Pixel ID','CXXXXXXXXXXXXXXXXXXX')}
    {text('gaId','Google Analytics ID (GA4)','G-XXXXXXXXXX')}
    {text('gtmId','Google Tag Manager ID','GTM-XXXXXXX')}
   </div>
   <PixelStatus tiktokPixelId={s.tiktokPixelId} gaId={s.gaId} gtmId={s.gtmId}/></>,'meta facebook tiktok pixel ga4 google analytics gtm tag manager')}

  <div className="row" role="status" style={{position:'sticky',bottom:76,zIndex:5,marginTop:20,gap:12,alignItems:'center',
   flexWrap:'wrap',padding:'10px 14px',borderRadius:16,background:'rgba(255,255,255,.92)',
   border:'1px solid rgba(132,204,22,.45)',boxShadow:'0 12px 30px rgba(80,110,40,.16)',backdropFilter:'blur(10px)'}}>
   <button className="btn" style={{minHeight:48}} disabled={busy||!dirty}>{busy?'Saving…':dirty?'Save settings':'Saved ✓'}</button>
   <span style={{display:'inline-flex',alignItems:'center',gap:7,fontWeight:650,fontSize:13.5}}>
    <span aria-hidden="true" style={{width:10,height:10,borderRadius:'50%',flex:'none',
     background:busy?'#f59e0b':dirty?'#f59e0b':'#22c55e'}}/>
    {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>
   <span className="muted" style={{fontSize:12.5}}>Save = live on your storefront straight away. (Theme drafts are separate — they go live only when you publish.)</span>
  </div>

  {role==='owner'&&<section className="card" style={{marginTop:28,borderColor:'#fecaca'}}>
   <h3 style={{marginTop:0,color:'#b91c1c'}}>Danger zone</h3>
   <p className="muted"><b>Pause</b> (Store availability above) hides the store and can be undone anytime — nothing is lost.
   <b> Delete</b> is permanent: products, orders, customers and pages are removed and cannot be brought back.
   Only the store owner can delete. Type <b>{slug}</b> to confirm.</p>
   <div className="row" style={{gap:12}}>
    <input className="input" style={{maxWidth:320}} placeholder={slug} value={confirmSlug} onChange={e=>setConfirmSlug(e.target.value)}/>
    <button type="button" className="btn danger" disabled={busy||confirmSlug!==slug} onClick={deleteStore}>Delete store</button>
   </div>
  </section>}
 </form>;
}
