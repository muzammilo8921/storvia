'use client';
import CustomSelect from './custom-select';
import {useEffect,useState} from 'react';
import {EmptyState} from './empty-state';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {FreeShippingBar,captureAbandoned} from './storefront-apps';
import {trackAddToCart} from './pixels';
import {DiscountApply,type AppliedDiscount} from './discount-apply';
import {CheckoutEstimatedTotal,isCodBlocked} from './checkout-estimated-total';
import {GiftCardApply,type AppliedGiftCard} from './gift-card-apply';
export type CartItem={productId:string;variantId?:string;title:string;variant:string;price:number;image:string;quantity:number};
export const cartKey=(slug:string)=>`storvia-cart-${slug}`;
export function getCart(slug:string):CartItem[]{try{const a=JSON.parse(localStorage.getItem(cartKey(slug))||'[]');if(!Array.isArray(a))return[];return a.filter(i=>i&&typeof i.productId==='string'&&Number.isFinite(i.price)).map(i=>({...i,title:String(i.title||''),variant:String(i.variant||''),image:String(i.image||''),quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1)))}))}catch{return[]}}
export function setCart(slug:string,items:CartItem[]){localStorage.setItem(cartKey(slug),JSON.stringify(items));window.dispatchEvent(new Event('storvia-cart'))}
export function CartCount({slug}:{slug:string}){
 const [n,setN]=useState(0);
 useEffect(()=>{const f=()=>setN(getCart(slug).reduce((a,i)=>a+i.quantity,0));const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))f()};f();window.addEventListener('storvia-cart',f);window.addEventListener('storage',g);return()=>{window.removeEventListener('storvia-cart',f);window.removeEventListener('storage',g)}},[slug]);
 return <span>Cart{n?` (${n})`:''}</span>
}
export function AddToCart({slug,product,currency='Rs'}:{slug:string;product:any;currency?:string}){
 const router=useRouter();
 const variants=product.variants||[];
 const realVariants=variants.length>1;
 // Default to the first in-stock variant so customers never land on a sold-out option.
 const [variantId,setVariantId]=useState((variants.find((v:any)=>v.stock>0)||variants[0])?.id||'');
 const [qty,setQty]=useState(1);const [msg,setMsg]=useState('');
 const variant=variants.find((v:any)=>v.id===variantId);
 const price=variant?variant.price:product.price;
 const stock=variant?variant.stock:product.stock;
 const fmt=(n:number)=>`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
 function add(goCheckout=false){
  if(stock<=0)return;
  const items=getCart(slug);
  const found=items.find(i=>i.productId===product.id&&(i.variantId||'')===variantId);
  const cap=Math.max(1,Math.min(99,stock));
  if(found)found.quantity=Math.min(cap,found.quantity+qty);
  else items.push({productId:product.id,variantId:variantId||undefined,title:product.title,variant:realVariants?(variant?.title||''):'',price,image:product.image,quantity:Math.min(cap,qty)});
  setCart(slug,items);setMsg('Added to cart.');trackAddToCart({id:product.id,title:product.title,price,quantity:qty,currency});
  if(goCheckout)router.push(`/s/${slug}/cart`);
 }
 return <div>
  {realVariants&&<><label>Variant{variant?`: ${variant.title}`:''}</label><div className="row" style={{flexWrap:'wrap',gap:8}}>{variants.map((v:any)=>
   <button key={v.id} type="button" disabled={v.stock<=0} aria-pressed={v.id===variantId}
    className={v.id===variantId?'btn small':'btn secondary small'}
    style={v.stock<=0?{opacity:.45,textDecoration:'line-through',cursor:'not-allowed'}:undefined}
    onClick={()=>{setVariantId(v.id);setQty(1);setMsg('')}}>{v.title}{v.stock<=0?' — Sold out':''}</button>)}</div></>}
  <div className="row" style={{marginTop:18,alignItems:'center'}}>
   <input className="input" type="number" min={1} max={Math.max(1,Math.min(99,stock))} value={qty} onChange={e=>setQty(Math.min(Math.max(1,Math.min(99,stock||1)),Math.max(1,Number(e.target.value)||1)))} style={{width:90}}/>
   <button className="btn" disabled={stock<=0} onClick={()=>add(false)}>{stock<=0?'Sold out':'Add to cart'}</button>
   <button className="btn secondary" disabled={stock<=0} onClick={()=>add(true)}>Buy now</button>
  </div>
  <p className="muted"><b>{fmt(price)}</b>{realVariants&&variant?` · ${variant.title}`:''} · {stock>0?(stock<=5?`Only ${stock} left in stock`:`${stock} in stock`):'Out of stock'}{variant?.sku?` · SKU ${variant.sku}`:''}</p>
  {msg&&<div className="success">{msg} <Link href={`/s/${slug}/cart`} style={{fontWeight:700}}>View cart</Link></div>}
 </div>
}
export function ReviewForm({slug,productId}:{slug:string;productId:string}){
 const router=useRouter();const [form,setForm]=useState({authorName:'',authorEmail:'',rating:5,title:'',body:''});
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');
 return <form className="card" onSubmit={async e=>{e.preventDefault();setErr('');
  const r=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productId,...form,rating:Number(form.rating)})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){setMsg('Thanks for your review!');router.refresh()}else setErr(d.error||'Failed')}}>
  <h3 style={{marginTop:0}}>Write a review</h3>{msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <div className="form-grid">
   <div><label>Name</label><input className="input" required value={form.authorName} onChange={e=>setForm({...form,authorName:e.target.value})}/></div>
   <div><label>Email</label><input className="input" type="email" value={form.authorEmail} onChange={e=>setForm({...form,authorEmail:e.target.value})}/></div>
   <div><label>Rating</label><CustomSelect className="input" value={form.rating} onChange={e=>setForm({...form,rating:Number(e.target.value)})}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} stars</option>)}</CustomSelect></div>
   <div><label>Title</label><input className="input" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></div>
  </div>
  <label>Review</label><textarea className="input" rows={4} required value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
  <button className="btn" style={{marginTop:16}}>Submit review</button>
 </form>
}
export function CartView({slug,currency,freeOver,accent}:{slug:string;currency:string;freeOver?:number;accent?:string}){
 const [items,setItems]=useState<CartItem[]>([]);const [notice,setNotice]=useState('');
 useEffect(()=>{setItems(getCart(slug))},[slug]);
 // Revalidate stored cart against the server: refresh price/title/image, clamp
 // quantity to real stock, drop deleted/inactive/sold-out lines with a notice,
 // so the cart total always matches what checkout will charge.
 useEffect(()=>{const cur=getCart(slug);if(!cur.length)return;let live=true;
  fetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity}))})})
  .then(r=>r.ok?r.json():null).then(d=>{if(!live||!d?.lines)return;const notes:string[]=[];const next:CartItem[]=[];
   d.lines.forEach((l:any,idx:number)=>{const old=cur[idx];
    if(!l.available){notes.push(`"${old.title||'An item'}" was removed (${l.reason==='out_of_stock'?'out of stock':'no longer available'}).`);return}
    if(l.price!==old.price)notes.push(`Price of "${l.title}" updated to ${currency} ${l.price.toLocaleString()}.`);
    if(l.quantity<old.quantity)notes.push(`Only ${l.stock} of "${l.title}" in stock, quantity adjusted.`);
    next.push({productId:l.productId,variantId:l.variantId||undefined,title:l.title,variant:l.variant,price:l.price,image:l.image,quantity:l.quantity})});
   if(JSON.stringify(next)!==JSON.stringify(cur)){setItems(next);setCart(slug,next)}
   if(notes.length)setNotice(notes.join(' '))}).catch(()=>{});
  return()=>{live=false}},[slug,currency]);
 useEffect(()=>{const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))setItems(getCart(slug))};window.addEventListener('storage',g);return()=>window.removeEventListener('storage',g)},[slug]);
 function update(next:CartItem[]){setItems(next);setCart(slug,next)}
 const total=items.reduce((a,i)=>a+i.price*i.quantity,0);
 if(items.length===0)return <EmptyState kind="cart" title="Cart is empty" action={{label:'Shop now',href:`/s/${slug}/shop`}}>{notice&&<div className="error" style={{marginBottom:16}}>{notice}</div>}{freeOver!==undefined&&<div style={{width:'100%',maxWidth:440,textAlign:'left'}}><FreeShippingBar total={0} over={freeOver} currency={currency} accent={accent}/></div>}</EmptyState>;
 return <div>{notice&&<div className="error" style={{marginBottom:16}}>{notice}</div>}
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))',alignItems:'start'}}>
  <div className="card">{items.map((i,idx)=><div key={i.productId+':'+(i.variantId||'')} className="row between" style={{borderBottom:'1px solid #f0eef7',padding:'14px 0'}}>
   <div className="row">{i.image&&<img src={i.image} alt="" style={{width:64,height:64,objectFit:'cover',borderRadius:12}}/>}
   <div><b>{i.title}</b>{i.variant&&<div className="muted">{i.variant}</div>}<div className="muted">{currency} {i.price.toLocaleString()}</div></div></div>
   <div className="row">
    <button className="btn secondary small" aria-label="Decrease quantity" onClick={()=>{const a=[...items];if(a[idx].quantity<=1)update(items.filter((_,k)=>k!==idx));else{a[idx]={...a[idx],quantity:a[idx].quantity-1};update(a)}}}>-</button>
    <input className="input" type="number" min={1} max={99} value={i.quantity} style={{width:64,textAlign:'center'}} onChange={e=>{const a=[...items];a[idx]={...a[idx],quantity:Math.min(99,Math.max(1,Number(e.target.value)||1))};update(a)}}/>
    <button className="btn secondary small" aria-label="Increase quantity" onClick={()=>{const a=[...items];a[idx]={...a[idx],quantity:Math.min(99,a[idx].quantity+1)};update(a)}}>+</button>
    <b>{currency} {(i.price*i.quantity).toLocaleString()}</b>
    <button className="btn danger small" onClick={()=>update(items.filter((_,j)=>j!==idx))}>Remove</button>
   </div></div>)}
   <button className="btn secondary small" style={{marginTop:14}} onClick={()=>update([])}>Clear cart</button>
  </div>
  <div className="card"><h3 style={{marginTop:0}}>Summary</h3>
   {freeOver!==undefined&&<FreeShippingBar total={total} over={freeOver} currency={currency} accent={accent}/>}
   <p className="row between"><span>Items</span><b>{items.reduce((a,i)=>a+i.quantity,0)}</b></p>
   <p className="row between"><span>Subtotal</span><b>{currency} {total.toLocaleString()}</b></p>
   <p className="muted">Shipping, discounts and gift cards at checkout.</p>
   <Link className="btn" href={`/s/${slug}/checkout`} style={{width:'100%',justifyContent:'center'}}>Checkout</Link>
   <Link className="btn secondary" href={`/s/${slug}/shop`} style={{width:'100%',justifyContent:'center',marginTop:10}}>Continue shopping</Link>
  </div>
 </div></div>
}
export function CheckoutForm({slug,currency,codEnabled,bankTransferEnabled=false,bankDetails='',codFee=0,codMinOrder=0,codMaxOrder=0,codInstructions='',abandonedApp,freeOver,accent,checkout}:{slug:string;currency:string;codEnabled:boolean;bankTransferEnabled?:boolean;bankDetails?:string;codFee?:number;codMinOrder?:number;codMaxOrder?:number;codInstructions?:string;abandonedApp?:boolean;freeOver?:number;accent?:string;checkout?:any}){
 const co={requirePhone:true,companyField:'hidden',showOrderNote:true,orderNoteRequired:false,orderNoteLabel:'Order note (optional)',allowDiscountCodes:true,allowGiftCards:true,termsRequired:false,termsText:'',marketingOptInEnabled:false,marketingOptInLabel:'',marketingOptInDefaultChecked:false,checkoutNotice:'',...(checkout||{})};
 const [pay,setPay]=useState<'cod'|'bank_transfer'>(codEnabled?'cod':'bank_transfer');const checkoutOpen=codEnabled||bankTransferEnabled;
 const router=useRouter();const [items,setItems]=useState<CartItem[]|null>(null);
 const [form,setForm]=useState({name:'',email:'',phone:'',company:'',address:'',city:'',note:'',discountCode:'',giftCardCode:''});const [terms,setTerms]=useState(false);const [mkt,setMkt]=useState(!!co.marketingOptInDefaultChecked);
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const [appliedDisc,setAppliedDisc]=useState<AppliedDiscount|null>(null);const [appliedGift,setAppliedGift]=useState<AppliedGiftCard|null>(null);
 useEffect(()=>{setItems(getCart(slug))},[slug]);
 const total=(items??[]).reduce((a,i)=>a+i.price*i.quantity,0);
 const codBlocked=isCodBlocked({pay,subtotal:total,discount:appliedDisc?.discount||0,codMinOrder,codMaxOrder});
 if(items===null)return <div className="card" aria-busy="true">Loading your cart…</div>;
 if(items.length===0)return <EmptyState kind="cart" title="Cart is empty" action={{label:'Shop now',href:`/s/${slug}/shop`}}/>;
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))',alignItems:'start'}}>
  <form className="card" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setErr('');
   try{const r=await fetch(`/api/s/${slug}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,termsAccepted:terms,marketingOptIn:mkt,paymentMethod:pay,items:items.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity}))})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){setCart(slug,[]);router.push(`/s/${slug}/confirmation?order=${d.number}&total=${d.total}&pay=${d.paymentMethod||pay}`)}else{setBusy(false);setErr(d.error||'Checkout failed')}}
   catch{setBusy(false);setErr('Network error — your order was not placed. Check your connection and try again.')}}}>
   <h2 style={{marginTop:0}}>Your details</h2>{co.checkoutNotice&&<div className="success">{co.checkoutNotice}</div>}{err&&<div className="error" role="alert" aria-live="polite">{err}</div>}
   {!checkoutOpen&&<div className="error">Checkout is closed right now.</div>}
   <div className="form-grid">
    <div><label>Name</label><input className="input" required autoComplete="name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
    <div><label>Email</label><input className="input" type="email" required autoComplete="email" inputMode="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}
     onBlur={e=>{if(abandonedApp)captureAbandoned(slug,e.target.value,items)}}/></div>
    <div><label>Phone{co.requirePhone?'':' (optional)'}</label><input className="input" required={co.requirePhone} autoComplete="tel" inputMode="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></div>
    <div><label>City</label><input className="input" required autoComplete="address-level2" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/></div>
   </div>
   {co.companyField!=='hidden'&&<><label>Company{co.companyField==='optional'?' (optional)':''}</label><input className="input" required={co.companyField==='required'} value={form.company} onChange={e=>setForm({...form,company:e.target.value})}/></>}
   <label>Address</label><textarea className="input" rows={2} required autoComplete="street-address" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/>
   {co.showOrderNote&&<><label>{co.orderNoteLabel}</label><input className="input" required={co.orderNoteRequired} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></>}
   <div className="form-grid">
    {co.allowDiscountCodes&&<DiscountApply slug={slug} currency={currency} items={items.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity}))} value={form.discountCode} onChange={v=>setForm(f=>({...f,discountCode:v}))} onApplied={setAppliedDisc}/>}
    {co.allowGiftCards&&<GiftCardApply slug={slug} currency={currency} totalDue={Math.max(0,total-(appliedDisc?.discount||0)+(pay==='cod'?codFee:0))} value={form.giftCardCode} onChange={v=>setForm(f=>({...f,giftCardCode:v}))} onApplied={setAppliedGift}/>}
   </div>
   <div style={{marginTop:18}}><label>Payment method</label>
    {codEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer'}}><input type="radio" name="pay" checked={pay==='cod'} onChange={()=>setPay('cod')}/> Cash on Delivery — pay when your order arrives{codFee>0?` (COD fee ${currency} ${codFee.toLocaleString()})`:''}</label>}
    {bankTransferEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer'}}><input type="radio" name="pay" checked={pay==='bank_transfer'} onChange={()=>setPay('bank_transfer')}/> Bank transfer — pay in advance</label>}
    {pay==='cod'&&codInstructions&&<div className="success" style={{whiteSpace:'pre-line'}}>{codInstructions}</div>}
    {codBlocked&&<div className="error">Cash on Delivery is available{codMinOrder>0?` on orders of ${currency} ${codMinOrder.toLocaleString()} or more`:''}{codMaxOrder>0?` up to ${currency} ${codMaxOrder.toLocaleString()}`:''}.</div>}
    {pay==='bank_transfer'&&bankDetails&&<div className="success" style={{whiteSpace:'pre-line'}}>{bankDetails}</div>}
   </div>
   {co.marketingOptInEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:14}}><input type="checkbox" checked={mkt} onChange={e=>setMkt(e.target.checked)}/> {co.marketingOptInLabel}</label>}
   {co.termsRequired&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:10}}><input type="checkbox" required checked={terms} onChange={e=>setTerms(e.target.checked)}/> {co.termsText}</label>}
   <button className="btn" style={{width:'100%',justifyContent:'center'}} disabled={busy||!checkoutOpen||codBlocked||(co.termsRequired&&!terms)}>{busy?'Placing order...':pay==='cod'?'Place order — Cash on Delivery':'Place order — Bank transfer'}</button>
  </form>
  <div className="card"><h3 style={{marginTop:0}}>Your order</h3>
   {freeOver!==undefined&&<FreeShippingBar total={total} over={freeOver} currency={currency} accent={accent}/>}
   {items.map((i,idx)=><p key={idx} className="row between"><span>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity}</span><b>{currency} {(i.price*i.quantity).toLocaleString()}</b></p>)}
   <hr style={{borderColor:'#f0eef7'}}/><p className="row between"><span>Subtotal</span><b>{currency} {total.toLocaleString()}</b></p>
   {appliedDisc&&<p className="row between" style={{color:'#65a30d'}}><span>Discount ({appliedDisc.code})</span><b>− {currency} {appliedDisc.discount.toLocaleString()}</b></p>}
   {appliedGift&&<p className="row between" style={{color:'#65a30d'}}><span>Gift card (••{appliedGift.code.slice(-4)})</span><b>− {currency} {appliedGift.applied.toLocaleString()}</b></p>}
   {pay==='cod'&&codFee>0&&<p className="row between"><span>COD fee</span><b>{currency} {codFee.toLocaleString()}</b></p>}
   <CheckoutEstimatedTotal currency={currency} subtotal={total} discount={appliedDisc?.discount||0} codFee={pay==='cod'?codFee:0} giftApplied={appliedGift?.applied||0}/>
  </div>
 </div>
}
export function TrackForm({slug}:{slug:string}){
 const [form,setForm]=useState({number:'',email:''});const [order,setOrder]=useState<any>(null);const [err,setErr]=useState('');
 return <div className="card" style={{maxWidth:560,margin:'0 auto'}}>
  <form onSubmit={async e=>{e.preventDefault();setErr('');setOrder(null);
   const r=await fetch(`/api/s/${slug}/track`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const d=await r.json().catch(()=>({}));if(r.ok)setOrder(d.order);else setErr(d.error||'Not found')}}>
   {err&&<div className="error">{err}</div>}
   <label>Order number</label><input className="input" required placeholder="SV-..." value={form.number} onChange={e=>setForm({...form,number:e.target.value})}/>
   <label>Email</label><input className="input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/>
   <button className="btn" style={{marginTop:18,width:'100%',justifyContent:'center'}}>Track order</button>
  </form>
  {order&&<div style={{marginTop:20}}><p>Order <b>{order.number}</b> — <span className="pill">{order.status}</span></p>
   {order.items.map((i:any)=><p key={i.id} className="row between"><span>{i.title} × {i.quantity}</span><span>{i.price*i.quantity}</span></p>)}
   <p className="row between"><b>Total</b><b>{order.total}</b></p></div>}
 </div>
}
