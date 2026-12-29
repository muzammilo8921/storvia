'use client';
import {useEffect,useRef,useState} from 'react';
import {getCart,setCart,phoneReadback,emailTypoFix} from './storefront';
import {mergeWishlistWithAccount,setWishlist,getWishlist,wishSyncedKey} from './wishlist';
import {CustomerReturn} from './customer-return';
import Link from 'next/link';
import styles from './customer-account.module.css';
import {PhoneInput,CountrySelect} from './country-select';
import {currencySymbol} from '@/lib/countries';
import {shopperError,reorderReasonRoman} from '@/lib/shopper-error';
import {addLimitFor} from '@/lib/cart-pool';
import {minorToMajor,currencyExponent} from '@/lib/markets'; // dec29-next53: refund minor units, /100 JPY/KWD par ghalat tha
/** Storefront customer account (complete100/087): email-OTP sign-in/register,
 * order history with items/status, loyalty points, editable profile/address. */
type Item={id:string;productId?:string|null;title:string;variant:string;variantOptions?:string[];price:number;quantity:number};
type Wish={productId:string;title:string;price:number;priceRange?:boolean;savedPrice:number;image:string;stock:number;variantId?:string;variantTitle?:string;kind?:string;requiresShipping?:boolean;weightKg?:number;maxQuantity?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null};
type Download={orderItemId:string;orderNumber:string;title:string;fileName:string;downloadsUsed:number;downloadLimit:number;remaining:number|null;expiresAt:string|null;expired:boolean;revoked?:boolean;canDownload:boolean};
type Order={id:string;number:string;status:string;paymentMethod:string;paymentStatus?:string;currency?:string;total:number;discount:number;shipping:number;shippingDiscount?:number;tax?:number;discountCode?:string|null;preorderBalance?:number;preorderReleaseAt?:string|null;createdAt:string;items:Item[];promoDiscount?:number;giftCardAmount?:number;loyaltyDiscount?:number;loyaltyPointsRedeemed?:number;codFee?:number;tip?:number;giftWrap?:boolean;giftWrapFee?:number;taxLabel?:string;taxRate?:number;taxInclusive?:boolean;noShip?:boolean};
type Customer={name:string;email:string;phone:string;address:string;city:string;points:number};
type Address={id:string;label:string;name:string;phone:string;line:string;city:string;country:string;isDefault:boolean;landmark?:string};
const STATUS:Record<string,string>={pending:'Order mil gaya (Pending)',confirmed:'Confirm ho gaya',processing:'Pack ho raha hai',ready_for_pickup:'Pickup ke liye tayyar hai',shipped:'Parcel nikal gaya (Shipped)',delivered:'Mil gaya (Delivered)',cancelled:'Cancel ho gaya',refunded:'Paisay wapas (Refunded)',partially_refunded:'Kuch paisay wapas hue',returned:'Wapas ho gaya',awaiting_payment:'Payment ka intezar hai',failed:'Payment nahi hui',draft:'Order confirm nahi hua'};
// dec29-next43: account lists draft/awaiting/failed orders too, and an
// online order can sit at status pending with paymentStatus
// awaiting_payment/failed — pill read raw English or 'Order mil gaya'
// for an unpaid order (confirmation/track already derive this state).
const orderState=(o:Order)=>{const ps=String(o.paymentStatus||'pending');
 return o.status==='cancelled'||ps==='cancelled'?'cancelled':o.status==='failed'||ps==='failed'?'failed'
 :ps==='awaiting_payment'||o.status==='awaiting_payment'?'awaiting_payment':o.status==='draft'?'draft'
 :o.status==='refunded'||ps==='refunded'?'refunded':ps==='partially_refunded'&&o.status!=='delivered'?'partially_refunded':o.status};
