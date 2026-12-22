'use client';
import CustomSelect from './custom-select';
// Agent 27 — full store settings form (replaces the minimal SettingsForm in
// theme-editor.tsx for the settings page; that export stays for compatibility).
import {useMemo,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {STORE_CATEGORIES,STORE_CURRENCIES,STORE_TIMEZONES} from '@/lib/store-settings';
import {parseRegionRatesText,regionRatesToText} from '@/lib/tax-settings';
import {TaxPreview} from '@/components/tax-preview';
import {PixelStatus} from '@/components/pixel-status';

type Props={slug:string;name:string;category:string;description:string;plan:string;status:string;initial:any};
export function StoreSettingsForm({slug,name,category,description,plan,status,initial}:Props){
 const router=useRouter();
 const [storeName,setStoreName]=useState(name);
 const [cat,setCat]=useState(category||'General');
 const [desc,setDesc]=useState(description||'');
 const [s,setS]=useState<any>(initial);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 const [busy,setBusy]=useState(false);const [confirmSlug,setConfirmSlug]=useState('');
 const set=(k:string,v:any)=>setS((p:any)=>({...p,[k]:v}));
 const snapshot=useMemo(()=>JSON.stringify({name,category,description,initial}),[]); // eslint-disable-line
 const dirty=JSON.stringify({name:storeName,category:cat,description:desc,initial:s})!==snapshot;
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
  setBusy(true);setMsg('');setErr('');
  const settings={...s,
   shippingFee:Math.max(0,Number(s.shippingFee)||0),
   freeShippingOver:Math.max(0,Number(s.freeShippingOver)||0),
   taxPercent:Math.min(100,Math.max(0,Number(s.taxPercent)||0)),
   taxRegionRates:parseRegionRatesText(s.taxRegionRatesText??regionRatesToText(s.taxRegionRates)),
   minOrderAmount:Math.max(0,Number(s.minOrderAmount)||0),
   codFee:Math.max(0,Number(s.codFee)||0),codMinOrder:Math.max(0,Number(s.codMinOrder)||0),codMaxOrder:Math.max(0,Number(s.codMaxOrder)||0)};
  try{
   const r=await fetch(`/api/dashboard/${slug}/store-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:storeName,category:cat,description:desc,settings})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setS(d.settings);setMsg('Settings saved. Your storefront now uses these values.');router.refresh();}
   else setErr(d.error||'Failed to save.');
  }catch{setErr('Network error — settings were not saved.');}
  setBusy(false);
 }
 async function deleteStore(){
  if(busy||confirmSlug!==slug)return;
  setBusy(true);setErr('');
  const r=await fetch(`/api/dashboard/${slug}/store-settings`,{method:'DELETE',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmSlug})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){router.push('/dashboard');router.refresh();}
  else{setErr(d.error||'Could not delete store.');setBusy(false);}
 }
 const section=(title:string,sub:string,children:React.ReactNode)=>(
  <section className="card" style={{marginTop:20,maxWidth:860}}>
   <h3 style={{marginTop:0}}>{title}</h3><p className="muted" style={{marginTop:-8}}>{sub}</p>{children}</section>);

 return <form onSubmit={save}>
  {msg&&<div className="success" style={{maxWidth:860}}>{msg}</div>}
  {err&&<div className="error" style={{maxWidth:860}}>{err}</div>}
  {status==='suspended'&&<div className="error" style={{maxWidth:860}}>
   This store is suspended by the platform owner. Settings can be edited, but the storefront stays unavailable until it is reactivated.</div>}

  {section('General','How your store appears and how customers reach you.',<>
   <div className="form-grid">
    <div><label>Store name</label><input className="input" required minLength={2} maxLength={80} value={storeName} onChange={e=>setStoreName(e.target.value)}/></div>
    <div><label>Category</label><CustomSelect className="input" value={cat} onChange={e=>setCat(e.target.value)}>
     {STORE_CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}</CustomSelect></div>
    <div><label>Store URL</label><input className="input" value={`/s/${slug}`} readOnly disabled/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>Slug cannot change (existing links keep working). <Link href={`/s/${slug}`} target="_blank">Open storefront</Link></p></div>
    <div><label>Plan</label><input className="input" value={plan||'free'} readOnly disabled/>
     <p className="muted" style={{fontSize:12,marginTop:4}}>Plans are assigned by the platform owner.</p></div>
   </div>
   <label>Description</label><textarea className="input" rows={3} maxLength={5000} value={desc} onChange={e=>setDesc(e.target.value)}/>
   <div className="form-grid">
    {text('email','Store email','orders@yourstore.com')}
    {text('phone','Phone','0300 1234567')}
    {text('whatsapp','WhatsApp (with country code)','923001234567')}
    {text('address','Address')}{text('city','City')}{text('country','Country')}
    <div><label>Currency</label><CustomSelect className="input" value={s.currency||'Rs'} onChange={e=>set('currency',e.target.value)}>
     {STORE_CURRENCIES.map(c=><option key={c} value={c}>{c}</option>)}</CustomSelect></div>
    <div><label>Timezone</label><CustomSelect className="input" value={s.timezone||'Asia/Karachi'} onChange={e=>set('timezone',e.target.value)}>
     {STORE_TIMEZONES.map(t=><option key={t} value={t}>{t}</option>)}</CustomSelect></div>
   </div></>)}

  {section('Shipping, tax & orders','These values are used at checkout for every order.',<>
   <div className="form-grid">
    {num('shippingFee','Shipping fee')}
    {num('freeShippingOver','Free shipping over','Set 0 to turn the free-shipping threshold off.')}
    {num('minOrderAmount','Minimum order amount','Set 0 for no minimum.')}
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
   <label>Return / exchange policy</label>
   <textarea className="input" rows={3} maxLength={5000} placeholder="e.g. 7-day exchange for damaged items…" value={s.returnPolicy||''} onChange={e=>set('returnPolicy',e.target.value)}/>
  </>)}

  {section('Payments','At least one payment method must stay on while the store is open.',<>
   {toggle('codEnabled','Cash on Delivery','Customers pay in cash when the order arrives.')}
   {s.codEnabled&&<><div className="form-grid">
    {num('codFee','COD fee','Extra charge added to Cash on Delivery orders. Set 0 for no fee.')}
    {num('codMinOrder','COD minimum order','Set 0 for no minimum.')}
    {num('codMaxOrder','COD maximum order','Orders above this must pay another way. Set 0 for no maximum.')}
   </div>
   <label>COD instructions for customers</label>
   <textarea className="input" rows={2} maxLength={1000} placeholder="e.g. Please keep exact cash ready. Our rider will call before arriving." value={s.codInstructions||''} onChange={e=>set('codInstructions',e.target.value)}/></>}
   {toggle('bankTransferEnabled','Bank transfer','Show your bank details at checkout for advance payment.')}
   {s.bankTransferEnabled&&<><label>Bank account details</label>
    <textarea className="input" rows={3} maxLength={2000} placeholder={'Bank name\nAccount title\nAccount / IBAN number'} value={s.bankDetails||''} onChange={e=>set('bankDetails',e.target.value)}/></>}
  </>)}

  {section('Store availability','Pause your store without deleting anything.',<>
   {toggle('storeOpen','Store is open','When off, visitors see your paused message and checkout is blocked.')}
   {!s.storeOpen&&<><label>Paused message</label>
    <input className="input" maxLength={300} value={s.pausedMessage||''} onChange={e=>set('pausedMessage',e.target.value)}/></>}
  </>)}

  {section('SEO & social links','Used for search results and your storefront footer.',<>
   <div className="form-grid">
    {text('seoTitle','SEO title','Defaults to your store name')}
    {text('instagramUrl','Instagram URL','https://instagram.com/yourstore')}
    {text('facebookUrl','Facebook URL','https://facebook.com/yourstore')}
    {text('tiktokUrl','TikTok URL','https://tiktok.com/@yourstore')}
   </div>
   <label>SEO description</label>
   <textarea className="input" rows={2} maxLength={300} value={s.seoDescription||''} onChange={e=>set('seoDescription',e.target.value)}/>
  </>)}

  {section('Pixels & analytics','They load only on your storefront; a Purchase event fires on order confirmation.',<>
   <div className="form-grid">
    {text('metaPixelId','Meta (Facebook) Pixel ID','123456789012345')}
    {text('tiktokPixelId','TikTok Pixel ID','CXXXXXXXXXXXXXXXXXXX')}
    {text('gaId','Google Analytics ID (GA4)','G-XXXXXXXXXX')}
    {text('gtmId','Google Tag Manager ID','GTM-XXXXXXX')}
   </div>
   <PixelStatus metaPixelId={s.metaPixelId} tiktokPixelId={s.tiktokPixelId} gaId={s.gaId} gtmId={s.gtmId}/></>)}

  <div className="row" style={{marginTop:20,gap:12,alignItems:'center'}}>
   <button className="btn" disabled={busy||!dirty}>{busy?'Saving…':dirty?'Save settings':'Saved'}</button>
   {dirty&&<span className="muted">You have unsaved changes.</span>}
  </div>

  <section className="card" style={{marginTop:28,maxWidth:860,borderColor:'#fecaca'}}>
   <h3 style={{marginTop:0,color:'#b91c1c'}}>Danger zone</h3>
   <p className="muted">Deleting this store permanently removes its products, orders, customers and pages. Only the store owner can do this. Type <b>{slug}</b> to confirm.</p>
   <div className="row" style={{gap:12}}>
    <input className="input" style={{maxWidth:320}} placeholder={slug} value={confirmSlug} onChange={e=>setConfirmSlug(e.target.value)}/>
    <button type="button" className="btn danger" disabled={busy||confirmSlug!==slug} onClick={deleteStore}>Delete store</button>
   </div>
  </section>
 </form>;
}
