'use client';
import CustomSelect from './custom-select';
// Agent 82 — Checkout settings form (glass-card dashboard style via shared classes).
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import type {CheckoutSettings} from '@/lib/checkout-settings';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';

export function CheckoutSettingsForm({slug,initial}:{slug:string;initial:CheckoutSettings}){
 const router=useRouter();
 const [s,setS]=useState<CheckoutSettings>(initial);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [snapshot,setSnapshot]=useState(()=>JSON.stringify(initial));
 const [tipText,setTipText]=useState(()=> (initial.tipPresets||[]).join(', '));
 const dirty=JSON.stringify(s)!==snapshot;
 // Blank labels / empty tip choices used to save silently: customers then
 // saw a required box with no words, or a tip section with nothing to tap.
 const tipTokens=tipText.split(',').map(n=>n.trim()).filter(Boolean);
 const problems=[
  ...(s.showOrderNote&&s.orderNoteRequired&&!s.orderNoteLabel.trim()?['Order note is required but its label is blank — customers will not know what to write.']:[]),
  ...(s.tipEnabled&&!s.tipLabel.trim()?['Tip label is blank — write what customers see, e.g. "Add a tip".']:[]),
  ...(s.tipEnabled&&!(s.tipPresets||[]).length&&!s.allowCustomTip?['Tips are on but there is no percentage and no custom amount — add one, or turn tips off.']:[]),
  ...(s.tipEnabled&&tipTokens.some(n=>!(Number(n)>=1&&Number(n)<=100))?['Tip percentages must be whole numbers from 1 to 100 — the rest are dropped when saved.']:[]),
  ...(s.tipEnabled&&tipTokens.length>5?['Only the first 5 tip percentages are saved — remove the extra ones.']:[]),
  ...(s.termsRequired&&!s.termsText.trim()?['Terms are required but the terms text is blank — customers must tick a box that says nothing.']:[]),
  ...(s.marketingOptInEnabled&&!s.marketingOptInLabel.trim()?['Marketing opt-in label is blank — customers will not know what they are agreeing to.']:[]),
 ];
 useUnsavedGuard(dirty,'checkout settings');
 const set=(k:keyof CheckoutSettings,v:any)=>setS(p=>({...p,[k]:v}));
 const toggle=(k:keyof CheckoutSettings,label:string,hint:string)=>(
  <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'6px 0',minHeight:44}}>
   <input type="checkbox" checked={!!s[k]} onChange={e=>set(k,e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
   <span><b>{label}</b><span className="muted" style={{display:'block',fontSize:13}}>{hint}</span></span></label>);
 const section=(title:string,sub:string,children:React.ReactNode)=>(
  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>{title}</h3><p className="muted" style={{marginTop:-8}}>{sub}</p>{children}</section>);

 async function save(e:React.FormEvent){
  e.preventDefault();if(busy||problems.length)return;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/checkout-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({checkout:s})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setS(d.checkout);setSnapshot(JSON.stringify(d.checkout));setTipText((d.checkout.tipPresets||[]).join(', '));setMsg('Checkout settings saved. Your storefront checkout now uses these rules.');router.refresh();}
   else setErr(humanError({status:r.status,server:d.error}));
  }catch{setErr(NETWORK_ERROR());}
  setBusy(false);
 }
 return <form onSubmit={save}>
  {msg&&<div className="success" style={{}}>{msg}</div>}
  {err&&<div className="error" role="alert">{err}</div>}

  {section('Customer information','What customers must fill in to place an order. Cash on Delivery: phone is always required, email optional. Prepaid: email required for order updates.',<>
   {toggle('requirePhone','Require phone number','For prepaid orders. Cash on Delivery always requires a phone — the rider calls it.')}
   {!s.requirePhone&&<p role="status" style={{fontWeight:700,fontSize:13}}>Prepaid customers can skip phone. Cash on Delivery customers still must give one.</p>}
   <label htmlFor="co-company">Company name field</label>
   <CustomSelect id="co-company" className="input" style={{maxWidth:320}} value={s.companyField} onChange={e=>set('companyField',e.target.value)}>
    <option value="hidden">Hidden</option><option value="optional">Optional</option><option value="required">Required</option>
   </CustomSelect>
   {toggle('showCartNote','Show cart note','Note field on the cart page; carried into checkout and saved on the order.')}
   {toggle('showOrderNote','Show order note','Lets customers add delivery instructions or a message at checkout.')}
   {s.showOrderNote&&<>
    {toggle('orderNoteRequired','Order note is required','Customers cannot place an order without writing a note.')}
    <label htmlFor="co-note-label">Order note label</label>
    <input id="co-note-label" className="input" maxLength={80} value={s.orderNoteLabel} onChange={e=>set('orderNoteLabel',e.target.value)}/>
   </>}
  </>)}

  {section('Discounts & gift cards','Turn a field off to hide it at checkout and reject its codes on the server.',<>
   {toggle('allowDiscountCodes','Accept discount codes','Shows the discount-code field at checkout.')}
   {toggle('allowGiftCards','Accept gift cards','Shows the gift-card field at checkout.')}
  </>)}

  {section('Tip & gift options','Optional extras customers can add at checkout. Amounts are added to the exact total on the server and shown as their own lines on the order.',<>
   {toggle('tipEnabled','Accept tips','Shows tip percentage buttons at checkout. Percentage is of the discounted items subtotal.')}
   {s.tipEnabled&&<>
    <label htmlFor="co-tip-label">Tip label</label>
    <input id="co-tip-label" className="input" maxLength={60} value={s.tipLabel} onChange={e=>set('tipLabel',e.target.value)}/>
    <label htmlFor="co-tip-presets">Tip percentages (comma separated, up to 5)</label>
    <input id="co-tip-presets" className="input" inputMode="numeric" value={tipText} placeholder="5, 10, 15"
     onChange={e=>{setTipText(e.target.value);set('tipPresets',[...new Set(e.target.value.split(',').map(n=>Math.floor(Number(n.trim()))).filter(n=>n>=1&&n<=100))].sort((a,b)=>a-b).slice(0,5));}}/>
    <p className="muted" style={{fontSize:12,marginTop:4}}>Saved as: {(s.tipPresets||[]).length?(s.tipPresets||[]).map(n=>n+'%').join(', '):'none — add at least one, or turn tips off.'}</p>
    {toggle('allowCustomTip','Allow custom tip amount','Customers can type their own amount instead of a percentage.')}
   </>}
   {toggle('giftMessageEnabled','Gift message','Lets customers add a gift message, saved on the order for packing.')}
   {toggle('giftWrapEnabled','Gift wrap','Adds a gift-wrap checkbox at checkout.')}
   {s.giftWrapEnabled&&<><label htmlFor="co-gift-fee">Gift wrap fee (0 = free)</label>
    <input id="co-gift-fee" className="input" type="number" min={0} step="0.01" style={{maxWidth:220}} value={s.giftWrapFee}
     onChange={e=>set('giftWrapFee',Math.max(0,Number(e.target.value)||0))}/></>}
  </>)}

  {section('Consent','Checkboxes customers see before placing an order.',<>
   {toggle('termsRequired','Require terms acceptance','Order button stays blocked until the customer ticks the box.')}
   {s.termsRequired&&<><label htmlFor="co-terms">Terms text</label>
    <input id="co-terms" className="input" maxLength={300} value={s.termsText} onChange={e=>set('termsText',e.target.value)}/></>}
   {toggle('marketingOptInEnabled','Marketing opt-in','Adds an offers/updates checkbox; the choice is saved on the order note.')}
   {s.marketingOptInEnabled&&<>
    <label htmlFor="co-optin">Opt-in label</label>
    <input id="co-optin" className="input" maxLength={120} value={s.marketingOptInLabel} onChange={e=>set('marketingOptInLabel',e.target.value)}/>
    {toggle('marketingOptInDefaultChecked','Pre-ticked by default','Leave off unless your customers expect it.')}
   </>}
  </>)}

  {section('Order limits','Protect stock from bulk or abusive orders. Enforced on the server, not just in the form.',<>
   <div className="form-grid">
    <div><label htmlFor="co-max-qty">Max quantity per item</label>
     <input id="co-max-qty" className="input" type="number" min={1} max={99} value={s.maxQuantityPerItem}
      onChange={e=>set('maxQuantityPerItem',Math.min(99,Math.max(1,Number(e.target.value)||1)))}/></div>
    <div><label htmlFor="co-max-items">Max items per order (0 = unlimited)</label>
     <input id="co-max-items" className="input" type="number" min={0} max={10000} value={s.maxItemsPerOrder}
      onChange={e=>set('maxItemsPerOrder',Math.max(0,Number(e.target.value)||0))}/></div>
   </div>
  </>)}

  {section('Messages','Shown to customers during and after checkout.',<>
   <label htmlFor="co-notice">Checkout notice (optional banner)</label>
   <input id="co-notice" className="input" maxLength={300} placeholder="e.g. Eid orders ship after 3 days" value={s.checkoutNotice} onChange={e=>set('checkoutNotice',e.target.value)}/>
   <label htmlFor="co-thanks">Thank-you message</label>
   <textarea id="co-thanks" className="input" rows={2} maxLength={500} value={s.thankYouMessage} onChange={e=>set('thankYouMessage',e.target.value)}/>
   <p style={{display:'flex',gap:8,flexWrap:'wrap',margin:'14px 0 0'}}>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${slug}/settings/payments`}>Payments</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${slug}/settings/shipping`}>Shipping</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${slug}/settings/taxes`}>Taxes</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/s/${slug}/checkout`} target="_blank">{dirty?'Preview saved checkout (unsaved edits not shown) ↗':'Preview checkout ↗'}</Link></p>
  </>)}

  {problems.length>0&&<div className="error" role="alert" style={{marginTop:20}}>{problems.map(p=><p key={p} style={{margin:'2px 0'}}>⚠ {p}</p>)}</div>}
  <div className="row" style={{marginTop:20,gap:12,alignItems:'center'}}>
   <button className="btn" style={{minHeight:44}} disabled={busy||!dirty||problems.length>0}>{busy?'Saving…':problems.length?'Fix the above to save':dirty?'Save checkout settings':'Saved'}</button>
   <span role="status" style={{display:'inline-flex',alignItems:'center',gap:7,fontWeight:600}}>
    <span aria-hidden="true" style={{width:10,height:10,borderRadius:'50%',flex:'none',
     background:busy||dirty?'#f59e0b':'#22c55e'}}/>
    {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>
  </div>
 </form>;
}
