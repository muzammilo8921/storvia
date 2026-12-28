'use client';
import {useMemo,useState} from 'react';
import {resolveUnitPrice,posTotals,cashChange} from '@/lib/pos-b2b';
import {money} from '@/lib/utils';
import {PhoneInput} from './country-select';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';

type Variant={id:string;title:string;price:number;stock:number;sku?:string};
type Product={id:string;title:string;price:number;stock:number;sku?:string;image?:string;variants:Variant[]};
type Company={id:string;name:string;paymentTermsDays:number;priceListId?:string|null};
type PriceList={id:string;name:string;percentOff:number;items:{productId:string;price:number}[]};
type Line={key:string;productId:string;variantId:string|null;title:string;variant:string;base:number;stock:number;qty:number};

export function PosScreen({slug,currency,products,companies,priceLists,discountCapPercent=100,canNetTerms=true}:
 {slug:string;currency:string;products:Product[];companies:Company[];priceLists:PriceList[];discountCapPercent?:number;canNetTerms?:boolean}){
 const [q,setQ]=useState('');const [cart,setCart]=useState<Line[]>([]);
 const [companyId,setCompanyId]=useState('');const [discount,setDiscount]=useState(0);
 const [method,setMethod]=useState('pos_cash');const [tendered,setTendered]=useState('');
 const [custName,setCustName]=useState('');const [custEmail,setCustEmail]=useState('');const [custPhone,setCustPhone]=useState('');
 const confirm=useConfirm();
 const [discNote,setDiscNote]=useState('');
 const [busy,setBusy]=useState(false);const [err,setErr]=useState('');const [done,setDone]=useState<any>(null);
 const [saleKey,setSaleKey]=useState(()=>Math.random().toString(36).slice(2)+Date.now().toString(36));

 const company=companies.find(c=>c.id===companyId)||null;
 const list=company?.priceListId?priceLists.find(l=>l.id===company.priceListId)||null:null;
 const priced=cart.map(l=>({...l,unit:resolveUnitPrice(l.base,l.productId,list)}));
 const totals=posTotals(priced.map(l=>({unitPrice:l.unit,quantity:l.qty})),discount);
 const change=method==='pos_cash'&&tendered!==''?cashChange(totals.total,Number(tendered)):null;

 const matches=useMemo(()=>{const s=q.trim().toLowerCase();
  return products.filter(p=>!s||(p.title+' '+(p.sku||'')+' '+p.variants.map(v=>v.title+' '+(v.sku||'')).join(' ')).toLowerCase().includes(s));
 },[q,products]);
 const visible=matches.slice(0,60);
 const emailBad=custEmail.trim()!==''&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(custEmail.trim());
 // A half-built sale (items, discount, customer details) vanished on
 // sidebar/bottom-nav leave with no warning.
 useUnsavedGuard(cart.length>0||!!custName.trim()||!!custEmail.trim()||!!custPhone.trim()||discount>0||!!companyId||tendered!==''||method!=='pos_cash','sale in progress');

 const add=(p:Product,v:Variant|null)=>{
  const key=p.id+':'+(v?.id||'');
  setDone(null);setErr('');
  setCart(c=>{const ex=c.find(l=>l.key===key);
   if(ex)return c.map(l=>l.key===key?{...l,qty:Math.min(l.stock,l.qty+1)}:l);
   return [...c,{key,productId:p.id,variantId:v?.id||null,title:p.title,
    variant:p.variants.length>1?(v?.title||''):'',base:v?v.price:p.price,stock:v?v.stock:p.stock,qty:1}];});
 };
 const setQty=(key:string,qty:number)=>setCart(c=>qty<=0?c.filter(l=>l.key!==key)
  :c.map(l=>l.key===key?{...l,qty:Math.min(l.stock,qty)}:l));

 async function charge(){
  if(!cart.length||busy)return;
  // A 100% discount (or zero total) gives the sale away free — one stray
  // tap must not do that silently. Cap % itself is Muzammil's decision.
  if(totals.total<=0&&!await confirm({title:'Complete this sale for free?',danger:true,
   description:`${cart.reduce((n,l)=>n+l.qty,0)} item(s) · ${money(totals.subtotal,currency)} with ${discount}% discount = ${money(0,currency)} charged. Stock still goes down.`,
   confirmLabel:'Give free',cancelLabel:'Go back'}))return;
  setBusy(true);setErr('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/pos`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({items:cart.map(l=>({productId:l.productId,variantId:l.variantId,quantity:l.qty})),
     companyId:companyId||null,customerName:custName,customerEmail:custEmail,customerPhone:custPhone,
     discountPercent:discount,paymentMethod:method,
     tendered:method==='pos_cash'&&tendered!==''?Number(tendered):undefined,idempotencyKey:saleKey})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){setErr(humanError({status:r.status,server:j.error,action:'Sale',dataSafe:'Nothing was charged and stock is unchanged.'}));return;}
   setDone(j);setCart([]);setTendered('');setDiscount(0);setDiscNote('');
   // Next customer starts clean — never carry name/email/phone/company over.
   setCustName('');setCustEmail('');setCustPhone('');setCompanyId('');setMethod('pos_cash');
   setSaleKey(Math.random().toString(36).slice(2)+Date.now().toString(36));
  }catch{setErr(NETWORK_ERROR('Sale')+' If you are unsure whether it went through, check Orders before charging again.');}
  finally{setBusy(false);}
 }

 return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:16,alignItems:'start'}}>
  <section className="card" style={{padding:16}} aria-label="Products">
   <input className="input" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search product or SKU"
    aria-label="Search product or SKU" autoComplete="off"/>
   <p className="muted" role="status" style={{margin:'8px 0 0',fontSize:13}}>
    {products.length===0?'No active products yet.':q.trim()?`Showing ${visible.length} of ${matches.length} match${matches.length===1?'':'es'}${matches.length>60?' — search to narrow down':''}`:`Showing ${visible.length} of ${products.length} products${products.length>60?' — search to narrow down':''}`}</p>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(140px,100%),1fr))',gap:10,marginTop:14}}>
    {visible.map(p=>{
     const opts=p.variants.length>1?p.variants:[null] as (Variant|null)[];
     return opts.map(v=>{const stock=v?v.stock:p.stock;const base=v?v.price:p.price;
      const unit=resolveUnitPrice(base,p.id,list);
      const inSale=cart.find(l=>l.key===p.id+':'+(v?.id||''))?.qty||0;
      const full=stock>0&&inSale>=stock;
      return <button key={p.id+(v?.id||'')} type="button" disabled={stock<=0||full} onClick={()=>add(p,v)}
       aria-label={full?`${p.title} — all ${stock} already in this sale`:undefined}
       className="card" style={{padding:12,textAlign:'left',cursor:stock>0&&!full?'pointer':'not-allowed',opacity:stock>0?1:.5,minHeight:76}}>
       <strong style={{display:'block'}}>{p.title}{v&&p.variants.length>1?` · ${v.title}`:''}</strong>
       <span>{money(unit,currency)}{unit!==base&&<span className="muted"> <s>{money(base,currency)}</s></span>}</span>
       <span className="muted" style={{display:'block',fontSize:12}}>{stock<=0?'Out of stock':full?`All ${stock} in this sale`:inSale?`${inSale} in sale · ${stock} in stock`:`${stock} in stock`}</span>
      </button>;});
    })}
    {!visible.length&&(products.length===0
      ?<p className="muted">Add an active product first, then it appears here to sell. <a href={`/dashboard/${slug}/products`} style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Go to Products</a></p>
      :<p className="muted">Nothing matches “{q.trim()}”. <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>setQ('')}>Clear search</button></p>)}
   </div>
  </section>

  <section className="card" style={{padding:16}} aria-label="Current sale">
   <label style={{display:'block',marginBottom:10}}>Company (B2B)
    <CustomSelect className="input" style={{width:'100%'}} aria-label="Company (B2B)" value={companyId} onChange={e=>{setCompanyId(e.target.value);
     if(!e.target.value&&method==='b2b_net')setMethod('pos_cash');}}>
     <option value="">Walk-in customer</option>
     {companies.map(c=><option key={c.id} value={c.id}>{c.name}{c.paymentTermsDays?` · Net ${c.paymentTermsDays}`:''}</option>)}
    </CustomSelect></label>
   {list&&<p className="muted" style={{marginTop:-4}}>Price list: {list.name}{list.percentOff?` (${list.percentOff}% off)`:''}</p>}

   {!priced.length?<p className="muted">Tap a product to start the sale.</p>:
   <table style={{width:'100%',borderCollapse:'collapse'}}><tbody>
    {priced.map(l=><tr key={l.key}>
     <td style={{padding:'8px 4px'}}>{l.title}{l.variant?` · ${l.variant}`:''}
      <span className="muted" style={{display:'block',fontSize:12}}>{money(l.unit,currency)} each · <b>{money(l.unit*l.qty,currency)}</b></span></td>
     <td><div style={{display:'flex',alignItems:'center',gap:4,flexWrap:'nowrap'}}>
      <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44,padding:'8px 0',justifyContent:'center'}} aria-label={l.qty===1?`Remove ${l.title} from sale`:`Remove one ${l.title}`} onClick={()=>setQty(l.key,l.qty-1)}>−</button>
      <span style={{display:'inline-block',minWidth:24,textAlign:'center'}}>{l.qty}</span>
      <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44,padding:'8px 0',justifyContent:'center'}} aria-label={`Add one ${l.title}`}
       disabled={l.qty>=l.stock} onClick={()=>setQty(l.key,l.qty+1)}>+</button>
      <button type="button" className="btn danger small" style={{minWidth:44,minHeight:44,padding:'8px 0',justifyContent:'center'}} aria-label={`Remove ${l.title} from sale`} title="Remove from sale"
       onClick={()=>setQty(l.key,0)}>✕</button></div></td>
    </tr>)}
   </tbody></table>}
   {priced.length>0&&<button type="button" className="btn secondary small" style={{minHeight:44,marginTop:8}}
    onClick={async()=>{if(!await confirm({title:'Clear this sale?',danger:true,
      description:`${priced.reduce((n,l)=>n+l.qty,0)} item(s) · ${money(totals.total,currency)} will be removed. Nothing was charged.`,
      confirmLabel:'Clear sale',cancelLabel:'Keep sale'}))return;
      setCart([]);setDiscount(0);setDiscNote('');setTendered('');}}>Clear sale</button>}

   <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:10,marginTop:12}}>
    <label>Discount %{discountCapPercent<100?` (max ${discountCapPercent}% for staff)`:''}
     <input className="input" type="number" inputMode="decimal" min={0} max={discountCapPercent} value={discount||''}
      onChange={e=>{setErr('');const v=Number(e.target.value)||0;
        setDiscNote(v>discountCapPercent?`Max ${discountCapPercent}% here — set to ${discountCapPercent}%.`:'');
        setDiscount(Math.min(discountCapPercent,Math.max(0,v)));}}/>
     {discNote&&<span role="status" style={{display:'block',fontSize:13,marginTop:6}}>{discNote}</span>}</label>
    <label>Payment
     <CustomSelect className="input" style={{width:'100%'}} aria-label="Payment" value={method} onChange={e=>setMethod(e.target.value)}>
      <option value="pos_cash">Cash</option><option value="pos_card">Card</option>
      <option value="pos_bank">Bank transfer</option>
      {company&&canNetTerms&&<option value="b2b_net">Net terms{company.paymentTermsDays?` (${company.paymentTermsDays} days)`:''}</option>}
     </CustomSelect></label>
    {method==='pos_cash'&&<label>Cash received
     <input id="pos-tendered" className="input" type="number" inputMode="decimal" min={0} value={tendered} onChange={e=>setTendered(e.target.value)}
      aria-invalid={tendered!==''&&change===null&&cart.length>0}
      aria-describedby={tendered!==''&&change===null&&cart.length>0?'pos-tendered-err':undefined}
      placeholder={String(totals.total)}/>
     {tendered!==''&&change===null&&cart.length>0&&<span id="pos-tendered-err" role="alert" style={{display:'block',color:'#b91c1c',fontSize:13,marginTop:6}}>Cash received is less than the total ({money(totals.total,currency)}).</span>}</label>}
    <label>Customer name (optional)
     <input className="input" value={custName} onChange={e=>{setErr('');setCustName(e.target.value)}}/></label>
    <label>Customer email (optional)
     <input id="pos-email" className="input" type="email" value={custEmail} onChange={e=>{setErr('');setCustEmail(e.target.value)}}
      aria-invalid={emailBad} aria-describedby={emailBad?'pos-email-err':undefined}/>
     {emailBad&&<span id="pos-email-err" role="alert" style={{display:'block',color:'#b91c1c',fontSize:13,marginTop:6}}>That customer email doesn't look complete — fix it or clear it to charge.</span>}</label>
    <div><label>Customer phone (optional)</label>
     <PhoneInput value={custPhone} onChange={setCustPhone}/></div>
   </div>

   <dl style={{margin:'16px 0',display:'grid',gap:4}}>
    <div className="row" style={{justifyContent:'space-between'}}><dt>Subtotal</dt><dd>{money(totals.subtotal,currency)}</dd></div>
    {totals.discount>0&&<div className="row" style={{justifyContent:'space-between'}}><dt>Discount</dt><dd>−{money(totals.discount,currency)}</dd></div>}
    <div className="row" style={{justifyContent:'space-between',fontSize:20,fontWeight:700}}><dt>Total</dt><dd>{money(totals.total,currency)}</dd></div>
    {change!==null&&<div className="row" style={{justifyContent:'space-between'}}><dt>Change</dt><dd>{money(change,currency)}</dd></div>}
   </dl>
   {err&&<div className="error" role="alert">{err}</div>}
   <button type="button" className="btn" style={{width:'100%',minHeight:52,fontSize:17}}
    disabled={!cart.length||busy||emailBad||(method==='pos_cash'&&tendered!==''&&change===null)} onClick={charge}>
    {busy?'Completing…':method==='b2b_net'?`Create invoice · ${money(totals.total,currency)}`:`Charge · ${money(totals.total,currency)}`}
   </button>
   {done&&<div role="status" className="card" style={{padding:14,marginTop:14}}>
    <strong>Sale complete · {done.number}</strong>
    <p style={{margin:'6px 0 0'}}>{money(done.total,currency)}
     {done.change!=null?` · Change ${money(done.change,currency)}`:''}
     {done.dueDate?` · Due ${new Date(done.dueDate).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}`:''}{done.company?` · ${done.company}`:''}</p>
    <p className="muted" style={{margin:'4px 0 0'}}>Saved in Orders. Stock updated.</p>
   </div>}
  </section>
 </div>;
}