const PAY_LABEL:Record<string,string>={cod:'Cash on Delivery (parcel/pickup par cash)',bank_transfer:'Bank transfer',bank:'Bank transfer',card:'Card (online payment)',wallet:'Wallet (online payment)'};
const payLabel=(m:string,noShip?:boolean)=>noShip&&String(m||'').toLowerCase()==='cod'?'Cash — store ko dene hain':PAY_LABEL[String(m||'').toLowerCase()]||String(m||'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
// dec29-next49: download/membership-only order par parcel wording jhoot thi.
const statusLabel=(o:Order)=>o.noShip&&orderState(o)==='shipped'?'Bhej diya gaya hai':o.noShip&&orderState(o)==='processing'?'Tayyar ho raha hai':STATUS[orderState(o)]||o.status;
const RETURN_KIND:Record<string,string>={return:'Return — cheez wapas',exchange:'Exchange — doosri cheez / size',refund_only:'Sirf refund',cancel_request:'Order cancel'};
const RETURN_STATUS:Record<string,string>={requested:'Request bhej di — store check karega',approved:'Manzoor ho gayi',declined:'Manzoor nahi hui',in_transit:'Parcel wapas ja raha hai',received:'Store ko parcel mil gaya',inspected:'Check ho raha hai',completed:'Mukammal ho gaya',cancelled:'Cancel ho gayi'};
const REFUND_METHOD:Record<string,string>={provider:'Online payment wapas',cod_payout:'COD refund',bank:'Bank transfer',wallet:'JazzCash / EasyPaisa',store_credit:'Store credit',gift_card:'Gift card',manual:'Store khud dega'};
const REFUND_STATUS:Record<string,string>={pending:'abhi baqi hai',processing:'ho raha hai',completed:'mil gaya',paid:'mil gaya',cancelled:'cancel ho gaya',failed:'nahi ho saka — store se pooch lein'};

export function CustomerAccount({slug,storeName,currency,wishlistEnabled,loyaltyEnabled,whatsappNumber=''}:{slug:string;storeName:string;currency:string;wishlistEnabled?:boolean;loyaltyEnabled?:boolean;whatsappNumber?:string}){
 const api=`/api/s/${slug}/account`;
 const [loading,setLoading]=useState(true);
 const [customer,setCustomer]=useState<Customer|null>(null);
 const [orders,setOrders]=useState<Order[]>([]);
 const [stats,setStats]=useState<any>({orders:0,spent:0,points:0});
 const [step,setStep]=useState<'email'|'code'>('email');
 const [email,setEmail]=useState('');const [name,setName]=useState('');const [code,setCode]=useState('');
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 const [form,setForm]=useState({name:'',phone:'',address:'',city:''});
 const [cooldown,setCooldown]=useState(0);
 const [orderQuery,setOrderQuery]=useState('');const [orderStatus,setOrderStatus]=useState('all');
 const [addresses,setAddresses]=useState<Address[]>([]);
 const [wishlist,setWishlistState]=useState<Wish[]>([]);
 const [downloads,setDownloads]=useState<Download[]>([]);
 const [returns,setReturns]=useState<any[]>([]);
 const [returnOptions,setReturnOptions]=useState<any>(undefined);
 const [linkForm,setLinkForm]=useState({number:'',phone:''});const [linkOpen,setLinkOpen]=useState(false);
 const [ordersPage,setOrdersPage]=useState({page:1,total:0,hasMore:false});
 const [statusCounts,setStatusCounts]=useState<Record<string,number>>({});
 const [deleteText,setDeleteText]=useState('');const [reordering,setReordering]=useState('');
 const mergedFor=useRef('');const searchReady=useRef(false);
 const [addrForm,setAddrForm]=useState<any>(null);
 const visibleOrders=orders;
 // Per-order currency: an order keeps the market currency it was placed in
 // (o.currency from the API), even if the store default later differs.
 // Store-currency money() remains for wishlist/stats (current catalog).
 const money=(n:number,cur?:string)=>{const c=cur?currencySymbol(cur):currency;return /^(rs|pkr)$/i.test(String(c||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${c} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(c)})}`};
 const apply=(d:any)=>{setCustomer(d.customer);setAddresses(d.addresses||[]);setOrders(d.orders||[]);setStats(d.stats||{orders:0,spent:0,points:d.customer?.points||0});
  setWishlistState(d.wishlist||[]);setDownloads(d.downloads||[]);setReturns(d.returns||[]);setReturnOptions(d.returnOptions);
  if(d.ordersPage)setOrdersPage(d.ordersPage);if(d.statusCounts)setStatusCounts(d.statusCounts);
  if(d.customer)setForm({name:d.customer.name||'',phone:d.customer.phone||'',address:d.customer.address||'',city:d.customer.city||''});
  // Merge guest wishlist into the account once per sign-in (C13).
  if(wishlistEnabled&&d.customer&&mergedFor.current!==d.customer.email){mergedFor.current=d.customer.email;
   mergeWishlistWithAccount(slug).then(list=>{if(list)setWishlistState(list)});}};
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return ()=>clearTimeout(t);},[cooldown]);
 useEffect(()=>{fetch(api).then(async r=>{if(r.ok)apply(await r.json());}).catch(()=>{}).finally(()=>setLoading(false));},[api]); // eslint-disable-line
 async function fetchOrders(page:number,append=false){
  const qs=new URLSearchParams({page:String(page),q:orderQuery.trim(),status:orderStatus});
  const r=await fetch(`${api}?${qs}`);if(!r.ok)return;const d=await r.json();
  setOrders(prev=>append?[...prev,...(d.orders||[])]:d.orders||[]);
  if(d.ordersPage)setOrdersPage(d.ordersPage);if(d.statusCounts)setStatusCounts(d.statusCounts);}
 // Server-side search/filter so orders beyond the first page are findable.
 useEffect(()=>{if(!customer)return;
  if(!searchReady.current){searchReady.current=true;return;}
  const t=setTimeout(()=>fetchOrders(1),350);return ()=>clearTimeout(t);
 },[orderQuery,orderStatus]); // eslint-disable-line
 async function post(body:any){
  setBusy(true);setMsg('');
  try{const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const d=await r.json().catch(()=>({}));
   if(!r.ok){setMsg(shopperError(d.error,'Kuch masla ho gaya — dobara try karein. Likhi hui details yahin hain.'));return null;}
   return d;
  }catch{setMsg('Internet ka masla hai — dobara try karein. Aapki likhi hui details yahin hain, dobara likhna nahi parega.');return null;}finally{setBusy(false);}
 }
 async function requestOtp(e:{preventDefault():void}){e.preventDefault();
  const d=await post({action:'request-otp',email});if(!d)return;
  // Resend re-sends the same code while valid; 30s anti-bomb gap (lib/auth).
  setStep('code');setCooldown(Math.max(1,Math.ceil(d.retryAfterSeconds||30)));
  setMsg(d.devOtp?`Dev code: ${d.devOtp}`:(d.cooldown?'Code pehle hi bheja gaya tha aur abhi bhi chalta hai — wahi code likhein, naya nahi aayega.':'Email par 6-digit code bhej diya hai. 10 minute mein khatam ho jayega — spam / promotions folder bhi check kar lein.'));}
 async function verify(e:React.FormEvent){e.preventDefault();
  const d=await post({action:'verify',email,code,name:name||undefined});if(d)apply(d);}
 async function addressAction(body:any){const d=await post(body);if(d){apply(d);setAddrForm(null);setMsg('Address save ho gaya hai — checkout par khud aa jayega.');}}
 async function logout(){await post({action:'logout'});localStorage.removeItem(wishSyncedKey(slug));
  mergedFor.current='';searchReady.current=false;setCustomer(null);setOrders([]);setWishlistState([]);setDownloads([]);setReturns([]);setStep('email');setCode('');}
 async function reorder(o:Order){setReordering(o.id);setMsg('');
  const d=await post({action:'reorder',orderId:o.id});setReordering('');
  if(!d)return;
  if(!d.lines?.length){setMsg(`Order #${o.number} ki koi cheez dobara nahi mil sakti${d.skipped?.length?`: ${d.skipped.map((x:any)=>`${x.title} (${reorderReasonRoman(x.reason)})`).join(', ')}`:''} — stock khatam ho sakta hai.`);return;}
  const cart=getCart(slug);
  let cappedMerge=0;let addedQty=0;
  for(const l of d.lines){
   // dec28-next38: one-time line only (merging into a subscription line
   // repriced it, plan kept); subscription qty shrinks the shared pool.
   const f=cart.find(c=>c.productId===l.productId&&(c.variantId||'')===(l.variantId||'')&&!c.sellingPlanId);
   const otherQty=cart.filter(c=>c!==f&&c.productId===l.productId&&(c.variantId||'')===(l.variantId||'')).reduce((a,c)=>a+c.quantity,0);
   const cap=l.maxQuantity||f?.maxQuantity||99;const limit=addLimitFor(cart,f,cap,l.kind==='bundle'?null:l.productId+':'+(l.variantId||''),otherQty); // dec28-next39
   if(f){const want=f.quantity+l.quantity;const before=f.quantity;
    f.quantity=Math.min(limit,want);f.maxQuantity=cap;f.price=l.price;f.preorderBalance=l.preorderBalance;f.preorderReleaseAt=l.preorderReleaseAt;
    addedQty+=Math.max(0,f.quantity-before);if(f.quantity<want)cappedMerge++;}
   else if(limit>0){const qty=Math.min(limit,l.quantity);cart.push({...l,quantity:qty});addedQty+=qty;if(qty<l.quantity)cappedMerge++;}
   else cappedMerge++;}
  setCart(slug,cart);
  const cappedLines=d.lines.filter((l:any)=>l.capped).length+cappedMerge;
  setMsg(`Order #${o.number} ke ${addedQty} item cart mein dal diye hain${cappedLines?`. Kuch cheezon ki quantity stock ke mutabiq kam rakhi hai — cart mein check kar lein`:''}${d.skipped?.length?`. Ye nahi mile: ${d.skipped.map((x:any)=>`${x.title} (${reorderReasonRoman(x.reason)})`).join(', ')}`:''}. Qeemat checkout par dobara check ho jayegi.`);}
 function wishMove(w:Wish){const cart=getCart(slug);
  const cap=w.maxQuantity&&w.maxQuantity>=1?Math.min(99,w.maxQuantity):99;
  // dec28-next38: one-time line only + shared pool (see reorder).
  const f=cart.find(c=>c.productId===w.productId&&(c.variantId||'')===(w.variantId||'')&&!c.sellingPlanId);
  const otherQty=cart.filter(c=>c!==f&&c.productId===w.productId&&(c.variantId||'')===(w.variantId||'')).reduce((a,c)=>a+c.quantity,0);
  const limit=addLimitFor(cart,f,cap,w.kind==='bundle'?null:w.productId+':'+(w.variantId||''),otherQty); // dec28-next39
  // dec28-next29: cap + kind/shipping/weight truth (was merge-to-99 and
  // digital lines entered the cart as delivery items).
  if(limit<=0||(f&&f.quantity>=limit)){setMsg(`Cart mein pehle se hi "${w.title}" ka sara stock (${cap}) hai${otherQty?' — bundle/subscription wali cheez bhi ek hi stock se aati hai':''} — aur nahi daala gaya. Wishlist mein rakha hai.`);return}
  const pct=w.preorderReleaseAt&&new Date(w.preorderReleaseAt)>new Date()&&w.preorderDepositPercent!=null?Math.min(100,Math.max(0,w.preorderDepositPercent)):null;
  const adv=pct==null?w.price:Math.round(w.price*pct)/100;
  const line={productId:w.productId,variantId:w.variantId||undefined,title:w.title,variant:w.variantTitle||'',price:adv,preorderBalance:pct!=null&&w.price>adv?Math.round((w.price-adv)*100)/100:undefined,preorderReleaseAt:pct!=null?String(w.preorderReleaseAt):undefined,image:w.image,quantity:1,maxQuantity:cap,kind:w.kind,weightKg:w.weightKg||0,requiresShipping:w.requiresShipping!==false};
  if(f){f.quantity=Math.min(limit,f.quantity+1);Object.assign(f,line,{quantity:f.quantity})}
  else cart.push(line);
  setCart(slug,cart);
  setWishlist(slug,getWishlist(slug).filter(i=>!(i.id===w.productId&&(i.variantId||'')===(w.variantId||''))));
  setWishlistState(prev=>prev.filter(i=>!(i.productId===w.productId&&(i.variantId||'')===(w.variantId||''))));
  setMsg(`"${w.title}" cart mein dal diya hai.`);}
 function wishRemove(w:Wish){setWishlist(slug,getWishlist(slug).filter(i=>!(i.id===w.productId&&(i.variantId||'')===(w.variantId||''))));
  setWishlistState(prev=>prev.filter(i=>!(i.productId===w.productId&&(i.variantId||'')===(w.variantId||''))));}
 async function deleteAccount(e:React.FormEvent){e.preventDefault();
  if(deleteText!=='DELETE'||!customer)return;
  const d=await post({action:'delete-account',confirm:'DELETE',email:customer.email});
  if(d?.deleted){localStorage.removeItem(wishSyncedKey(slug));mergedFor.current='';
   setCustomer(null);setOrders([]);setStep('email');
   setMsg('Aapka account aur personal details delete ho gayi hain. Purane orders se naam/pata hata diya gaya hai.');}}
 async function saveProfile(e:React.FormEvent){e.preventDefault();setBusy(true);setMsg('');
  try{const r=await fetch(api,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)setMsg(shopperError(d.error,'Save nahi ho saka — dobara try karein. Likhi hui details yahin hain.'));else{setCustomer(d.customer);setMsg('Profile save ho gaya hai.');}
  }catch{setMsg('Internet ka masla hai — profile save nahi hua, dobara try karein.');}finally{setBusy(false);}}

 if(loading)return <div className={`${styles.card} ${styles.loading}`} role="status" aria-label="Account load ho raha hai"><div className={styles.skeleton}><div className={styles.bar}/><div className={`${styles.bar} ${styles.barShort}`}/></div><p className="muted">Account load ho raha hai…</p></div>;

 if(!customer)return <div className={`${styles.card} ${styles.auth}`}>
  <h1 style={{marginTop:0}}>Mera account <span className="muted" style={{fontSize:16,fontWeight:600,whiteSpace:'nowrap'}}>(My account)</span></h1>
  <p className="muted">{storeName} mein email par aaye code se sign in karein — password nahi hai. Pehli baar hai? Isi se account ban jayega.</p>
  {step==='email'
   ? <form onSubmit={requestOtp} style={{display:'grid',gap:12}}>
      <label htmlFor="acct-email" style={{fontWeight:700}}>Email</label>
      <input id="acct-email" className="input" type="email" required placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}/>
      {emailTypoFix(email)&&<p role="status" style={{margin:0,fontSize:14}}>Kya aapka matlab <button type="button" style={{background:'none',border:0,padding:'10px 2px',minHeight:52,color:'#4d7c0f',fontWeight:800,cursor:'pointer',textDecoration:'underline'}} onClick={()=>setEmail(emailTypoFix(email))}>{emailTypoFix(email)}</button> tha?</p>}
      <button className="btn" style={{minHeight:56,fontSize:16}} disabled={busy}>{busy?'Code bhej rahe hain…':'Email par code bhejein'}</button>
      <p className="muted" style={{margin:0,fontSize:14}}>Account sirf email se banta hai. Email nahi hai? Aam cheezon ka COD order email ke baghair ho sakta hai (download / membership / subscription ke liye email chahiye hoga), aur tracking order number + mobile number se hogi — account zaroori nahi.</p>
      <div style={{borderTop:'1px solid #f0eef7',paddingTop:12,display:'grid',gap:10}}>
       <b>Email nahi hai? Account ke baghair bhi ho jayega:</b>
       <Link className="btn secondary" style={{minHeight:52,justifyContent:'center'}} href={`/s/${slug}/track`}>Order track karein — order number + mobile number</Link>
       <Link className="btn secondary" style={{minHeight:52,justifyContent:'center'}} href={`/s/${slug}/shop`}>Shopping karein — aam cheezon par COD email ke baghair (download / membership / subscription ke liye email chahiye hoga)</Link>
      </div>
     </form>
   : <form onSubmit={verify} style={{display:'grid',gap:12}}>
      <p className="muted" style={{margin:0}}>Code is email par bheja hai: <b style={{overflowWrap:'anywhere'}}>{email}</b></p>
      <label htmlFor="acct-code" style={{fontWeight:700}}>Email par aaya 6-digit code</label>
      <input id="acct-code" className="input otp-input" inputMode="numeric" enterKeyHint="done" maxLength={6} pattern="[0-9]{6}" title="Email par aaya 6-digit code likhein" aria-label="Email par aaya 6-digit code" autoFocus required placeholder="6-digit code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} autoComplete="one-time-code"/>
      <label htmlFor="acct-name" style={{fontWeight:700}}>Naam <span className="muted" style={{fontWeight:400}}>(sirf naye customer ke liye)</span></label>
      <input id="acct-name" className="input" placeholder="Apna naam" value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/>
      <button className="btn" disabled={busy||code.length!==6}>{busy?'Check ho raha hai…':'Sign in karein'}</button>
      <button type="button" className={`btn ${styles.ghost}`} onClick={()=>{setStep('email');setCode('');setCooldown(0);}}>Doosra email use karein</button>
      <button type="button" className={`btn ${styles.ghost}`} disabled={busy||cooldown>0} onClick={requestOtp}>{cooldown>0?`Dobara code bhejein ${cooldown>60?`${Math.floor(cooldown/60)}:${String(cooldown%60).padStart(2,'0')}`:`${cooldown}s`} baad`:'Code dobara bhejein (wahi code aayega)'}</button>
      <p className="muted" style={{margin:0,fontSize:14}}>Code nahi aaya? Email ki spelling check karein, spam / promotions dekhein, phir resend karein — 10 minute tak wahi code chalta hai. Code kisi ko na batayein, store bhi kabhi nahi maangega.
      {whatsappNumber&&<> Phir bhi na aaye to <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Assalamualaikum, account ka code email par nahi aa raha. Mera email: ${email||'-'}`)}`} target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par store se pooch lein</a> (code wahan bhi na bhejein).</>}
      {' '}Order dekhna hai aur account nahi khul raha? <Link href={`/s/${slug}/track`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Order number + mobile se track kar lein</Link> — account zaroori nahi.</p>
     </form>}
  {msg&&<p role="status" aria-live="polite" style={{marginBottom:0}}>{msg}</p>}
  <p className="muted" style={{marginBottom:0}}>Sirf ek order dekhna hai? <Link href={`/s/${slug}/track`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Yahan track karein</Link>.</p>
 </div>;

 const dirty=form.name!==(customer.name||'')||form.phone!==(customer.phone||'')||form.address!==(customer.address||'')||form.city!==(customer.city||'');
 return <div className={styles.wrap}>
  <div className={styles.card} style={{display:'flex',justifyContent:'space-between',gap:16,flexWrap:'wrap',alignItems:'center'}}>
   <div style={{display:'flex',gap:14,alignItems:'center',minWidth:0}}>
    <div className={styles.avatar} aria-hidden="true">{(customer.name||customer.email||'?').trim().charAt(0).toUpperCase()}</div>
    <div style={{minWidth:0}}><h1 style={{margin:'0 0 4px',overflowWrap:'break-word',fontSize:'clamp(22px,6vw,32px)'}}>{customer.name?`Assalamualaikum, ${customer.name}`:'Mera account'}</h1>
    <p className="muted" style={{margin:0,overflowWrap:'anywhere'}}>{customer.email}</p></div></div>
   <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
    <Link className="btn" style={{minHeight:52}} href={`/s/${slug}/shop`}>Shopping jaari rakhein</Link>
    <button className={`btn ${styles.ghost}`} style={{minHeight:52}} onClick={logout}>Sign out karein</button>
   </div>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(160px,100%),1fr))',gap:16}}>
   {[['Orders',String(stats.orders)],['Kul kharcha (total spent)',Array.isArray(stats.spentByCurrency)&&stats.spentByCurrency.length?stats.spentByCurrency.map((x:any)=>money(x.amount,x.currency)).join(' + '):money(stats.spent)],...(loyaltyEnabled?[['Loyalty points',String(stats.points)]]:[])].map(([k,v],i)=>
    <div key={k} className={`${styles.card} ${styles.stat}`} style={{'--i':i+1} as React.CSSProperties}><div className="muted">{k}</div><div className={styles.statValue}>{v}</div></div>)}
  </div>
  {msg&&<p role="status" aria-live="polite" style={{margin:0}}>{msg} <Link href={`/s/${slug}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Cart dekhein</Link></p>}
  <section className={styles.card} style={{'--i':4} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Purane orders (order history)</h2>
   {!orders.length&&<p className="muted">Abhi koi order nahi hai. <Link href={`/s/${slug}/shop`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Shop dekhein</Link> — {customer.email} se kiye gaye orders yahan dikhenge. COD order email ke baghair kiya tha to neeche mobile number se jod lein.</p>}
   <div style={{border:'1px dashed rgba(100,116,139,.45)',borderRadius:14,padding:orders.length?'8px 14px':'12px 14px',marginBottom:14}}>
    <b>Mobile number se order kiya tha (email nahi diya tha)?</b>
    {!orders.length&&<p className="muted" style={{margin:'6px 0 0',fontSize:14}}>Wo order yahan khud nahi aata, kyunke us par email nahi hai. Order number aur wahi mobile number likh kar usay apne account mein jod lein — phir wo yahin dikhega.</p>}
    {!linkOpen
     ?<button type="button" className="btn secondary small" style={{minHeight:52,marginTop:10}} onClick={()=>setLinkOpen(true)}>Phone wala order account mein jodein</button>
     :<form style={{display:'grid',gap:10,marginTop:12}} onSubmit={async e=>{e.preventDefault();
        const d=await post({action:'link-order',number:linkForm.number.trim(),phone:linkForm.phone.trim()});
        if(d){apply(d);setLinkOpen(false);setLinkForm({number:'',phone:''});
         setMsg(`Order ${d.linkedOrder||''} aapke account mein jud gaya hai — ab wo order history mein dikhega.`);}}}>
       <div className="form-grid">
        <div><label htmlFor="link-number">Order number</label>
         <input id="link-number" className="input" required placeholder="SV-…" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={linkForm.number} onChange={e=>setLinkForm({...linkForm,number:e.target.value.replace(/\s+/g,'').toUpperCase()})}/></div>
        <div style={{minWidth:0}}><label htmlFor="link-phone">Checkout wala mobile number</label>
         <PhoneInput id="link-phone" strictMobile required value={linkForm.phone} onChange={v=>setLinkForm({...linkForm,phone:v})}/>
         {linkForm.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(linkForm.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(linkForm.phone).display}</b></>}</p>}</div>
       </div>
       <div className="row" style={{gap:8,flexWrap:'wrap'}}>
        <button className="btn small" style={{minHeight:52}} disabled={busy}>{busy?'Jod rahe hain…':'Order jodein'}</button>
        <button type="button" className="btn secondary small" style={{minHeight:52}} onClick={()=>setLinkOpen(false)}>Wapas</button>
       </div>
      </form>}
   </div>
   {stats.orders>1&&<div className={styles.orderTools}>
    <input className={`input ${styles.orderSearch}`} type="search" placeholder="Order number ya product dhoondein…" aria-label="Apne orders dhoondein"
     value={orderQuery} onChange={e=>setOrderQuery(e.target.value)}/>
    <div className={styles.chips} role="group" aria-label="Order ki halat se filter karein">
     {['all',...Object.keys(STATUS).filter(s=>statusCounts[s])].map(s=>
      <button key={s} type="button" aria-pressed={orderStatus===s}
       className={`${styles.chip}${orderStatus===s?` ${styles.chipOn}`:''}`} onClick={()=>setOrderStatus(s)}>
       {s==='all'?'Sab':STATUS[s]} <span className={styles.chipCount}>{s==='all'?stats.orders:statusCounts[s]}</span>
      </button>)}
    </div>
   </div>}
   {stats.orders>0&&!visibleOrders.length&&!loading&&<p className="muted" role="status">Is search/filter par koi order nahi mila{orderQuery.trim()?` — “${orderQuery.trim()}”`:''}{orderStatus!=='all'?` · halat: ${STATUS[orderStatus]||orderStatus}`:''}. <button type="button" className={styles.clearBtn} onClick={()=>{setOrderQuery('');setOrderStatus('all');}}>Filter saaf karein</button></p>}
   <div style={{display:'grid',gap:14}}>
    {visibleOrders.map((o,i)=><article key={o.id} className={styles.order} style={{'--i':i} as React.CSSProperties}>
     <div className="row between" style={{flexWrap:'wrap',gap:8}}>
      <b>#{o.number}</b><span className={`pill ${styles.pill}`} data-status={orderState(o)}>{statusLabel(o)}</span>
      <span className="muted">{new Date(o.createdAt).toLocaleDateString()}</span>
      <b>{money(o.total,o.currency)}</b>
     </div>
     <ul style={{margin:'10px 0',paddingLeft:18}}>
      {o.items.map(i=><li key={i.id} style={{overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity} — {money(i.price*i.quantity,o.currency)}</li>)}
     </ul>
     <p className="muted" style={{margin:0}}>
      Payment: {payLabel(o.paymentMethod,o.noShip)}{o.noShip?' · Delivery nahi hai (download / membership)':o.shipping?` · Delivery ${money(o.shipping,o.currency)}${o.shippingDiscount?` (code se ${money(o.shippingDiscount,o.currency)} kam)`:''}`:o.shippingDiscount?` · Shipping charges nahi lage (code se ${money(o.shippingDiscount,o.currency)} bach gaye)`:' · Shipping charges nahi lage'}{o.tax?` · ${o.taxLabel||'Tax'}${o.taxRate?` (${o.taxRate}%)`:''} ${money(o.tax,o.currency)}${o.taxInclusive?' (qeemat mein shamil)':''}`:''}
      {/* dec28-next35: split tenders + extras — discount bundled promo+gift
          and loyalty/COD fee/tip/wrap were missing, lines never summed. */}
      {(o.promoDiscount||0)>0?` · Discount${o.discountCode?` (${o.discountCode})`:''} −${money(o.promoDiscount!,o.currency)}`:''}
      {(o.giftCardAmount||0)>0?` · Gift card −${money(o.giftCardAmount!,o.currency)}`:''}
      {o.discount>0&&!(o.promoDiscount||0)&&!(o.giftCardAmount||0)?` · Discount${o.discountCode?` (${o.discountCode})`:''} −${money(o.discount,o.currency)}`:''}
      {(o.loyaltyDiscount||0)>0?` · Loyalty points${o.loyaltyPointsRedeemed?` (${o.loyaltyPointsRedeemed})`:''} −${money(o.loyaltyDiscount!,o.currency)}`:''}
      {(o.codFee||0)>0?` · COD fee ${money(o.codFee!,o.currency)}`:''}
      {o.giftWrap?` · Gift wrap ${o.giftWrapFee?money(o.giftWrapFee,o.currency):'muft'}`:''}
      {(o.tip||0)>0?` · Tip ${money(o.tip!,o.currency)}`:''}
      {` · Kul (total) ${money(o.total,o.currency)}`}
      {o.preorderBalance&&o.preorderBalance>0&&!['cancelled','refunded','returned','failed','draft'].includes(orderState(o))?` · Pre-order ke baaki ${money(o.preorderBalance,o.currency)} release par dene honge${o.preorderReleaseAt?` (${new Date(o.preorderReleaseAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})})`:''} — ye baaki rakam upar walay total mein shamil nahi hai`:''}
      {' · '}<Link href={`/s/${slug}/track?order=${encodeURIComponent(o.number)}`} aria-label={`Order ${o.number} track karein`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Order track karein</Link>
     </p>
     {orderState(o)==='awaiting_payment'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Payment abhi confirm nahi hui — order tabhi pakka hoga jab payment clear hogi. Paisay kat chuke hain to dobara pay na karein; kuch minute baad track karein, pending payment wahi se mukammal ho sakti hai.</p>}
     {orderState(o)==='failed'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Payment nahi hui, is liye ye order confirm nahi hai aur {o.noShip?'download / membership nahi milegi':'parcel nahi aayega'}. Paisay kat gaye hon to dobara pay na karein — pehle store ko payment screenshot dikhayein (card number kabhi na bhejein).</p>}
     {orderState(o)==='draft'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Ye order abhi confirm nahi hua — {o.noShip?'download / membership ki':'parcel ki'} umeed na rakhein. Confirmation chahiye thi to store se rabta karein.</p>}
     {((o as any).refundedMinor>0)&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Is order ke {money(minorToMajor((o as any).refundedMinor,o.currency||'PKR'),o.currency)} wapas hue hain{orderState(o)==='partially_refunded'||String((o as any).paymentStatus||'')==='partially_refunded'?' — baaki order waisa hi hai':''}.</p>}
     <div className="row" style={{gap:8,marginTop:10,flexWrap:'wrap'}}>
      <button type="button" className="btn small" style={{minHeight:52}} disabled={reordering===o.id} onClick={()=>reorder(o)}>
       {reordering===o.id?'Cart mein dal rahe hain…':'Dobara khareedein (Buy again)'}</button>
      <Link className={`btn small ${styles.ghost}`} style={{minHeight:52}} href={`/s/${slug}/cart`}>Cart dekhein</Link>
     </div>
     <CustomerReturn slug={slug} number={o.number} email={customer.email} status={orderState(o)} rawStatus={o.status}
      items={o.items.map(i=>({...i,productId:i.productId||undefined}))} options={returnOptions}
      initialCases={returns.filter((c:any)=>c.orderId===o.id)} noShip={o.noShip}/>
    </article>)}
   {ordersPage.hasMore&&<button type="button" className={`btn ${styles.ghost}`} disabled={busy}
     onClick={()=>fetchOrders(ordersPage.page+1,true)}>
     Aur orders dekhein ({orders.length} / {ordersPage.total})</button>}
   </div>
  </section>
  {wishlistEnabled&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Wishlist</h2>
   {!wishlist.length&&<p className="muted">Abhi kuch save nahi hai. Kisi product par dil (heart) dabayein — save ki hui cheezein account mein har phone par dikhengi. <Link href={`/s/${slug}/wishlist`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Wishlist kholein</Link></p>}
   <div style={{display:'grid',gap:10}}>
    {wishlist.map(w=><div key={w.productId+':'+(w.variantId||'')} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{w.title}</b>{w.variantTitle&&<span className="muted"> · {w.variantTitle}</span>}{w.stock<=0&&<span className="pill" style={{marginLeft:8}}>Stock khatam (sold out)</span>}<br/>
      <span className="muted">{money(w.price)}{w.priceRange?' se shuru':''}{w.preorderReleaseAt&&new Date(w.preorderReleaseAt)>new Date()&&w.preorderDepositPercent!=null&&w.preorderDepositPercent<100?(Math.round(w.price*Math.min(100,Math.max(0,w.preorderDepositPercent)))/100>0?` · pre-order advance ${money(Math.round(w.price*w.preorderDepositPercent)/100)}${w.priceRange?' se shuru':''}, baaki release par`:` · pre-order: abhi advance nahi hai — kul ${money(w.price)}${w.priceRange?' se shuru':''} release par`):''}{w.savedPrice>w.price?` · qeemat kam hui hai, pehle ${money(w.savedPrice)} thi`:''}</span></span>
     <span className="row" style={{gap:6}}>
      <Link className={`btn small ${styles.ghost}`} style={{minHeight:52}} href={`/s/${slug}/product/${w.productId}`}>Dekhein</Link>
      <button className="btn small" style={{minHeight:52}} disabled={w.stock<=0} onClick={()=>wishMove(w)}>Cart mein dalein</button>
      <button className={`btn small ${styles.ghost}`} style={{minHeight:52}} onClick={()=>wishRemove(w)}>Hata dein</button>
     </span></div>)}
   </div>
  </section>}
  {downloads.length>0&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Downloads (aapki files)</h2>
   <div style={{display:'grid',gap:10}}>
    {downloads.map(d=><div key={d.orderItemId} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{d.fileName}</b><br/><span className="muted">{d.title} · order #{d.orderNumber}
      {d.remaining!==null?` · ${d.downloadLimit} mein se ${d.remaining} download baqi hain`:' · jitni baar chaahein download karein'}
      {d.expiresAt?` · ${d.expired?'khatam ho gaya':'aakhri tareekh'} ${new Date(d.expiresAt).toLocaleDateString()}`:''}</span></span>
     {d.canDownload
      ?<a className="btn small" style={{minHeight:52}} href={`/api/s/${slug}/account/download?item=${encodeURIComponent(d.orderItemId)}`}>Download karein</a>
      :<span className="pill" style={{whiteSpace:'normal',textAlign:'center',maxWidth:'100%'}}>{d.revoked?'Download band hai — store se pooch lein':d.expired?'Waqt khatam ho gaya':'Download limit poori ho gayi'}</span>}
    </div>)}
   </div>
  </section>}
  {returns.length>0&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Wapsi aur refund (returns &amp; refunds)</h2>
   <div style={{display:'grid',gap:8}}>
    {returns.map((c:any)=><p key={c.number} style={{margin:0}}>
     <b>{c.number}</b> · order #{c.orderNumber} · {RETURN_KIND[c.kind]||String(c.kind).replace('_',' ')} · <b>{RETURN_STATUS[c.status]||String(c.status).replace('_',' ')}</b>
     {c.instructions?<><br/><span className="muted">{c.instructions}</span></>:null}
     {c.declineReason?<><br/><span className="muted">{c.declineReason}</span></>:null}
     {(c.refunds||[]).map((r:any,i:number)=><span key={i}><br/><span className="muted">
      Refund {money(minorToMajor(r.amountMinor||0,r.currency||'PKR'),r.currency)} · {REFUND_METHOD[r.method]||String(r.method).replace('_',' ')} · {REFUND_STATUS[r.status]||r.status}
      {r.storeCreditCode?` · code ${r.storeCreditCode} (checkout ke ek hi code box mein likhein)`:''}</span></span>)}
    </p>)}
   </div>
  </section>}
  <section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Save kiye hue address</h2>
   {!addresses.length&&<p className="muted">Abhi koi address save nahi hai. Ek save kar lein — checkout par khud likha aa jayega, dobara type nahi karna parega.</p>}
   <div style={{display:'grid',gap:10}}>
    {addresses.map(a=><div key={a.id} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{a.label}</b>{a.isDefault&&<span className="pill" style={{marginLeft:8}}>Default</span>}<br/>
      <span className="muted">{[a.name,a.line,a.city,a.country,a.phone].filter(Boolean).join(' · ')}</span></span>
     <span className="row" style={{gap:6}}>
      {!a.isDefault&&<button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>addressAction({action:'address-default',addressId:a.id})}>Default banayein</button>}
      <button className={`btn ${styles.ghost}`} onClick={()=>{const m=String(a.line||'').split(' — Landmark: ');setAddrForm({...a,line:m[0],landmark:m.slice(1).join(' — Landmark: ')});}}>Badlein</button>
      <button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>addressAction({action:'address-delete',addressId:a.id})}>Hata dein</button>
     </span>
    </div>)}
   </div>
   {!addrForm&&<button className="btn" style={{marginTop:14}} onClick={()=>setAddrForm({label:'Home',name:customer.name,phone:customer.phone,line:'',city:'',country:'',isDefault:addresses.length===0})}>+ Naya address jodein</button>}
   {addrForm&&<form style={{display:'grid',gap:12,marginTop:14}} onSubmit={e=>{e.preventDefault();
     const {id,landmark,...rest}=addrForm;
     const address={...rest,line:(String(rest.line||'').trim()+(landmark?.trim()?` — Landmark: ${landmark.trim()}`:'')).slice(0,500)};
     addressAction(id?{action:'address-update',addressId:id,address}:{action:'address-add',address});}}>
    <div className="form-grid">
     {(['label','name','city'] as const).map(k=><label key={k}>{{label:'Naam (masalan: Ghar)',name:'Poora naam',city:'City (shehar)'}[k]}
      <input className="input" value={addrForm[k]||''} onChange={e=>setAddrForm({...addrForm,[k]:e.target.value})}/></label>)}
     <div style={{minWidth:0}}><label>Phone (store / rider isi par call karega)</label><PhoneInput value={addrForm.phone||''} onChange={v=>setAddrForm({...addrForm,phone:v})}/>
      {addrForm.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(addrForm.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(addrForm.phone).display}</b></>}</p>}</div>
     <div><label>Mulk (country)</label><CountrySelect valueMode="name" value={addrForm.country||'Pakistan'} onChange={v=>setAddrForm({...addrForm,country:v})}/></div>
    </div>
    <label>Address (ghar, gali, area)<input className="input" required placeholder="Ghar / flat no., gali, mohalla, area" value={addrForm.line||''} onChange={e=>setAddrForm({...addrForm,line:e.target.value})} autoComplete="street-address"/></label>
    <label>Qareebi mashhoor jagah / landmark (optional)<input className="input" maxLength={120} placeholder="Masalan: masjid, school ya bazaar ke paas" value={addrForm.landmark||''} onChange={e=>setAddrForm({...addrForm,landmark:e.target.value})}/></label>
    <label className="row" style={{gap:8,minHeight:52}}><input type="checkbox" checked={!!addrForm.isDefault}
     onChange={e=>setAddrForm({...addrForm,isDefault:e.target.checked})}/> Yehi default address rakhein (checkout par yehi aayega)</label>
    <div className="row" style={{gap:8}}>
     <button className="btn" disabled={busy}>{busy?'Save ho raha hai…':'Address save karein'}</button>
     <button type="button" className={`btn ${styles.ghost}`} onClick={()=>setAddrForm(null)}>Wapas</button>
    </div>
   </form>}
  </section>
  <section className={styles.card} style={{'--i':6} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Profile aur delivery address</h2>
   <form onSubmit={saveProfile} className="form-grid" style={{display:'grid',gap:12}}>
    <label>Poora naam<input className="input" required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} autoComplete="name"/></label>
    <div style={{minWidth:0}}><label>Phone (store / rider isi par call karega)</label><PhoneInput value={form.phone} onChange={v=>setForm({...form,phone:v})}/>
     {form.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(form.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(form.phone).display}</b></>}</p>}</div>
    <label>Address (ghar, gali, area)<input className="input" value={form.address} onChange={e=>setForm({...form,address:e.target.value})} autoComplete="street-address"/></label>
    <label>City (shehar)<input className="input" value={form.city} onChange={e=>setForm({...form,city:e.target.value})} autoComplete="address-level2"/></label>
    <div><button className="btn" disabled={busy||!dirty}>{busy?'Save ho raha hai…':'Profile save karein'}</button>{dirty&&<span className={styles.dirty}><span className={styles.dot}/>Tabdeeli save nahi hui</span>}</div>
   </form>
   {msg&&<p role="status" aria-live="polite">{msg}</p>}
  </section>
  <section className={styles.card} style={{'--i':7} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Aapka data</h2>
   <p className="muted">Store ke paas aapki jo maloomat hai wo download kar lein, ya account delete kar dein.
    Delete karne se personal details mit jayengi aur purane orders se naam/pata hat jayega (kul rakam store ke record ke liye rahegi). Ye wapas nahi hoga.</p>
   <div className="row" style={{gap:8,flexWrap:'wrap',marginBottom:14}}>
    <a className={`btn ${styles.ghost}`} href={`/api/s/${slug}/account?export=1`}>Mera data download karein</a>
   </div>
   <form onSubmit={deleteAccount} style={{display:'grid',gap:10,maxWidth:420}}>
    <label>Account delete karne ke liye DELETE likhein
     <input className="input" value={deleteText} onChange={e=>setDeleteText(e.target.value)}
      placeholder="DELETE" autoComplete="off" aria-label="Account delete confirm karne ke liye DELETE likhein"/></label>
    <div><button className="btn danger" disabled={busy||deleteText!=='DELETE'}>
     {busy?'Delete ho raha hai…':'Mera account delete karein'}</button></div>
   </form>
  </section>
 </div>;
}
