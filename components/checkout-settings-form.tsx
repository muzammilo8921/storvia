'use client';
import CustomSelect from './custom-select';
// Agent 82 — Checkout settings form (glass-card dashboard style via shared classes).
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {normalizeCheckoutSettings} from '@/lib/checkout-settings';
import type {CheckoutSettings} from '@/lib/checkout-settings';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';

export function CheckoutSettingsForm({slug,initial}:{slug:string;initial:CheckoutSettings}){
 const router=useRouter();
 // Corrupt stored fields (object label, text tipPresets) crashed the tab.
 const [init0]=useState<CheckoutSettings>(()=>normalizeCheckoutSettings(initial));
 const [s,setS]=useState<CheckoutSettings>(init0);
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [snapshot,setSnapshot]=useState(()=>JSON.stringify(init0));
 const [tipText,setTipText]=useState(()=> (init0.tipPresets||[]).join(', '));
 const [nums,setNums]=useState({gift:String(init0.giftWrapFee),qty:String(init0.maxQuantityPerItem),items:String(init0.maxItemsPerOrder)});
 const numBad=(v:string,min:number,max:number,int=false)=>{const n=Number(v);
   return v.trim()===''||!Number.isFinite(n)||n<min||n>max||(int&&!Number.isInteger(n))};
 // Typed tip text counts too: "5, 10, 10" dedupes to the saved presets,
 // so dirty stayed false — green "Saved", no guard, problem showing.
 const dirty=JSON.stringify(s)!==snapshot
   ||tipText.replace(/\s/g,'')!==(JSON.parse(snapshot).tipPresets||[]).join(',')
   ||nums.gift!==String(JSON.parse(snapshot).giftWrapFee)
   ||nums.qty!==String(JSON.parse(snapshot).maxQuantityPerItem)
   ||nums.items!==String(JSON.parse(snapshot).maxItemsPerOrder);
 // Blank labels / empty tip choices used to save silently: customers then
 // saw a required box with no words, or a tip section with nothing to tap.
 const tipTokens=tipText.split(',').map(n=>n.trim()).filter(Boolean);
 // Keyed so each problem sits under its own field, not only in a banner
 // at the very bottom of a long form. Numbers are checked as typed:
 // 150 max-qty used to silently become 99, a -50 gift fee became 0.
 const prob:Record<string,string>={};
 if(s.showOrderNote&&s.orderNoteRequired&&!s.orderNoteLabel.trim())prob.note='Order note is required but its label is blank — customers will not know what to write.';
 if(s.tipEnabled&&!s.tipLabel.trim())prob.tipLabel='Tip label is blank — write what customers see, e.g. "Add a tip".';
 if(s.tipEnabled&&!(s.tipPresets||[]).length&&!s.allowCustomTip)prob.tip='Tips are on but there is no percentage and no custom amount — add one, or turn tips off.';
 else if(s.tipEnabled&&tipTokens.some(n=>!(Number(n)>=1&&Number(n)<=100)||!Number.isInteger(Number(n))))prob.tip='Tip percentages must be whole numbers from 1 to 100.';
 else if(s.tipEnabled&&new Set(tipTokens.map(Number)).size!==tipTokens.length)prob.tip='Same tip percentage twice — customers would see duplicate buttons. Remove the repeat.';
 else if(s.tipEnabled&&tipTokens.length>5)prob.tip='Only the first 5 tip percentages are saved — remove the extra ones.';
 if(s.giftWrapEnabled&&numBad(nums.gift,0,100000))prob.gift='Gift wrap fee must be 0 to 100,000 (0 = free).';
 if(numBad(nums.qty,1,99,true))prob.qty='Max quantity per item must be a whole number from 1 to 99.';
 if(numBad(nums.items,0,10000,true))prob.items='Max items per order must be a whole number from 0 (unlimited) to 10,000.';
 if(s.termsRequired&&!s.termsText.trim())prob.terms='Terms are required but the terms text is blank — customers must tick a box that says nothing.';
 if(s.marketingOptInEnabled&&!s.marketingOptInLabel.trim())prob.optin='Marketing opt-in label is blank — customers will not know what they are agreeing to.';
 const problems=Object.values(prob);
 const probEl=(k:string)=>prob[k]?<p role="alert" style={{color:'#b91c1c',fontWeight:700,fontSize:13,margin:'4px 0'}}>{prob[k]}</p>:null;
 useUnsavedGuard(dirty,'checkout settings');
 const curRef=useRef('');curRef.current=JSON.stringify({s,tipText,nums});
 const lockRef=useRef(false);const msgRef=useRef<HTMLDivElement>(null);
 const set=(k:keyof CheckoutSettings,v:any)=>{setMsg('');setErr('');setS(p=>({...p,[k]:v}))};
 const toggle=(k:keyof CheckoutSettings,label:string,hint:string)=>(
  <label style={{display:'flex',gap:12,alignItems:'center',cursor:'pointer',margin:'6px 0',minHeight:44}}>
   <input type="checkbox" checked={!!s[k]} onChange={e=>set(k,e.target.checked)} style={{width:22,height:22,marginTop:2}}/>
   <span><b>{label}</b><span className="muted" style={{display:'block',fontSize:13}}>{hint}</span></span></label>);
 const section=(title:string,sub:string,children:React.ReactNode)=>(
  <section className="card" style={{marginTop:20}}>
   <h3 style={{marginTop:0}}>{title}</h3><p className="muted" style={{marginTop:-8}}>{sub}</p>{children}</section>);

 async function save(e:React.FormEvent){
  e.preventDefault();if(lockRef.current||problems.length)return;lockRef.current=true;
  const sentSnap=curRef.current;setBusy(true);setMsg('');setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/checkout-settings`,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({checkout:s})});
   const d=await r.json().catch(()=>({}));
   // 200 {} / ok:true with no checkout echo used to snapshot the sent
   // copy as Saved and clear dirty. Require the real echo.
   // Echo identity (next77): a flipped echo (phone rule inverted,
   // ghost notice) was adopted under "now uses these rules", eating
   // the typing. The echo must normalize to exactly what was sent
   // (same normalizer both sides: blank labels/tips default alike).
   const echoOk=r.ok&&d.ok===true&&d.checkout&&typeof d.checkout==='object'&&!Array.isArray(d.checkout)
    &&JSON.stringify(normalizeCheckoutSettings(d.checkout))===JSON.stringify(normalizeCheckoutSettings(s));
   if(echoOk){const saved=normalizeCheckoutSettings(d.checkout);setSnapshot(JSON.stringify(saved));
    // Typing during the save stays and stays dirty, not overwritten
    // by the sent snapshot under a "now uses these rules" banner.
    if(curRef.current===sentSnap){setS(saved);setTipText((saved.tipPresets||[]).join(', '));setNums({gift:String(saved.giftWrapFee),qty:String(saved.maxQuantityPerItem),items:String(saved.maxItemsPerOrder)});setMsg('Your storefront checkout now uses these rules.')}
    else setMsg('Saved — your newer edits are not saved yet. Tap Save again.');
    // Save disables itself once clean; focus fell to body.
    setTimeout(()=>{const a=document.activeElement;if(!a||!['INPUT','BUTTON','A','TEXTAREA','SELECT'].includes(a.tagName))msgRef.current?.focus();},350);
    router.refresh();}
   else if(r.ok&&d.ok!==false)setErr('That save could not be confirmed — your edits are still here and not saved yet. Tap Save again.');
   else setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined}));
  }catch{setErr(NETWORK_ERROR());}
  lockRef.current=false;setBusy(false);
 }
 return <form onSubmit={save}>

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
    <input id="co-note-label" className="input" maxLength={80} value={s.orderNoteLabel} onChange={e=>set('orderNoteLabel',e.target.value)}/>{probEl('note')}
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
    <input id="co-tip-label" className="input" maxLength={60} value={s.tipLabel} onChange={e=>set('tipLabel',e.target.value)}/>{probEl('tipLabel')}
    <label htmlFor="co-tip-presets">Tip percentages (comma separated, up to 5)</label>
    <input id="co-tip-presets" className="input" inputMode="numeric" value={tipText} placeholder="5, 10, 15"
     onChange={e=>{setMsg('');setErr('');setTipText(e.target.value);set('tipPresets',[...new Set(e.target.value.split(',').map(n=>Math.floor(Number(n.trim()))).filter(n=>n>=1&&n<=100))].sort((a,b)=>a-b).slice(0,5));}}/>
    {probEl('tip')}<p className="muted" style={{fontSize:12,marginTop:4}}>Saved as: {(s.tipPresets||[]).length?(s.tipPresets||[]).map(n=>n+'%').join(', '):'none — add at least one, or turn tips off.'}</p>
    {toggle('allowCustomTip','Allow custom tip amount','Customers can type their own amount instead of a percentage.')}
   </>}
   {toggle('giftMessageEnabled','Gift message','Lets customers add a gift message, saved on the order for packing.')}
   {toggle('giftWrapEnabled','Gift wrap','Adds a gift-wrap checkbox at checkout.')}
   {s.giftWrapEnabled&&<><label htmlFor="co-gift-fee">Gift wrap fee (0 = free)</label>
    <input id="co-gift-fee" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} step="0.01" style={{maxWidth:220}} value={nums.gift} aria-invalid={!!prob.gift}
     onChange={e=>{setMsg('');setErr('');setNums(n=>({...n,gift:e.target.value}));if(!numBad(e.target.value,0,100000))set('giftWrapFee',Number(e.target.value))}}/>{probEl('gift')}</>}
  </>)}

  {section('Consent','Checkboxes customers see before placing an order.',<>
   {toggle('termsRequired','Require terms acceptance','Order button stays blocked until the customer ticks the box.')}
   {s.termsRequired&&<><label htmlFor="co-terms">Terms text</label>
    <input id="co-terms" className="input" maxLength={300} value={s.termsText} onChange={e=>set('termsText',e.target.value)}/>{probEl('terms')}</>}
   {toggle('marketingOptInEnabled','Marketing opt-in','Adds an offers/updates checkbox; the choice is saved on the order note.')}
   {s.marketingOptInEnabled&&<>
    <label htmlFor="co-optin">Opt-in label</label>
    <input id="co-optin" className="input" maxLength={120} value={s.marketingOptInLabel} onChange={e=>set('marketingOptInLabel',e.target.value)}/>{probEl('optin')}
    {toggle('marketingOptInDefaultChecked','Pre-ticked by default','Leave off unless your customers expect it.')}
   </>}
  </>)}

  {section('Order limits','Protect stock from bulk or abusive orders. Enforced on the server, not just in the form.',<>
   <div className="form-grid">
    <div><label htmlFor="co-max-qty">Max quantity per item</label>
     <input id="co-max-qty" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={1} max={99} value={nums.qty} aria-invalid={!!prob.qty}
      onChange={e=>{setMsg('');setErr('');setNums(n=>({...n,qty:e.target.value}));if(!numBad(e.target.value,1,99,true))set('maxQuantityPerItem',Number(e.target.value))}}/>{probEl('qty')}</div>
    <div><label htmlFor="co-max-items">Max items per order (0 = unlimited)</label>
     <input id="co-max-items" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" min={0} max={10000} value={nums.items} aria-invalid={!!prob.items}
      onChange={e=>{setMsg('');setErr('');setNums(n=>({...n,items:e.target.value}));if(!numBad(e.target.value,0,10000,true))set('maxItemsPerOrder',Number(e.target.value))}}/>{probEl('items')}</div>
   </div>
  </>)}

  {section('Messages','Shown to customers during and after checkout.',<>
   <label htmlFor="co-notice">Checkout notice (optional banner)</label>
   <input id="co-notice" className="input" maxLength={300} placeholder="e.g. Eid orders ship after 3 days" value={s.checkoutNotice} onChange={e=>set('checkoutNotice',e.target.value)}/>
   <label htmlFor="co-thanks">Thank-you message</label>
   <textarea id="co-thanks" className="input" rows={2} maxLength={500} value={s.thankYouMessage} onChange={e=>set('thankYouMessage',e.target.value)}/>
   <p style={{display:'flex',gap:8,flexWrap:'wrap',margin:'14px 0 0'}}>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/payments`}>Payments</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/shipping`}>Shipping</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${encodeURIComponent(slug)}/settings/taxes`}>Taxes</Link>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/s/${encodeURIComponent(slug)}/checkout`} target="_blank">{dirty?'Preview saved checkout (unsaved edits not shown) ↗':'Preview checkout ↗'}</Link></p>
  </>)}

  {/* Problems sit under their own fields above — listing them again
      here said every problem twice. Result by the Save button tapped,
      not at the top of this five-section form. */}
  {msg&&<div ref={msgRef} tabIndex={-1} className="success" role="status" style={{marginTop:20}}>{msg}</div>}
  {err&&<div className="error" role="alert" style={{marginTop:20}}>{err}</div>}
  {/* dec30-next87: dirty Save sticks above the bottom nav (was screens
      below the first edit on a phone, like General/Markets already). */}
  <div className={`row${dirty||busy?' set-savebar':''}`} style={{marginTop:20,gap:12,alignItems:'center',flexWrap:'nowrap',padding:'8px 10px',borderRadius:16,background:'rgba(255,255,255,.92)',border:'1px solid rgba(132,204,22,.45)',boxShadow:'0 12px 30px rgba(80,110,40,.16)',backdropFilter:'blur(10px)'}}>
   <button className="btn" style={{minHeight:44,flex:'1 1 auto',minWidth:0,whiteSpace:'normal',padding:'10px 12px'}} disabled={busy||!dirty||problems.length>0}>{busy?'Saving…':problems.length?'Fix the above to save':'Save checkout settings'}</button>
   <SaveStatus busy={busy} dirty={dirty}/>
  </div>
 </form>;
}
