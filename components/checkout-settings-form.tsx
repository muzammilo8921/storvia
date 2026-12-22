'use client';
import CustomSelect from './custom-select';
// Agent 82 — Checkout settings form (glass-card dashboard style via shared classes).
import {useMemo,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import type {CheckoutSettings} from '@/lib/checkout-settings';

export function CheckoutSettingsForm({slug,initial}:{slug:string;initial:CheckoutSettings}){
 const router=useRouter();
 const [s,setS]=useState<CheckoutSettings>(initial);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const snapshot=useMemo(()=>JSON.stringify(initial),[]); // eslint-disable-line
 const dirty=JSON.stringify(s)!==snapshot;
 const set=(k:keyof CheckoutSettings,v:any)=>setS(p=>({...p,[k]:v}));
 const toggle=(k:keyof CheckoutSettings,label:string,hint:string)=>(
  <label style={{display:'flex',gap:12,alignItems:'flex-start',cursor:'pointer',margin:'14px 0'}}>
   <input type="checkbox" checked={!!s[k]} onChange={e=>set(k,e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
   <span><b>{label}</b><span className="muted" style={{display:'block',fontSize:13}}>{hint}</span></span></label>);
 const section=(title:string,sub:string,children:React.ReactNode)=>(
  <section className="card" style={{marginTop:20,maxWidth:860}}>
   <h3 style={{marginTop:0}}>{title}</h3><p className="muted" style={{marginTop:-8}}>{sub}</p>{children}</section>);

 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/checkout-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({checkout:s})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setS(d.checkout);setMsg('Checkout settings saved. Your storefront checkout now uses these rules.');router.refresh();}
   else setErr(d.error||'Failed to save.');
  }catch{setErr('Network error — settings were not saved.');}
  setBusy(false);
 }
 return <form onSubmit={save}>
  {msg&&<div className="success" style={{maxWidth:860}}>{msg}</div>}
  {err&&<div className="error" style={{maxWidth:860}}>{err}</div>}

  {section('Customer information','What customers must fill in to place an order. Email is always required — orders and tracking are tied to it.',<>
   {toggle('requirePhone','Require phone number','Turn off to make phone optional (Cash on Delivery stores usually keep this on).')}
   <label>Company name field</label>
   <CustomSelect className="input" style={{maxWidth:320}} value={s.companyField} onChange={e=>set('companyField',e.target.value)}>
    <option value="hidden">Hidden</option><option value="optional">Optional</option><option value="required">Required</option>
   </CustomSelect>
   {toggle('showOrderNote','Show order note','Lets customers add delivery instructions or a message.')}
   {s.showOrderNote&&<>
    {toggle('orderNoteRequired','Order note is required','Customers cannot place an order without writing a note.')}
    <label>Order note label</label>
    <input className="input" maxLength={80} value={s.orderNoteLabel} onChange={e=>set('orderNoteLabel',e.target.value)}/>
   </>}
  </>)}

  {section('Discounts & gift cards','Turn a field off to hide it at checkout and reject its codes on the server.',<>
   {toggle('allowDiscountCodes','Accept discount codes','Shows the discount-code field at checkout.')}
   {toggle('allowGiftCards','Accept gift cards','Shows the gift-card field at checkout.')}
  </>)}

  {section('Consent','Checkboxes customers see before placing an order.',<>
   {toggle('termsRequired','Require terms acceptance','Order button stays blocked until the customer ticks the box.')}
   {s.termsRequired&&<><label>Terms text</label>
    <input className="input" maxLength={300} value={s.termsText} onChange={e=>set('termsText',e.target.value)}/></>}
   {toggle('marketingOptInEnabled','Marketing opt-in','Adds an offers/updates checkbox; the choice is saved on the order note.')}
   {s.marketingOptInEnabled&&<>
    <label>Opt-in label</label>
    <input className="input" maxLength={120} value={s.marketingOptInLabel} onChange={e=>set('marketingOptInLabel',e.target.value)}/>
    {toggle('marketingOptInDefaultChecked','Pre-ticked by default','Leave off unless your customers expect it.')}
   </>}
  </>)}

  {section('Order limits','Protect stock from bulk or abusive orders. Enforced on the server, not just in the form.',<>
   <div className="form-grid">
    <div><label>Max quantity per item</label>
     <input className="input" type="number" min={1} max={99} value={s.maxQuantityPerItem}
      onChange={e=>set('maxQuantityPerItem',Math.min(99,Math.max(1,Number(e.target.value)||1)))}/></div>
    <div><label>Max items per order (0 = unlimited)</label>
     <input className="input" type="number" min={0} max={10000} value={s.maxItemsPerOrder}
      onChange={e=>set('maxItemsPerOrder',Math.max(0,Number(e.target.value)||0))}/></div>
   </div>
  </>)}

  {section('Messages','Shown to customers during and after checkout.',<>
   <label>Checkout notice (optional banner)</label>
   <input className="input" maxLength={300} placeholder="e.g. Eid orders ship after 3 days" value={s.checkoutNotice} onChange={e=>set('checkoutNotice',e.target.value)}/>
   <label>Thank-you message</label>
   <textarea className="input" rows={2} maxLength={500} value={s.thankYouMessage} onChange={e=>set('thankYouMessage',e.target.value)}/>
   <p className="muted" style={{fontSize:13}}>Payment methods, shipping fee, tax and minimum order live in <Link href={`/dashboard/${slug}/settings`}>Store settings</Link>. Preview: <Link href={`/s/${slug}/checkout`} target="_blank">your checkout page</Link>.</p>
  </>)}

  <div className="row" style={{marginTop:20,gap:12,alignItems:'center'}}>
   <button className="btn" disabled={busy||!dirty}>{busy?'Saving…':dirty?'Save checkout settings':'Saved'}</button>
   {dirty&&<span className="muted">You have unsaved changes.</span>}
  </div>
 </form>;
}
