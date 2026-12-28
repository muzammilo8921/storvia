'use client';
import CustomSelect from './custom-select';
import {PhoneInput} from './country-select';
import {currencySymbol} from '@/lib/countries';
import {useEffect,useRef,useState} from 'react';
import {EmptyState} from './empty-state';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {FreeShippingBar,captureAbandoned} from './storefront-apps';
import {trackAddToCart} from './pixels';
import {type AppliedDiscount} from './discount-apply';
import {UnifiedCode} from './unified-code';
import {CheckoutEstimatedTotal,isCodBlocked} from './checkout-estimated-total';
import {type AppliedGiftCard} from './gift-card-apply';
import {LoyaltyApply,type AppliedLoyalty} from './loyalty-apply';
import {pickOption} from '@/lib/shipping-zones';
import {shippingOptionsFor,optionFeeMinor} from '@/lib/checkout-shipping';
import {computeTax,taxSettingsForMarket} from '@/lib/tax-settings';
import {marketForCountry,methodAvailability,toMarketMinor,minorToMajor,countryName,currencyExponent} from '@/lib/markets';
import {useLocale} from './language-toggle';
import {shopperError} from '@/lib/shopper-error';
import {optionsForProduct,optionValuesFor,valueState,findVariant,isPurchasable,purchasableCap,defaultVariant,featuredImage} from '@/lib/product-options';
import {bundleCap} from '@/lib/catalog';
import {romanIntervalLabel} from '@/lib/product-types';
import {poolEffMax,poolCapFor,poolShared,cleanPoolUse,addLimitFor,type PoolUse} from '@/lib/cart-pool';
export type CartItem={productId:string;variantId?:string;sellingPlanId?:string;planLabel?:string;kind?:string;title:string;variant:string;price:number;image:string;quantity:number;weightKg?:number;requiresShipping?:boolean;maxQuantity?:number;poolUse?:PoolUse[];preorderBalance?:number;preorderReleaseAt?:string};
export const cartKey=(slug:string)=>`storvia-cart-${slug}`;
export function getCart(slug:string):CartItem[]{try{const a=JSON.parse(localStorage.getItem(cartKey(slug))||'[]');if(!Array.isArray(a))return[];return a.filter(i=>i&&typeof i.productId==='string'&&Number.isFinite(i.price)).map(i=>({...i,title:String(i.title||''),variant:String(i.variant||''),image:String(i.image||''),quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1))),maxQuantity:Number.isFinite(i.maxQuantity)&&i.maxQuantity>=1?Math.min(99,Math.floor(i.maxQuantity)):undefined,poolUse:cleanPoolUse(i.poolUse),preorderBalance:Number.isFinite(i.preorderBalance)&&i.preorderBalance>0?i.preorderBalance:undefined,preorderReleaseAt:typeof i.preorderReleaseAt==='string'?i.preorderReleaseAt:undefined}))}catch{return[]}}
export function setCart(slug:string,items:CartItem[]){localStorage.setItem(cartKey(slug),JSON.stringify(items));window.dispatchEvent(new Event('storvia-cart'))}
export const cartNoteKey=(slug:string)=>`storvia-cart-note-${slug}`;
export function getCartNote(slug:string){try{return (localStorage.getItem(cartNoteKey(slug))||'').slice(0,500)}catch{return ''}}
export function setCartNote(slug:string,note:string){try{note?localStorage.setItem(cartNoteKey(slug),note.slice(0,500)):localStorage.removeItem(cartNoteKey(slug))}catch{}}
// Shopper readback helpers (Sebastian47 human-POV): show the phone the way
// a Pakistani shopper reads it (0300 1234567) so a wrong digit is spotted
// before the rider calls a stranger. Display only — stored value unchanged.
export function phoneReadback(raw:string):{display:string;warn:string}{
 const d=String(raw||'').replace(/[^0-9]/g,'');
 const local=d.startsWith('92')&&d.length===12?'0'+d.slice(2):d;
 if(/^03\d{9}$/.test(local))return{display:`${local.slice(0,4)} ${local.slice(4)}`,warn:''};
 if(local.startsWith('03'))return{display:local,warn:`Mobile number 11 digits hona chahiye (03xx xxxxxxx) — abhi ${local.length} digits hain.`};
 if(d.startsWith('92')&&d.length!==12)return{display:String(raw||'').trim(),warn:'Number adhoora lag raha hai — Pakistan ka mobile 03 se shuru hota hai, kul 11 digits (masalan 0300 1234567).'};
 return{display:String(raw||'').trim(),warn:''};
}
// Common email typos: offer a one-tap fix instead of a lost confirmation.
export function emailTypoFix(raw:string):string{
 const m=String(raw||'').trim().toLowerCase().match(/^([^@\s]+)@([^@\s]+)$/);if(!m)return'';
 const fix:Record<string,string>={'gmial.com':'gmail.com','gamil.com':'gmail.com','gmai.com':'gmail.com','gmail.con':'gmail.com','gmail.co':'gmail.com','hotmial.com':'hotmail.com','hotmai.com':'hotmail.com','yaho.com':'yahoo.com','yahoo.con':'yahoo.com','outlok.com':'outlook.com','icloud.con':'icloud.com'};
 return fix[m[2]]?`${m[1]}@${fix[m[2]]}`:'';
}
export const PK_CITIES=['Karachi','Lahore','Islamabad','Rawalpindi','Faisalabad','Multan','Peshawar','Quetta','Hyderabad','Sialkot','Gujranwala','Bahawalpur','Sargodha','Abbottabad','Mardan','Sukkur','Larkana','Sheikhupura','Rahim Yar Khan','Jhang','Gujrat','Kasur','Okara','Sahiwal','Wah Cantt','Dera Ghazi Khan','Mirpur','Muzaffarabad','Gilgit','Skardu'];
export function CartCount({slug}:{slug:string}){
 const {t}=useLocale();const [n,setN]=useState(0);
 useEffect(()=>{const f=()=>setN(getCart(slug).reduce((a,i)=>a+i.quantity,0));const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))f()};f();window.addEventListener('storvia-cart',f);window.addEventListener('storage',g);return()=>{window.removeEventListener('storvia-cart',f);window.removeEventListener('storage',g)}},[slug]);
 return <span>{t('cart')}{n?` (${n})`:''}</span>
}
export function AddToCart({slug,product,currency='Rs'}:{slug:string;product:any;currency?:string}){
 const router=useRouter();const {t}=useLocale();
 const variants=(product.variants||[]).filter((v:any)=>v.active!==false)
   .sort((a:any,b:any)=>(a.position||0)-(b.position||0));
 const realVariants=variants.length>1;
 const options=optionsForProduct(product,variants);
 const grouped=realVariants&&options.length>0;
 const initial=defaultVariant(variants);
 const [variantId,setVariantId]=useState(initial?.id||'');
 const [selection,setSelection]=useState<Record<string,string>>(
   initial&&options.length?optionValuesFor(initial,options):{});
 const [qty,setQty]=useState(1);const [qtyDraft,setQtyDraft]=useState<string|null>(null);const [msg,setMsg]=useState('');const [variantMsg,setVariantMsg]=useState('');const addLock=useRef(0);
 const [typeInfo,setTypeInfo]=useState<any>(null);const [planId,setPlanId]=useState('');
 useEffect(()=>{let live=true;
  fetch(`/api/s/${slug}/product-types?productId=${product.id}`).then(r=>r.ok?r.json():null)
   .then(d=>{if(live&&d)setTypeInfo(d)}).catch(()=>{});
  return()=>{live=false}},[slug,product.id]);
 const plans=(typeInfo?.plans||[]).filter((pl:any)=>!pl.variantId||pl.variantId===variantId);
 // dec28-next25: sticky bar mirrors plan choice too (else it silently
 // adds one-time after shopper picked subscription above).
 useEffect(()=>{window.dispatchEvent(new CustomEvent('storvia-plan-select',
  {detail:{productId:product.id,planId}}))},[planId,product.id]);
 const plan=plans.find((pl:any)=>pl.id===planId)||null;
 const kind=typeInfo?.kind||product.kind||'physical';
 const preorderAt=typeInfo?.preorderReleaseAt||product.preorderReleaseAt;
 const isPreorder=preorderAt&&new Date(preorderAt)>new Date();
 const variant=variants.find((v:any)=>v.id===variantId)||initial;
 const basePrice=variant?variant.price:product.price;
 // dec28-next33: deposit % from the server prop first paint; the
 // product-types fetch only refreshes it. Fetch-only meant full price
 // + invented compare-at sale until it landed, forever if it failed.
 const depositPct=typeInfo?.preorderDepositPercent??product.preorderDepositPercent??null;
 const price=plan?(plan.trialDays>0?0:Math.round(basePrice*(1-Math.min(90,plan.discountPercent||0)/100)*100)/100)
   :isPreorder&&depositPct!=null?Math.round(basePrice*depositPct)/100
   :basePrice;
 // Product compare-at belongs to the base/single price; beside a chosen
 // variant of many it invents a sale that variant never had.
 // dec28-next30: deposit preorder — price is only the advance; balance
 // is due at release (preorderSplit). Unlabelled, Rs 1,000 beside a
 // Rs 5,000 headline read as the full price, and compare-at invented
 // an 83%-off sale. Balance travels on the cart line to checkout.
 const preorderBalance=isPreorder&&depositPct!=null
  ?Math.max(0,Math.round((basePrice-Math.round(basePrice*depositPct)/100)*100)/100):0;
 const stock=variant?variant.stock:product.stock;
 // dec28-next26: virtual (digital/membership/live preorder) variants all
 // sell at stock 0 — variant buttons were disabled + "sold out", grouped
 // options struck through, and the stock line claimed backorder, while
 // the sticky bar (next25) already let the shopper pick any variant.
 const virtual=['digital','membership'].includes(kind)||!!isPreorder;
 // dec28-next34: bundle cap/buyable from components (server DTO), never
 // the bundle's own stock — buy box said sold out / allowed 99 while
 // cart+checkout used component stock.
 const bc=bundleCap({...product,kind});
 const cap=virtual?99:bc!==undefined?bc:(variant?purchasableCap(variant):Math.min(99,Math.max(0,stock)));
 const buyable=virtual?true:bc!==undefined?bc>0:(variant?isPurchasable(variant):stock>0);
 const compareAtRaw=variant?(variant.compareAt??(variants.length>1?null:product.compareAt)):product.compareAt;
 // Sold out = no sale to promise (strike + "% kam" on a dead bundle).
 const compareAt=preorderBalance>0||!buyable?null:compareAtRaw;
 const backorder=!virtual&&bc===undefined&&buyable&&variant&&variant.trackStock!==false&&stock<=0;
 const variantSellable=(v:any)=>virtual||(bc!==undefined?bc>0:isPurchasable(v));
 const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
 function choose(v:any,announce=true){
  if(!v)return;
  setVariantId(v.id);setQty(1);setQtyDraft(null);setMsg('');
  if(options.length)setSelection(optionValuesFor(v,options));
  window.dispatchEvent(new CustomEvent('storvia-variant-image',
    {detail:{image:v.image||'',variantTitle:v.title}}));
  // Sticky buy bar mirrors this selection (and vice versa) — one product,
  // one selected variant, wherever the shopper taps.
  if(announce)window.dispatchEvent(new CustomEvent('storvia-variant-select',
    {detail:{productId:product.id,variantId:v.id}}));
 }
 useEffect(()=>{
  const onSync=(e:Event)=>{const d=(e as CustomEvent).detail;
   if(!d||d.productId!==product.id||!d.variantId)return;
   const v=variants.find((x:any)=>x.id===d.variantId);
   if(v&&v.id!==variantId)choose(v,false);};
  window.addEventListener('storvia-variant-select',onSync);
  return()=>window.removeEventListener('storvia-variant-select',onSync);
 }); // re-bound each render so variantId/variants are never stale
 function chooseValue(axis:string,value:string){
  const next={...selection,[axis]:value};
  // Keep the other axes when that combination exists; otherwise jump to the
  // first purchasable variant carrying the chosen value.
  let match=findVariant(variants,options,next);
  if((virtual||bc!==undefined)&&match){setVariantMsg('');choose(match);return}
  if(!match||!isPurchasable(match)){
    const carrying=variants.filter((v:any)=>optionValuesFor(v,options)[axis]===value);
    const alt=carrying.find((v:any)=>variantSellable(v))||carrying[0]||match;
    // Never silently swap the shopper's combination: say what changed.
    if(alt&&alt!==match)setVariantMsg(`"${value}" is combination mein available nahi hai — "${alt.title}" select kar diya hai. Order se pehle check kar lein.`);
    else if(match&&!isPurchasable(match))setVariantMsg(`"${match.title}" sold out hai — doosra option chunein.`);
    match=alt;
  } else setVariantMsg('');
  if(match)choose(match);else setSelection(next);
 }
 function add(goCheckout=false){
  if(!buyable)return;
  // Double-tap dedupe: a fast second tap must not add the quantity twice.
  const now=Date.now();if(now-addLock.current<700)return;addLock.current=now;
  const items=getCart(slug);
  const found=items.find(i=>i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(planId||''));
  // dec28-next37: one-time + subscription lines of the SAME variant share
  // one stock pool — each line capped at full stock let 5+5 through on
  // stock 5, failing only in the checkout transaction.
  const otherQty=virtual?0:items.filter(i=>i!==found&&i.productId===product.id&&(i.variantId||'')===variantId).reduce((a,i)=>a+i.quantity,0);
  // dec28-next39: bundle lines in cart eat this component's pool too.
  const limit=virtual?cap:addLimitFor(items,found,cap,kind==='bundle'?null:product.id+':'+variantId,otherQty);
  const before=found?found.quantity:0;
  if(found){found.quantity=Math.max(found.quantity,Math.min(limit,found.quantity+qty));found.maxQuantity=Math.max(found.quantity,cap);found.price=price;found.planLabel=plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined;found.preorderBalance=preorderBalance||undefined;found.preorderReleaseAt=isPreorder?String(preorderAt):undefined}
  else if(limit>0)items.push({productId:product.id,variantId:variantId||undefined,sellingPlanId:planId||undefined,planLabel:plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined,kind,title:product.title,variant:realVariants?(variant?.title||''):'',price,image:variant?.image||featuredImage(product),quantity:Math.min(limit,qty),maxQuantity:cap,preorderBalance:preorderBalance||undefined,preorderReleaseAt:isPreorder?String(preorderAt):undefined,weightKg:['digital','membership'].includes(kind)?0:(variant?.weightKg>0?variant.weightKg:(product.weightKg||0)),requiresShipping:!['digital','membership'].includes(kind)&&variant?.requiresShipping!==false&&product.requiresShipping!==false});
  setCart(slug,items);
  const inCart=(items.find(i=>i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(planId||''))||{}).quantity||qty;
  setMsg(limit<=0?`Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai, aur nahi daali gayi.`
    :before>=limit?(limit<cap?`Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai, aur nahi daali gayi.`:`Cart mein pehle se hi zyada se zyada ${limit} hain — aur nahi daale gaye. Stock itna hi hai.`)
    :before+qty>limit?`Sirf ${inCart-before} aur daale gaye — kul ${inCart}. Stock itna hi hai, is se zyada available nahi.`
    :t('addedToCart'));trackAddToCart({id:product.id,title:product.title,price,quantity:qty,currency});
  if(goCheckout&&limit>0){const others=items.some(i=>!(i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(planId||'')));
   if(others)try{sessionStorage.setItem(`storvia-buynow-note-${slug}`,String(Date.now()))}catch{}
   router.push(`/s/${slug}/${others?'cart':'checkout'}`)}
 }
 const qtyMax=Math.max(1,cap||1);
 return <div>
  {grouped?options.map(axis=><div key={axis.name} style={{marginBottom:12}}>
    <label>{axis.name==='Variant'?'Option chunein':axis.name}{selection[axis.name]?`: ${selection[axis.name]}`:''}</label>
    <div className="row" style={{flexWrap:'wrap',gap:8}}>{axis.values.map(ov=>{
     const state=virtual||bc!==undefined?(buyable?'available':'soldout'):valueState(variants,options,selection,axis.name,ov.value);
     const selected=selection[axis.name]===ov.value;
     const swatch=ov.color||ov.image;
     return <button key={ov.value} type="button" disabled={state==='unavailable'}
      aria-pressed={selected} aria-label={`${axis.name}: ${ov.value}${state!=='available'?` (${state==='soldout'?t('soldOut'):'unavailable'})`:''}`}
      title={ov.value}
      className={selected?'btn small':'btn secondary small'}
      style={{minHeight:52,...(state!=='available'?{opacity:.45,textDecoration:'line-through',cursor:state==='unavailable'?'not-allowed':'pointer'}:{}),
        ...(swatch?{display:'inline-flex',alignItems:'center',gap:7}:{})}}
      onClick={()=>chooseValue(axis.name,ov.value)}>
      {ov.image
        ? <img src={ov.image} alt="" width={18} height={18} style={{borderRadius:999,objectFit:'cover',border:'1px solid rgba(0,0,0,.15)'}}/>
        : ov.color
          ? <span aria-hidden="true" style={{width:18,height:18,borderRadius:999,background:ov.color,border:'1px solid rgba(0,0,0,.2)',display:'inline-block'}}/>
          : null}
      {ov.value}{state==='soldout'?` — ${t('soldOut')}`:''}</button>})}</div>
   </div>)
  :realVariants&&<><label>{t('variant')}</label><div className="row" style={{flexWrap:'wrap',gap:8}}>{variants.map((v:any)=>
   <button key={v.id} type="button" disabled={!variantSellable(v)} aria-pressed={v.id===variantId}
    className={v.id===variantId?'btn small':'btn secondary small'}
    style={{minHeight:52,maxWidth:'100%',whiteSpace:'normal',overflowWrap:'anywhere',textAlign:'start',...(!variantSellable(v)?{opacity:.45,textDecoration:'line-through',cursor:'not-allowed'}:{})}} onClick={()=>{setVariantMsg('');choose(v)}}>{v.title}{new Set(variants.map((x:any)=>x.price)).size>1?` · ${fmt(v.price)}${isPreorder&&depositPct!=null&&depositPct<100?' kul qeemat':''}`:''}{!variantSellable(v)?` — ${t('soldOut')}`:bc===undefined&&!virtual&&isPurchasable(v)&&v.trackStock!==false&&!String(v.backorder||'').startsWith('allow')&&v.stock>0&&v.stock<=5?` · sirf ${v.stock} bache`:''}</button>)}</div></>}
  {variantMsg&&<p role="status" style={{margin:'10px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{variantMsg}</p>}
  {(kind!=='physical'||isPreorder||typeInfo?.memberOnly)&&<p className="row" style={{gap:6,flexWrap:'wrap',marginTop:14}}>
   {kind==='digital'&&<span className="pill">Foran download (instant)</span>}
   {kind==='bundle'&&<span className="pill">Bundle (ek saath kai cheezein)</span>}
   {kind==='membership'&&<span className="pill">Membership (member ke liye)</span>}
   {isPreorder&&<span className="pill">Pre-order · {new Date(preorderAt).toISOString().slice(0,10)} ke baad bheja jayega</span>}
   {typeInfo?.memberOnly&&<span className="pill">Sirf members ke liye</span>}
  </p>}
  {kind==='bundle'&&typeInfo?.components?.length>0&&<p className="muted">Is bundle mein hai: {typeInfo.components.map((c:any)=>`${c.qty} × ${c.title}${c.variantTitle?` (${c.variantTitle})`:''}`).join(', ')}</p>}
  {kind==='digital'&&typeInfo?.assets?.length>0&&<p className="muted">Files: {typeInfo.assets.map((a:any)=>a.name).join(', ')} — payment ke baad download link milega.</p>}
  {plans.length>0&&<div role="radiogroup" aria-label="Khareedne ka tareeqa" style={{marginTop:14}}>
   <label className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
    <input type="radio" name="buytype" checked={!planId} onChange={()=>setPlanId('')}/>
    <span>Ek baar khareedein · {preorderBalance>0?(Math.round(basePrice*(depositPct??100))/100>0?`advance ${fmt(Math.round(basePrice*(depositPct??100))/100)} (kul qeemat ${fmt(basePrice)})`:`abhi advance nahi, kul qeemat ${fmt(basePrice)} release par`):fmt(basePrice)}</span></label>
   {plans.map((pl:any)=><label key={pl.id} className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
    <input type="radio" name="buytype" checked={planId===pl.id} onChange={()=>setPlanId(pl.id)}/>
    <span>Subscription — {romanIntervalLabel(pl.interval,pl.intervalCount)} khud order · {pl.trialDays?<>aaj <b>Rs 0</b> (pehle {pl.trialDays} din muft trial), phir {fmt(Math.round(basePrice*(1-Math.min(90,pl.discountPercent||0)/100)*100)/100)} {romanIntervalLabel(pl.interval,pl.intervalCount)}</>:fmt(Math.round(basePrice*(1-Math.min(90,pl.discountPercent||0)/100)*100)/100)}
     {pl.discountPercent?` (−${pl.discountPercent}%)`:''}
     <span className="muted" style={{display:'block',fontSize:13}}>Har dafa naya order banta hai jis ki payment aap karte hain. Kabhi bhi rok ya cancel kar sakte hain.</span></span></label>)}
  </div>}
  {<p role="status" style={{margin:'14px 0 0',fontSize:15}}>
   {realVariants&&<><span className="muted">Chuna hua:</span> <b style={{overflowWrap:'anywhere'}}>{variant?.title}</b> · </>}
   {(realVariants||compareAt>price||qty>1||preorderBalance>0)&&<><b>{fmt(price)}</b>{compareAt>price&&<> <s className="muted">{fmt(compareAt)}</s></>}
   {qty>1&&<> · {qty} × {fmt(price)} = <b>{fmt(price*qty)}</b></>}{' · '}</>}{!buyable?<span style={{color:'#b91c1c',fontWeight:700}}>{bc!==undefined?'Bundle ka stock khatam hai':`${t('soldOut')} — doosra option chunein`}</span>
    :backorder?<span style={{color:'#b45309',fontWeight:700}}>Stock khatam hai, backorder par milega — delivery mein waqt lagega</span>
    :cap>0&&cap<=5&&!virtual?<span style={{color:'#b45309',fontWeight:700}}>Sirf {cap} bache hain</span>
    :<span style={{color:'#15803d',fontWeight:700}}>{kind==='digital'?'Foran download milega':kind==='membership'?'Membership foran shuru hogi':isPreorder?'Pre-order hai — release par bheja jayega':'Stock mein hai'}</span>}
   {preorderBalance>0&&<span style={{color:'#b45309',fontWeight:700}}> · {plan?`Aaj subscription wali qeemat hai — pre-order ke baaki ${fmt(preorderBalance*qty)} release par alag dene honge`:price>0?`Ye advance hai — baaki ${fmt(preorderBalance*qty)} release par dene honge (kul qeemat ${fmt(basePrice*qty)})`:`Abhi advance nahi hai — kul ${fmt(preorderBalance*qty)} release par dene honge`}</span>}
   {compareAt>price&&price>0&&<span className="muted"> · {Math.round((1-price/compareAt)*100)}% kam</span>}
   {qty>=qtyMax&&buyable&&cap>0&&cap<99&&<span className="muted"> · Is se zyada quantity available nahi hai</span>}
  </p>}
  <div className="row sv-buy-row" style={{marginTop:18,alignItems:'stretch',flexWrap:'wrap',gap:10}}>
   <div className="row" style={{gap:0,flex:'none'}} role="group" aria-label={t('quantity')}>
    <button type="button" className="btn secondary" aria-label={t('decreaseQuantity')} disabled={qty<=1}
     style={{minWidth:52,minHeight:52,borderRadius:'14px 0 0 14px',fontSize:20}} onClick={()=>{setQtyDraft(null);setQty(Math.max(1,qty-1))}}>−</button>
    <input aria-label={t('quantity')} className="input" type="number" inputMode="numeric" min={1} max={qtyMax} value={qtyDraft??qty} onFocus={e=>e.target.select()} onChange={e=>{const v=e.target.value.replace(/\D/g,'').slice(0,2);setQtyDraft(v);if(v)setQty(Math.min(qtyMax,Math.max(1,Number(v))))}} onBlur={()=>setQtyDraft(null)} style={{width:64,minHeight:52,textAlign:'center',borderRadius:0,fontSize:16}}/>
    <button type="button" className="btn secondary" aria-label={t('increaseQuantity')} disabled={qty>=qtyMax}
     style={{minWidth:52,minHeight:52,borderRadius:'0 14px 14px 0',fontSize:20}} onClick={()=>{setQtyDraft(null);setQty(Math.min(qtyMax,qty+1))}}>+</button>
   </div>
   <button className="btn" disabled={!buyable} style={{flex:'1 1 160px',minHeight:52,justifyContent:'center'}} onClick={()=>add(false)}>{!buyable?t('soldOut'):t('addToCart')}</button>
   <button className="btn secondary sv-buy-now" disabled={!buyable} style={{flex:'1 1 140px',minHeight:52,justifyContent:'center'}} onClick={()=>add(true)}>{t('buyNow')}</button>
  </div>
  {(backorder||!buyable)&&<p className="muted" role="status">{backorder?'Stock khatam hai — backorder par milega, delivery mein waqt lagega. Order karne se pehle store se waqt confirm kar lein.':t('outOfStock')}</p>}
  {msg&&<div className="success" role="status">{msg}{' '}
   <Link href={`/s/${slug}/cart`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px'}}>{t('viewCart')}</Link>
   <Link href={`/s/${slug}/checkout`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px'}}>{t('checkout')}</Link></div>}
 </div>
}
export function ReviewForm({slug,productId}:{slug:string;productId:string}){
 const router=useRouter();const [form,setForm]=useState({authorName:'',authorEmail:'',rating:5,title:'',body:''});
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 return <form className="card" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setErr('');setMsg('');
  try{const r=await fetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productId,...form,rating:Number(form.rating)})});
  const d=await r.json().catch(()=>({}));
  if(r.ok){setMsg(d.status==='pending'?'Shukriya! Review store ke approve karne ke baad dikhega.':'Shukriya! Aapka review lag gaya hai.');router.refresh()}
  else setErr(shopperError(d.error,'Review nahi bheja ja saka — naam aur review check karke dobara try karein. Likha hua yahin hai.'))}
  catch{setErr('Internet ka masla hai — review nahi gaya, likha hua yahin hai. Dobara try karein.')}
  finally{setBusy(false)}}}>
  <h3 style={{marginTop:0}}>Review likhein</h3>{msg&&<div className="success">{msg}</div>}{err&&<div className="error">{err}</div>}
  <div className="form-grid">
   <div><label htmlFor="rv-name">Naam</label><input id="rv-name" className="input" required autoComplete="name" value={form.authorName} onChange={e=>setForm({...form,authorName:e.target.value})}/></div>
   <div><label htmlFor="rv-email">Email</label><input id="rv-email" className="input" type="email" required autoComplete="email" value={form.authorEmail} onChange={e=>setForm({...form,authorEmail:e.target.value})}/></div>
   <div><label htmlFor="rv-rating">Rating (kitne stars)</label><CustomSelect id="rv-rating" className="input" style={{minHeight:52}} value={form.rating} onChange={e=>setForm({...form,rating:Number(e.target.value)})}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} star</option>)}</CustomSelect></div>
   <div><label htmlFor="rv-title">Unwaan (title)</label><input id="rv-title" className="input" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></div>
  </div>
  <label htmlFor="rv-body">Review — cheez kaisi lagi?</label><textarea id="rv-body" className="input" rows={4} required value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
  <p className="muted" style={{fontSize:13,marginTop:10}}>Email sirf is liye hai ke store confirm kar sake ke review asal khareedar ka hai — email public nahi hoga.</p>
  <button className="btn" disabled={busy} style={{marginTop:8,minHeight:52}}>{busy?'Bhej rahe hain…':'Review bhejein'}</button>
 </form>
}
export function CartView({slug,currency,freeOver,accent,showCartNote=true,minOrderAmount=0}:{slug:string;currency:string;freeOver?:number;accent?:string;showCartNote?:boolean;minOrderAmount?:number}){
 const {t}=useLocale();
 const fmtAmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;const [items,setItems]=useState<CartItem[]>([]);const [notice,setNotice]=useState('');const [cartNote,setCartNoteState]=useState('');
 // Undo slots stack: removing a second item must not erase the first
 // item's Undo (single slot did). Each slot restores only its own items
 // into whatever the cart holds by then.
 const [qtyDraft,setQtyDraft]=useState<Record<string,string>>({});
 const [undos,setUndos]=useState<{id:number;removed:{item:CartItem;index:number}[];label:string;note?:string}[]>([]);
 const undoSeq=useRef(0);
 function removeWithUndo(next:CartItem[],label:string,note?:string){
  const removed=items.map((item,index)=>({item,index}))
   .filter(({item})=>!next.some(n=>n.productId===item.productId&&(n.variantId||'')===(item.variantId||'')&&(n.sellingPlanId||'')===(item.sellingPlanId||'')));
  const id=++undoSeq.current;
  setUndos(u=>[...u.slice(-2),{id,removed,label,note}]);update(next);
  setTimeout(()=>setUndos(u=>u.filter(x=>x.id!==id)),9000)} // label says 9s — keep in sync
 function doUndo(id:number){const entry=undos.find(u=>u.id===id);if(!entry)return;
  const next=[...getCart(slug)];
  for(const {item,index} of entry.removed){
   const k=next.findIndex(n=>n.productId===item.productId&&(n.variantId||'')===(item.variantId||'')&&(n.sellingPlanId||'')===(item.sellingPlanId||''));
   if(k>=0){next[k]={...next[k],quantity:Math.max(next[k].quantity,Math.min(poolCapFor(next,next[k]),next[k].quantity+item.quantity))};}
   else{const back={...item,quantity:Math.max(1,Math.min(poolCapFor([...next,item],item)||1,item.quantity))};next.splice(Math.min(index,next.length),0,back);}}
  update(next);
  if(entry.note!==undefined&&!getCartNote(slug)){setCartNote(slug,entry.note);setCartNoteState(entry.note)}
  setUndos(u=>u.filter(x=>x.id!==id))}
 useEffect(()=>{setCartNoteState(getCartNote(slug))},[slug]);
 useEffect(()=>{try{const at=Number(sessionStorage.getItem(`storvia-buynow-note-${slug}`)||0);
   // Timestamp, not consume-on-read: a reload / StrictMode remount right
   // after Buy Now must not eat the explanation before it is seen.
   if(at&&Date.now()-at<120000){setNotice('Buy Now par cart is liye khula hai ke cart mein pehle se bhi items thay — kul rakam check karke checkout karein, ya jo nahi chahiye woh hata dein.');
    const id=setTimeout(()=>{try{sessionStorage.removeItem(`storvia-buynow-note-${slug}`)}catch{}},15000);
    return ()=>clearTimeout(id)}}catch{}},[slug]);
 useEffect(()=>{setItems(getCart(slug))},[slug]);
 // Revalidate stored cart against the server: refresh price/title/image, clamp
 // quantity to real stock, drop deleted/inactive/sold-out lines with a notice,
 // so the cart total always matches what checkout will charge.
 useEffect(()=>{const cur=getCart(slug);if(!cur.length)return;let live=true;
  fetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})})
  .then(r=>r.ok?r.json():null).then(d=>{if(!live||!d?.lines)return;const notes:string[]=[];const next:CartItem[]=[];
   d.lines.forEach((l:any,idx:number)=>{const old=cur[idx];
    if(!l.available){notes.push(l.reason==='members_only'?'Members-only item cart se hata diya — member account se sign in karke khareedein.':`"${old.title||'Ek item'}" cart se hata diya (${l.reason==='out_of_stock'?'stock khatam ho gaya':'ab available nahi hai'}).`);return}
    if(l.price!==old.price)notes.push(`"${l.title}" ki qeemat badal kar ${fmtAmt(l.price)} ho gayi hai — kul rakam check kar lein.`);
    if(l.quantity<old.quantity)notes.push(`"${l.title}" ki quantity available stock ke mutabiq ${l.quantity} kar di hai.`);
    next.push({productId:l.productId,variantId:l.variantId||undefined,sellingPlanId:l.sellingPlanId||undefined,planLabel:l.planLabel||undefined,kind:l.kind,title:l.title,variant:l.variant,price:l.price,image:l.image,quantity:l.quantity,weightKg:l.weightKg||0,requiresShipping:l.requiresShipping!==false,maxQuantity:l.maxQuantity,poolUse:cleanPoolUse(l.poolUse),preorderBalance:l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:l.preorderReleaseAt||undefined})});
   if(JSON.stringify(next)!==JSON.stringify(cur)){setItems(next);setCart(slug,next)}
   if(notes.length)setNotice(notes.join(' '))}).catch(()=>{});
  return()=>{live=false}},[slug,currency]);
 useEffect(()=>{const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))setItems(getCart(slug))};window.addEventListener('storage',g);return()=>window.removeEventListener('storage',g)},[slug]);
 function update(next:CartItem[]){setItems(next);setCart(slug,next)}
 const total=items.reduce((a,i)=>a+i.price*i.quantity,0);
 // dec28-next38: steppers share one stock pool across plan lines —
 // maxQuantity is the pool cap, other lines of the same variant eat it.
 const effMaxOf=(i:CartItem)=>poolEffMax(items,i); // dec28-next39: bundle/component/subscription ek pool
 const undoBar=undos.length>0&&<div style={{display:'grid',gap:8,marginBottom:16}}>{undos.map(u=>
  <div key={u.id} role="status" className="row between" style={{gap:12,flexWrap:'wrap',background:'#111827',color:'#fff',borderRadius:14,padding:'10px 14px'}}>
   <span style={{overflowWrap:'anywhere'}}>{u.label} 9 second ke andar wapas la sakte hain.</span>
   <button type="button" className="btn small" style={{minHeight:52,background:'#a3e635',color:'#111827'}}
    onClick={()=>doUndo(u.id)}>Undo · Wapas lao</button></div>)}</div>;
 if(items.length===0)return <EmptyState kind="cart" title={t('cartEmpty')} action={{label:t('shopNow'),href:`/s/${slug}/shop`}}>{undoBar}{notice&&<div className="error" style={{marginBottom:16}}>{notice}</div>}{freeOver!==undefined&&<div style={{width:'100%',maxWidth:440,textAlign:'start'}}><FreeShippingBar total={0} over={freeOver} currency={currency} accent={accent}/></div>}</EmptyState>;
 return <div>{undoBar}{notice&&<div className="error" style={{marginBottom:16}}>{notice}</div>}
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
  <div className="card">{items.map((i,idx)=><div key={i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')} className="row between" style={{borderBottom:'1px solid #f0eef7',padding:'14px 0',flexWrap:'wrap',gap:10}}>
   <div className="row"><Link href={`/s/${slug}/product/${i.productId}`} aria-label={i.title} style={{flex:'none',display:'block'}}>{i.image
     ?<img src={i.image} alt="" style={{width:64,height:64,objectFit:'cover',borderRadius:12,display:'block'}}/>
     :<span aria-hidden="true" style={{width:64,height:64,borderRadius:12,display:'grid',placeItems:'center',background:'rgba(132,204,22,.14)',fontSize:24}}>🛍</span>}</Link>
   <div style={{minWidth:0,overflowWrap:'anywhere'}}><Link href={`/s/${slug}/product/${i.productId}`} style={{color:'inherit',textDecoration:'none',display:'inline-flex',alignItems:'center',minHeight:52}}><b>{i.title}</b></Link>{i.variant&&<div className="muted">{i.variant}</div>}{i.planLabel&&<div className="muted">{i.planLabel}</div>}<div className="muted">{fmtAmt(i.price)}{i.preorderBalance?<span style={{display:'block',color:'#b45309',fontWeight:600}}>{i.sellingPlanId?'Aaj subscription wali qeemat hai — pre-order ke baaki':i.price>0?'Pre-order advance hai — baaki':'Abhi advance nahi hai — kul'} {fmtAmt(i.preorderBalance*i.quantity)} release par dene honge</span>:null}</div>{effMaxOf(i)<99&&i.quantity>=effMaxOf(i)&&<div role="status" style={{fontSize:13,color:'#b45309',fontWeight:600}}>{poolShared(items,i)||items.some(n=>n!==i&&n.productId===i.productId&&(n.variantId||'')===(i.variantId||''))?`Is cart mein sirf ${effMaxOf(i)} ho sakte hain — bundle/subscription wali cheez bhi ek hi stock se aati hai.`:`Sirf ${i.maxQuantity} available hain — is se zyada nahi mil sakte`}.</div>}</div></div>
   <div className="row sv-cart-controls">
    <button className="btn secondary small" style={{minWidth:52,minHeight:52}} aria-label={i.quantity<=1?`${t('remove')} ${i.title}`:t('decreaseQuantity')} onClick={()=>{const a=[...items];if(a[idx].quantity<=1)removeWithUndo(items.filter((_,k)=>k!==idx),`"${i.title}" cart se hata diya.`);else{a[idx]={...a[idx],quantity:a[idx].quantity-1};update(a)}}}>-</button>
    <input aria-label={t('quantityOf',{title:i.title})} className="input" type="number" inputMode="numeric" min={1} max={effMaxOf(i)} value={qtyDraft[i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')]??i.quantity} style={{width:64,textAlign:'center',minHeight:52,fontSize:16}} onFocus={e=>e.target.select()} onChange={e=>{const k=i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'');const v=e.target.value.replace(/\D/g,'').slice(0,2);setQtyDraft(d=>({...d,[k]:v}));if(v){const a=[...items];a[idx]={...a[idx],quantity:Math.min(effMaxOf(i),Math.max(1,Number(v)))};update(a)}}} onBlur={()=>setQtyDraft(d=>{const n={...d};delete n[i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')];return n})}/>
    <button className="btn secondary small" style={{minWidth:52,minHeight:52}} aria-label={t('increaseQuantity')} disabled={i.quantity>=effMaxOf(i)} onClick={()=>{const a=[...items];a[idx]={...a[idx],quantity:Math.min(effMaxOf(i),a[idx].quantity+1)};update(a)}}>+</button>
    <b>{fmtAmt(i.price*i.quantity)}</b>
    <button className="btn secondary small sv-remove" style={{minHeight:52}} onClick={()=>removeWithUndo(items.filter((_,j)=>j!==idx),`"${i.title}" cart se hata diya.`)}>{t('remove')}</button>
   </div></div>)}
   <button className="btn secondary small sv-clear-cart" style={{marginTop:14,minHeight:52}} onClick={()=>{removeWithUndo([],'Cart khaali kar diya.',cartNote);setCartNote(slug,'');setCartNoteState('')}}>{t('clearCart')}</button>
  </div>
  <div className="card"><h3 style={{marginTop:0}}>{t('summary')}</h3>
   {freeOver!==undefined&&(items.some(i=>i.requiresShipping!==false)
    ?<FreeShippingBar total={total} over={freeOver} currency={currency} accent={accent} preDiscount/>
    :<p className="muted" role="status" style={{fontWeight:600}}>Is cart mein delivery wali cheez nahi hai — delivery charges nahi lagenge.</p>)}
   <p className="row between"><span>{t('items')}</span><b>{items.reduce((a,i)=>a+i.quantity,0)}</b></p>
   <p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('subtotal')}</span><b><bdi>{fmtAmt(total)}</bdi></b></p>
   {showCartNote&&<><label htmlFor="cart-note">Order note (optional — zaroori nahi) — delivery ke liye kuch kehna hai?</label>
   <textarea id="cart-note" className="input" rows={2} maxLength={500} placeholder="Masalan: sham ko deliver karein, gate par call kar lein" value={cartNote}
    onChange={e=>{setCartNoteState(e.target.value);setCartNote(slug,e.target.value)}}/></>}
   {items.some(i=>i.preorderBalance)&&<p className="muted" role="status" style={{fontWeight:600}}>Is kul mein pre-order ki aaj wali rakam shamil hai — baaki {fmtAmt(items.reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0))} release par alag dene honge, wo is kul mein shamil nahi hain.</p>}
   {items.some(i=>i.requiresShipping!==false)
    ?<p className="muted">Shipping checkout par add hogi — wahan kul rakam (total) saaf dikhegi, order se pehle.</p>
    :<p className="muted">Delivery charges nahi hain — checkout par yehi kul rakam hogi (koi code lagayein to kam ho sakti hai).</p>}
   {minOrderAmount>0&&total<minOrderAmount&&<div className="error" role="alert" style={{marginBottom:12}}>Is store par kam se kam {fmtAmt(minOrderAmount)} ka order hota hai — abhi {fmtAmt(total)} hai, {fmtAmt(minOrderAmount-total)} ki aur cheezein add karein, phir checkout hoga. (Discount se pehle wali rakam ginni jati hai.)</div>}
   <Link className="btn sv-cart-checkout" href={minOrderAmount>0&&total<minOrderAmount?`/s/${slug}/shop`:`/s/${slug}/checkout`} style={{width:'100%',justifyContent:'center',minHeight:56,fontSize:16}}>{minOrderAmount>0&&total<minOrderAmount?`Aur cheezein add karein — ${fmtAmt(minOrderAmount-total)} baaki hai`:`${t('checkout')} · ${fmtAmt(total)}`}</Link>
   <Link className="btn secondary" href={`/s/${slug}/shop`} style={{width:'100%',justifyContent:'center',marginTop:10,minHeight:52}}>{t('continueShopping')}</Link>
  </div>
 </div></div>
}
/** SHA-256 hex for the interrupted-checkout signature: only the digest
 * is kept in localStorage, never the raw payload (which carries discount/
 * gift codes, phone and address). Falls back to a non-reversible FNV hash
 * padded to the same shape when SubtleCrypto is unavailable. */
async function sha256Hex(s:string):Promise<string>{
 try{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}catch{
  let h1=0x811c9dc5,h2=0x01000193;for(let i=0;i<s.length;i++){h1=Math.imul(h1^s.charCodeAt(i),0x01000193);h2=Math.imul(h2+s.charCodeAt(i),0x811c9dc5)}
  return ((h1>>>0).toString(16).padStart(8,'0')+(h2>>>0).toString(16).padStart(8,'0')).repeat(4)}}
export function CheckoutForm({prefill,whatsappNumber='',slug,currency,codEnabled,minOrderAmount=0,bankTransferEnabled=false,bankDetails='',codFee=0,codMinOrder=0,codMaxOrder=0,codInstructions='',abandonedApp,loyaltyApp,freeOver,accent,checkout,shippingSettings,markets}:{slug:string;currency:string;codEnabled:boolean;minOrderAmount?:number;bankTransferEnabled?:boolean;bankDetails?:string;codFee?:number;codMinOrder?:number;codMaxOrder?:number;codInstructions?:string;abandonedApp?:boolean;loyaltyApp?:boolean;freeOver?:number;accent?:string;checkout?:any;shippingSettings?:any;markets?:any;prefill?:{name:string;email:string;phone:string;address:string;city:string};whatsappNumber?:string}){
 const co={requirePhone:true,companyField:'hidden',showOrderNote:true,orderNoteRequired:false,orderNoteLabel:'Order note (optional)',allowDiscountCodes:true,allowGiftCards:true,termsRequired:false,termsText:'',marketingOptInEnabled:false,marketingOptInLabel:'',marketingOptInDefaultChecked:false,checkoutNotice:'',showCartNote:true,tipEnabled:false,tipLabel:'Add a tip',tipPresets:[5,10,15],allowCustomTip:true,giftMessageEnabled:false,giftWrapEnabled:false,giftWrapFee:0,...(checkout||{})};
 // Exact platform defaults (incl. already-saved settings) read Roman;
 // seller's own label wording is never rewritten.
 if(co.orderNoteLabel==='Order note (optional)')co.orderNoteLabel='Order note (optional — zaroori nahi)';
 if(co.tipLabel==='Add a tip')co.tipLabel='Tip dein (optional — zaroori nahi)';
 const [marketCountry,setMarketCountry]=useState<string>(markets?.markets?.find((m:any)=>m.isDefault)?.country||markets?.markets?.[0]?.country||'');
 // Header market selector (components/market-selector) writes localStorage
 // and dispatches 'storvia-market'; checkout must follow it live, not only
 // on mount, or totals/shipping/payment methods stay on the old market.
 useEffect(()=>{const read=()=>{try{const saved=localStorage.getItem(`storvia-market-${slug}`);
   if(saved&&markets?.markets?.some((m:any)=>m.country===saved&&m.active!==false))setMarketCountry(saved)}catch{}};
  read();
  const g=(e:StorageEvent)=>{if(e.key===`storvia-market-${slug}`)read()};
  window.addEventListener('storvia-market',read);
  window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-market',read);window.removeEventListener('storage',g)}},[slug]); // eslint-disable-line
 const market=markets?marketForCountry(markets,marketCountry||undefined):null;
 const availability=markets&&market?methodAvailability({businessCountry:markets.businessCountry,market,connected:markets.connected||[],bankReady:!!bankDetails}):null;
 const [pay,setPay]=useState<string>(codEnabled?'cod':'bank_transfer');
 useEffect(()=>{if(availability&&!availability.find(a=>a.provider===pay&&a.available)){
   const first=availability.find(a=>a.available);if(first)setPay(first.provider)}},[marketCountry]); // eslint-disable-line
 const checkoutOpen=availability?availability.some(a=>a.available):(codEnabled||bankTransferEnabled);
 const displayCurrency=currencySymbol(market?market.currency:currency);
 const conv=(base:number)=>market?minorToMajor(toMarketMinor(base,market),market.currency):base;
 const router=useRouter();const {locale,t}=useLocale();const [items,setItems]=useState<CartItem[]|null>(null);
 const [form,setForm]=useState({name:prefill?.name||'',email:prefill?.email||'',phone:prefill?.phone||'',company:'',address:prefill?.address||'',city:prefill?.city||'',province:'',postalCode:'',note:'',discountCode:'',giftCardCode:''});const [shipOptionId,setShipOptionId]=useState('');const [terms,setTerms]=useState(false);const [mkt,setMkt]=useState(!!co.marketingOptInDefaultChecked);
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 const [landmark,setLandmark]=useState('');const [draftNote,setDraftNote]=useState('');
 const draftKey=`storvia-checkout-draft-${slug}`;
 const draftRef=useRef<any>(null);draftRef.current={form,landmark,pay};
 // Autosave draft on this phone only: switching to WhatsApp / a wallet app
 // (or the browser killing the tab) must not wipe a half-filled checkout.
 useEffect(()=>{try{const raw=localStorage.getItem(draftKey);if(!raw)return;
   const d=JSON.parse(raw);if(!d||typeof d!=='object')return;
   // Stale drafts (shared phone, old address) expire; a signed-in shopper
   // never gets a different person's guest draft over their own prefill.
   if(d.at&&Date.now()-d.at>7*24*3600*1000){localStorage.removeItem(draftKey);return}
   if(prefill?.email&&d.form?.email&&String(d.form.email).trim().toLowerCase()!==prefill.email.trim().toLowerCase())return;
   if(d.form)setForm(f=>({...f,...Object.fromEntries(Object.entries(d.form).filter(([k,v])=>typeof v==='string'&&v))}));
   if(typeof d.landmark==='string')setLandmark(d.landmark);
   if(typeof d.pay==='string'&&d.pay)setPay(d.pay);
   setDraftNote('Aapki pichli details wapas aa gayi hain — is phone par saved thi.')}catch{}},[slug]); // eslint-disable-line
 useEffect(()=>{const save=()=>{try{const d=draftRef.current;
    if(Object.values(d.form).some(v=>String(v||'').trim())||d.landmark)
     // Discount/gift codes are money — never park them in localStorage.
     localStorage.setItem(draftKey,JSON.stringify({...d,at:Date.now(),form:{...d.form,discountCode:'',giftCardCode:''}}))}catch{}};
   const id=setTimeout(save,500);
   const onHide=()=>{if(document.visibilityState==='hidden')save()};
   document.addEventListener('visibilitychange',onHide);
   window.addEventListener('pagehide',save);
   return()=>{clearTimeout(id);document.removeEventListener('visibilitychange',onHide);
    window.removeEventListener('pagehide',save)}},[form,landmark,pay,draftKey]);
 function clearDraft(){// Clearing saved details must NOT erase the interrupted-order
  // guard (pending key/idempotency): that guard is what stops a duplicate
  // order if the earlier submit actually reached the store.
  try{localStorage.removeItem(draftKey)}catch{}setDraftNote('');
  setLandmark('');setForm({name:prefill?.name||'',email:prefill?.email||'',phone:prefill?.phone||'',company:'',address:prefill?.address||'',city:prefill?.city||'',province:'',postalCode:'',note:'',discountCode:'',giftCardCode:''})}
 const [tipPercent,setTipPercent]=useState(0);const [tipCustom,setTipCustom]=useState('');
 const [giftWrap,setGiftWrap]=useState(false);const [giftMessage,setGiftMessage]=useState('');
 const idemRef=useRef<{key:string;sig:string}>({key:'',sig:''});
 const [priceConsent,setPriceConsent]=useState('');
 const [interrupted,setInterrupted]=useState(false);
 const pendingKey=`storvia-checkout-pending-${slug}`;
 // Interrupted checkout: a submit whose response never arrived (tab killed,
 // network drop, payment app switch) keeps its idempotency key on this
 // phone, so resubmitting replays the SAME order instead of duplicating it.
 useEffect(()=>{try{const d=JSON.parse(localStorage.getItem(pendingKey)||'null');
   if(d?.key&&d?.sig&&Date.now()-(d.at||0)<2*3600_000){
    // Legacy entries stored the raw payload signature — form fields incl.
    // discount/gift codes, phone and address — in localStorage. Hash it
    // in place now so that plaintext does not sit on a shared phone.
    if(!/^[0-9a-f]{64}$/.test(String(d.sig))){
     sha256Hex(String(d.sig)).then(h=>{try{localStorage.setItem(pendingKey,
      JSON.stringify({key:d.key,sig:h,at:d.at}))}catch{};idemRef.current={key:d.key,sig:h}});
     setInterrupted(true);return}
    idemRef.current={key:d.key,sig:d.sig};setInterrupted(true)}
   else if(d)localStorage.removeItem(pendingKey)}catch{}},[slug]); // eslint-disable-line
 useEffect(()=>{const n=getCartNote(slug);if(n)setForm(f=>f.note?f:{...f,note:n})},[slug]);const [appliedDisc,setAppliedDisc]=useState<AppliedDiscount|null>(null);const [appliedGift,setAppliedGift]=useState<AppliedGiftCard|null>(null);const [appliedLoyalty,setAppliedLoyalty]=useState<AppliedLoyalty|null>(null);
 useEffect(()=>{setItems(getCart(slug))},[slug]);
 // Stale checkout (jan P0): emptying/changing the cart elsewhere (drawer,
 // cart page, another tab) must clear/update this checkout, not leave a
 // payable stale order. Discount/gift previews are dropped on cart change
 // because their amounts were computed for the old cart.
 const itemsRef=useRef<CartItem[]|null>(null);itemsRef.current=items;
 useEffect(()=>{const sync=()=>{const next=getCart(slug);
   if(JSON.stringify(itemsRef.current)===JSON.stringify(next))return;
   setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);setItems(next)};
  window.addEventListener('storvia-cart',sync);
  const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))sync()};
  window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-cart',sync);window.removeEventListener('storage',g)}},[slug]);
 // Revalidate against the server on entry (price/stock/availability), same
 // as CartView, so the total below is what checkout will actually charge.
 useEffect(()=>{const cur=getCart(slug);if(!cur.length)return;let live=true;
  fetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})})
  .then(r=>r.ok?r.json():null).then(d=>{if(!live||!d?.lines)return;
   const next:CartItem[]=[];
   d.lines.forEach((l:any)=>{if(l.available)next.push({productId:l.productId,variantId:l.variantId||undefined,sellingPlanId:l.sellingPlanId||undefined,planLabel:l.planLabel||undefined,kind:l.kind,title:l.title,variant:l.variant,price:l.price,image:l.image,quantity:l.quantity,weightKg:l.weightKg||0,requiresShipping:l.requiresShipping!==false,maxQuantity:l.maxQuantity,poolUse:cleanPoolUse(l.poolUse),preorderBalance:l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:l.preorderReleaseAt||undefined})});
   if(JSON.stringify(next)!==JSON.stringify(cur)){setItems(next);setCart(slug,next);
    // Consent only when money/lines actually changed. JSON key order
    // differs between an AddToCart-written cart and these rebuilt lines
    // (maxQuantity position), so a string compare alone demanded
    // "nayi qeemat manzoor hai" on every direct Buy Now → checkout at
    // the SAME subtotal (dec28-next28 harness).
    const moneyChanged=next.length!==cur.length||next.some((n,i)=>n.productId!==cur[i].productId||(n.variantId||'')!==(cur[i].variantId||'')||n.price!==cur[i].price||n.quantity!==cur[i].quantity);
    if(moneyChanged){const oldSub=cur.reduce((a,i)=>a+i.price*i.quantity,0),newSub=next.reduce((a,i)=>a+i.price*i.quantity,0);
     const fmt0=(n:number)=>`${currency} ${Math.round(n).toLocaleString()}`;
     setPriceConsent(next.length<cur.length
       ?`Kuch items ab available nahi hain aur cart se hata diye gaye hain. Naya subtotal ${fmt0(newSub)} hai (pehle ${fmt0(oldSub)} tha).`
       :`Qeemat / quantity badal gayi hai. Naya subtotal ${fmt0(newSub)} hai (pehle ${fmt0(oldSub)} tha). Order sirf aapki manzoori ke baad hoga.`);}
   }}).catch(()=>{});
  return()=>{live=false}},[slug]);
 const total=(items??[]).reduce((a,i)=>a+conv(i.price)*i.quantity,0);
 const baseTotal=(items??[]).reduce((a,i)=>a+i.price*i.quantity,0);
 // Exact total (jan batch 23): same quoteShipping/computeTax math the
 // checkout API runs server-side, on the discounted subtotal + entered
 // city, so shipping/tax/COD fee are known before placing the order.
 const discounted=Math.max(0,total-conv(appliedDisc?.discount||0));
 // Same options engine as the checkout API: zones/rates/pickup/local in the
 // home market, market fee abroad, weight from the (server-revalidated) cart.
 const shipLines=(items??[]).filter(i=>i.requiresShipping!==false);
 const shipOptions=shippingSettings&&market?shippingOptionsFor({settings:shippingSettings,market,configured:!!markets?.configured,opts:{
   city:form.city,province:form.province,postalCode:form.postalCode,country:countryName(market.country),
   subtotal:Math.max(0,baseTotal-(appliedDisc?.discount||0)),
   weightKg:shipLines.reduce((a,i)=>a+(i.weightKg||0)*i.quantity,0),
   itemCount:shipLines.reduce((a,i)=>a+i.quantity,0),
   requiresShipping:shipLines.length>0}}):[];
 const shipOpt=pickOption(shipOptions,shipOptionId||null)||pickOption(shipOptions);
 const shipQuote=shipOpt&&market?{...shipOpt,fee:minorToMajor(optionFeeMinor(shipOpt,market),market.currency)}:null;
 const noDelivery=!!shippingSettings&&shipOptions.length===0;
 const barOver=shipOptions.find(o=>o.kind!=='pickup'&&o.freeOver>0)?.freeOver;
 const taxSettings=shippingSettings?taxSettingsForMarket(shippingSettings,market):shippingSettings;
 const taxQuote=taxSettings?computeTax(taxSettings,{taxable:discounted,shipping:shipQuote?.fee||0,city:form.city,province:form.province,country:market?.country}):null;
 const feeNow=pay==='cod'?conv(codFee):0;
 const shipNet=Math.max(0,(shipQuote?.fee||0)-conv(appliedDisc?.shippingDiscount||0));
 // dec28-next28: shippingDiscount already comes OFF the shipping line
 // (shipNet, same as server Order.shipping). The summary discount lines
 // also subtracted it, so the rows summed to exactTotal − shippingDiscount
 // (free-shipping code: subtotal 2,000, discount −250, delivery Free,
 // total 2,000 — rows implied 1,750). Discount rows are merchandise-only
 // now; the delivery saving is named on the shipping line itself, capped
 // at the chosen option's fee while a re-check is in flight.
 const shipDiscNow=Math.min(conv(appliedDisc?.shippingDiscount||0),shipQuote?.fee||0);
 const shipDiscName=appliedDisc?.applied?.find(a=>a.shippingAmount>0);
 const shipDiscLabel=shipDiscName?(shipDiscName.code||shipDiscName.title):(appliedDisc?.code||'');
 const exp=currencyExponent(market?.currency||'PKR');
 const discSubMinor=market?Math.max(0,(items??[]).reduce((a,i)=>a+toMarketMinor(i.price,market)*i.quantity,0)-toMarketMinor(appliedDisc?.discount||0,market)):Math.round(discounted*100);
 const tipCustomMinor=tipCustom?Math.min(discSubMinor,Math.max(0,Math.round((Number(tipCustom)||0)*10**exp))):0;
 const tipMinorNow=!co.tipEnabled?0:tipPercent>0?Math.round(discSubMinor*tipPercent/100):tipCustomMinor;
 const tipNow=market?minorToMajor(tipMinorNow,market.currency):tipMinorNow/100;
 const wrapNow=co.giftWrapEnabled&&giftWrap?conv(co.giftWrapFee||0):0;
 const loyaltyNow=Math.min(conv(appliedLoyalty?.discount||0),Math.max(0,discounted+shipNet+(taxQuote?.addedToTotal||0)+feeNow+tipNow+wrapNow));
 const beforeGift=Math.max(0,discounted+shipNet+(taxQuote?.addedToTotal||0)+feeNow+tipNow+wrapNow-loyaltyNow);
 const giftNow=Math.min(conv(appliedGift?.applied||0),beforeGift);
 const exactTotal=Math.max(0,beforeGift-giftNow);
 const preorderBalanceTotal=(items??[]).reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0); // due at release, never in exactTotal
 const money=(n:number)=>/^(rs|pkr)$/i.test(String(displayCurrency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${displayCurrency} ${Number(n).toLocaleString(undefined,{maximumFractionDigits:2})}`;
 // dec29-next41: COD email-optional is only for plain physical orders —
 // server rejects no-email digital/membership/subscription/member-only
 // after the whole form, while UI promised optional. Name it up front.
 const emailCartItems=(items??[]).filter(i=>['digital','membership'].includes(i.kind||'')||i.sellingPlanId);
 const emailRequired=pay!=='cod'||emailCartItems.length>0;
 const codBlocked=isCodBlocked({pay:pay as any,subtotal:baseTotal,discount:appliedDisc?.discount||0,codMinOrder,codMaxOrder});
 // dec28-next36: store minimum order lived only as an English server
 // error after the whole form was filled ("Minimum order is X").
 // Server checks the pre-discount subtotal — mirror exactly that.
 const minOrderBlocked=minOrderAmount>0&&baseTotal<minOrderAmount;
 // dec28-next37: seller max-per-item / max-items caps lived only as an
 // English server error after the whole form (validateCheckoutSubmission).
 const maxPerItem=Number(co.maxQuantityPerItem)||99;
 const overPerItem=(items??[]).find(i=>i.quantity>maxPerItem);
 const totalQty=(items??[]).reduce((a,i)=>a+i.quantity,0);
 const maxItems=Number(co.maxItemsPerOrder)||0;
 const qtyBlocked=!!overPerItem||(maxItems>0&&totalQty>maxItems);
 if(items===null)return <div className="card" aria-busy="true">{t('loadingCart')}</div>;
 if(items.length===0)return <>{interrupted&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e',marginBottom:16}}>
   <b>Pichla order adhoora reh gaya tha — cart khaali hai, is ka matlab ye nahi ke order nahi hua.</b>
   <p style={{margin:'8px 0'}}>Dobara order ya dobara payment na karein. Pehle order number + mobile number / email se track karein; order mil jaye to wahi aapka order hai. Na mile aur paisay bhi na katay hon, tab hi naya order karein.</p>
   <Link className="btn small" style={{minHeight:52}} href={`/s/${slug}/track`}>Order track karein</Link></div>}
  <EmptyState kind="cart" title={t('cartEmpty')} action={{label:t('shopNow'),href:`/s/${slug}/shop`}}/></>;
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
  <form className="card" onSubmit={async e=>{e.preventDefault();if(busyRef.current)return;busyRef.current=true;
   const fresh=getCart(slug);
   if(!fresh.length){busyRef.current=false;setItems([]);return}
   if(JSON.stringify(fresh)!==JSON.stringify(items)){busyRef.current=false;setItems(fresh);setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);setPriceConsent('Cart badal gaya hai — nayi kul rakam check karke manzoori dein, phir order karein.');return}
   setBusy(true);setErr('');
   // Stale guard at submit (not just on entry): price/stock/availability may
   // have changed while this page sat open. Never place an order at a total
   // the shopper did not just see — refresh the cart and ask for review.
   try{const vr=await fetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:fresh.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})});
    const vd=await vr.json().catch(()=>null);
    if(vr.ok&&vd?.lines){const next:CartItem[]=[];let changed=false;
     vd.lines.forEach((l:any,idx:number)=>{if(!l.available){changed=true;return}
      if(l.price!==fresh[idx].price||l.quantity!==fresh[idx].quantity)changed=true;
      next.push({productId:l.productId,variantId:l.variantId||undefined,sellingPlanId:l.sellingPlanId||undefined,planLabel:l.planLabel||undefined,kind:l.kind,title:l.title,variant:l.variant,price:l.price,image:l.image,quantity:l.quantity,weightKg:l.weightKg||0,requiresShipping:l.requiresShipping!==false,maxQuantity:l.maxQuantity,poolUse:cleanPoolUse(l.poolUse),preorderBalance:l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:l.preorderReleaseAt||undefined})});
     if(changed){setItems(next);setCart(slug,next);setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);setBusy(false);
      busyRef.current=false;
      const oldSub=fresh.reduce((a,i)=>a+i.price*i.quantity,0),newSub=next.reduce((a,i)=>a+i.price*i.quantity,0);
      setPriceConsent(next.length?`Order karte waqt qeemat / stock badal gaya. Naya subtotal ${money(newSub)} hai (pehle ${money(oldSub)} tha) — kul rakam neeche dobara check karke manzoori dein, phir order karein.`:'Kuch items ab available nahi hain aur cart se hata diye gaye hain.');
      setErr('');return}}
   }catch{/* offline: server checkout still recomputes and rejects stale lines */}
   // Idempotency key: stable across retries of this exact payload, fresh
   // when cart/email/payment/extras change so a new order is never swallowed.
   // Sig covers every order-shaping field: changing address/note/gift
   // message/delivery option after a failed attempt is a NEW order, not
   // an idempotent replay of the old details.
   // Digest only: the raw signature embeds form (discount/gift codes,
   // phone, address) and must never be parked in localStorage.
   const sig=await sha256Hex(JSON.stringify([items.map(i=>[i.productId,i.variantId||'',i.sellingPlanId||'',i.quantity,i.price]),form,landmark,pay,market?.country||'',exactTotal,tipPercent,tipCustomMinor,giftWrap,giftMessage,shipOpt?.id||'',co.showCartNote?getCartNote(slug):'',appliedLoyalty?.points||0]));
   if(idemRef.current.sig!==sig)idemRef.current={key:(typeof globalThis.crypto?.randomUUID==='function'?crypto.randomUUID():`ck-${Date.now()}-${Math.random().toString(36).slice(2,12)}`),sig};
   try{localStorage.setItem(pendingKey,JSON.stringify({key:idemRef.current.key,sig,at:Date.now()}))}catch{}
   try{const r=await fetch(`/api/s/${slug}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,email:form.email.trim(),address:(form.address.trim()+(landmark.trim()?` — Landmark: ${landmark.trim()}`:'')).slice(0,500),cartNote:co.showCartNote?getCartNote(slug):'',idempotencyKey:idemRef.current.key,tipPercent:co.tipEnabled?tipPercent:0,tipCustomMinor:co.tipEnabled&&!tipPercent?tipCustomMinor:0,giftWrap:co.giftWrapEnabled&&giftWrap,giftMessage:co.giftMessageEnabled?giftMessage:'',discountCodes:form.discountCode.split(',').map((c:string)=>c.trim()).filter(Boolean),giftCardCodes:form.giftCardCode.split(',').map((c:string)=>c.trim()).filter(Boolean),loyaltyPoints:appliedLoyalty?.points||0,shippingOptionId:shipOpt?.id||'',locale,termsAccepted:terms,marketingOptIn:mkt,paymentMethod:pay,marketCountry:market?.country||'',country:market?countryName(market.country):'',items:items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.paymentForm){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[]);const f=document.createElement('form');f.method='POST';f.action=d.paymentForm.action;for(const [k,v] of Object.entries(d.paymentForm.fields||{})){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=String(v);f.appendChild(i)}document.body.appendChild(f);f.submit();return}
   if(r.ok&&d.redirectUrl){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[]);window.location.href=d.redirectUrl;return} if(r.ok){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[]);setCartNote(slug,'');router.push(`/s/${slug}/confirmation?order=${d.number}${d.proof?`&proof=${encodeURIComponent(d.proof)}`:''}`)}else{try{localStorage.removeItem(pendingKey)}catch{}setInterrupted(false);busyRef.current=false;setBusy(false);setErr(shopperError(d.error,'Order nahi ho saka — details check karke dobara try karein. Dobara payment na karein jab tak pehla clear na ho.'))}}
   catch{busyRef.current=false;setBusy(false);setInterrupted(true);setErr('Connection toot gaya — order ho bhi sakta hai aur nahi bhi. Dobara wahi button dabayein: wahi order check hoga, duplicate order nahi banega. Details badal kar naya order na karein jab tak ye clear na ho.')}}}>
   <button type="button" className="btn secondary sv-co-summary-jump" style={{width:'100%',justifyContent:'space-between',minHeight:52,margin:'0 0 14px'}}
    onClick={()=>document.getElementById('co-summary')?.scrollIntoView({behavior:'smooth',block:'start'})}>
    <span>Order dekhein · {items.reduce((a,i)=>a+i.quantity,0)} item</span><b>{money(exactTotal)}</b></button>
   <h2 style={{marginTop:0}}>{t('yourDetails')}</h2>
   <p className="muted" style={{marginTop:0}}>Account zaroori nahi — guest checkout hai. Details sirf delivery ke liye hain.</p>
   {draftNote&&<div className="success" role="status">{draftNote}{' '}
    <button type="button" onClick={clearDraft} style={{background:'none',border:0,color:'inherit',fontWeight:700,textDecoration:'underline',cursor:'pointer',minHeight:52,padding:'0 4px'}}>Clear kar dein</button></div>}{co.checkoutNotice&&<div className="success">{co.checkoutNotice}</div>}{err&&<div className="error" role="alert" aria-live="polite">{err}</div>}
   {interrupted&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>
     <b>Pichla order adhoora reh gaya tha.</b> Agar order ho chuka tha to dobara submit karne par wahi order milega — duplicate nahi banega. Pehle details waisi hi rakhein aur order button dabayein; order number mil jaye to track kar lein.
     <span className="row" style={{gap:8,flexWrap:'wrap',marginTop:8}}>
      <button type="button" className="btn small" style={{minHeight:52}}
       onClick={()=>document.getElementById('co-place-order')?.scrollIntoView({behavior:'smooth',block:'center'})}>Order button par jayein</button>
      <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/track`}>Pehle track karein</Link>
     </span></div>}
   {priceConsent&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>
     <b>Qeemat badal gayi hai — aapki manzoori chahiye.</b> {priceConsent}
     <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:6}}>
      <button type="button" className="btn small" style={{minHeight:52}} onClick={()=>setPriceConsent('')}>Nayi qeemat manzoor hai</button>
      <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/cart`}>Cart dekhein</Link>
     </div></div>}
   {!checkoutOpen&&<div className="error">{t('checkoutClosed')}</div>}
   <div className="form-grid">
    <div style={{minWidth:0}}><label htmlFor="co-phone">{t('phone')}{co.requirePhone||pay==='cod'?'':` (${t('optional')})`} <span className="muted" style={{fontWeight:400}}>(pehle mobile number — rider / store isi par call karega{pay==='cod'?', email na ho to yehi pehchan hai':''})</span></label><PhoneInput id="co-phone" strictMobile required={co.requirePhone||pay==='cod'} defaultCountry={market?.country||'PK'} value={form.phone} onChange={phone=>setForm({...form,phone})}/>
     {form.phone&&(()=>{const rb=phoneReadback(form.phone);return rb.warn
      ?<p role="alert" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{rb.warn}</p>
      :<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Number check kar lein: <b dir="ltr">{rb.display}</b></p>})()}</div>
    <div><label htmlFor="co-name">{t('name')}</label><input id="co-name" className="input" required autoComplete="name" placeholder="Apna pura naam" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
    <div><label htmlFor="co-email">{t('email')} <span className="muted" style={{fontWeight:400}}>{emailRequired?(pay==='cod'?'(is cart ke liye zaroori — download / membership / subscription email par milti hai)':'(order ki update ke liye zaroori)'):'(optional — email nahi hai to khaali chhor dein, tracking mobile number se hogi)'}</span></label><input id="co-email" className="input" type="email" required={emailRequired} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder={emailRequired?'name@gmail.com':'name@gmail.com (optional)'} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}
     onBlur={e=>{if(abandonedApp&&e.target.value.trim())captureAbandoned(slug,e.target.value.trim(),items)}}/>
     {pay==='cod'&&!emailRequired&&!form.email.trim()&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Email ke baghair order ho jayega — koi farzi email nahi banega. Order number note kar lein; tracking order number + mobile number se hogi, store call/WhatsApp par confirm karega.</p>}
     {emailRequired&&!form.email.trim()&&<p role="alert" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{pay==='cod'?`Is cart mein ${emailCartItems.map(i=>i.title).join(', ')} hai — is ke liye email lazmi hai, kyunke download / membership / subscription email par milti hai. Baaki cheezein COD par email ke baghair order ho sakti hain.`:`Is payment tareeqay ke liye email lazmi hai — receipt aur order ki update email par aayegi, farzi email nahi chalega.${codEnabled&&!emailCartItems.length?' Email nahi hai to neeche Cash on Delivery chunein, wahan sirf mobile number chalega.':''}`}</p>}
     {emailTypoFix(form.email)&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Kya aapka matlab{' '}
      <button type="button" style={{background:'none',border:0,padding:'10px 2px',minHeight:52,color:'#4d7c0f',fontWeight:800,cursor:'pointer',textDecoration:'underline'}}
       onClick={()=>setForm({...form,email:emailTypoFix(form.email)})}>{emailTypoFix(form.email)}</button> tha? Tap karke theek kar lein.</p>}</div>
    <div><label htmlFor="co-city">{t('city')}</label><input id="co-city" className="input" list="co-cities" required={shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'} autoComplete="address-level2" placeholder="Lahore, Karachi…" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/>
     <datalist id="co-cities">{PK_CITIES.map(c=><option key={c} value={c}/>)}</datalist></div>
   </div>
   {co.companyField!=='hidden'&&<><label htmlFor="co-company">{t('company')}{co.companyField==='optional'?` (${t('optional')})`:''}</label><input id="co-company" className="input" autoComplete="organization" required={co.companyField==='required'} value={form.company} onChange={e=>setForm({...form,company:e.target.value})}/></>}
   <label htmlFor="co-address">{t('address')}{shipOpt?.kind==='pickup'?` (${t('optional')})`:''}</label><textarea id="co-address" className="input" rows={2} required={shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'} autoComplete="street-address" placeholder="Ghar / flat no., gali, mohalla, area" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/>
   {form.address.trim()&&form.address.trim().length<10&&<p role="status" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>Address chhota lag raha hai — ghar/flat number, gali aur area bhi likh dein, warna rider ko dhoondna mushkil hoga.</p>}
   <label htmlFor="co-landmark">Qareebi mashhoor jagah / landmark ({t('optional')})</label>
   <input id="co-landmark" className="input" maxLength={120} placeholder="Masalan: masjid, school ya bazaar ke paas" value={landmark} onChange={e=>setLandmark(e.target.value)}/>
   <div className="form-grid">
    <div><label htmlFor="co-province">Sooba / Province (optional — zaroori nahi)</label><input id="co-province" className="input" autoComplete="address-level1" placeholder="Masalan: Punjab" value={form.province} onChange={e=>setForm({...form,province:e.target.value})}/></div>
    <div><label htmlFor="co-postal">Postal code (optional — zaroori nahi)</label><input id="co-postal" className="input" inputMode="numeric" autoComplete="postal-code" placeholder="Masalan: 54000" value={form.postalCode} onChange={e=>setForm({...form,postalCode:e.target.value})}/></div>
   </div>
   {whatsappNumber&&<p style={{margin:'8px 0 0',fontSize:14}}>Address samjhana mushkil hai?{' '}
    <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Assalamualaikum, main order kar raha/rahi hoon. Naam: ${form.name||'-'}, Phone: ${form.phone||'-'}, Address: ${form.address||'-'}${landmark?`, Landmark: ${landmark}`:''}, City: ${form.city||'-'}. Location pin bhi bhej raha/rahi hoon.`)}`}
     target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par address + location pin bhej dein</a>
    <span className="muted"> — phir yahan order bhi kar dein, dono mil jayenge.</span></p>}
   {co.showOrderNote&&<><label htmlFor="co-note">{co.orderNoteLabel}</label><textarea id="co-note" className="input" rows={2} maxLength={500} required={co.orderNoteRequired} value={form.note} onChange={e=>{setForm({...form,note:e.target.value});if(co.showCartNote)setCartNote(slug,e.target.value)}}/></>}
   {(co.allowDiscountCodes||co.allowGiftCards||loyaltyApp)?<details open={!!(form.discountCode||form.giftCardCode||appliedDisc||appliedGift)}
     style={{marginTop:18,border:'1px solid #e7e9df',borderRadius:14,padding:'4px 14px 10px',background:'rgba(255,255,255,.55)'}}>
    <summary style={{cursor:'pointer',fontWeight:700,minHeight:52,display:'flex',alignItems:'center'}}>
     Code hai? Discount / gift card yahan likhein <span className="muted" style={{fontWeight:400}}>&nbsp;(optional)</span></summary>
   <UnifiedCode slug={slug} currency={currency} country={market?.country}
    items={items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))}
    email={form.email} phone={form.phone} shippingFee={shipOpt?.kind==='pickup'?0:(shipOpt?.fee||0)}
    totalDue={beforeGift/(market?.exchangeRate||1)}
    allowDiscount={co.allowDiscountCodes} allowGift={co.allowGiftCards} probeEmail={prefill?.email||''}
    discountValue={form.discountCode} giftValue={form.giftCardCode}
    onDiscountCode={v=>setForm(f=>({...f,discountCode:v}))}
    onGiftCode={v=>setForm(f=>({...f,giftCardCode:v}))}
    onDiscount={setAppliedDisc} onGift={setAppliedGift}/>
   {loyaltyApp&&<LoyaltyApply slug={slug} currency={currency} email={form.email} subtotal={Math.max(0,baseTotal-(appliedDisc?.discount||0))} onApplied={setAppliedLoyalty}/>}
   </details>
   :<UnifiedCode slug={slug} currency={currency} country={market?.country}
    items={items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))}
    email={form.email} phone={form.phone} shippingFee={shipOpt?.kind==='pickup'?0:(shipOpt?.fee||0)}
    totalDue={beforeGift/(market?.exchangeRate||1)} probeEmail={prefill?.email||''}
    allowDiscount={false} allowGift={false}
    discountValue={form.discountCode} giftValue={form.giftCardCode}
    onDiscountCode={v=>setForm(f=>({...f,discountCode:v}))}
    onGiftCode={v=>setForm(f=>({...f,giftCardCode:v}))}
    onDiscount={setAppliedDisc} onGift={setAppliedGift}/>}
   {markets&&markets.markets.filter((m:any)=>m.active!==false).length>1&&<div style={{marginTop:18}}>
     <label htmlFor="co-country">{t('country')}</label>
     <CustomSelect id="co-country" className="input" style={{minHeight:52}} value={marketCountry} aria-label={t('country')}
       onChange={(e:any)=>{setMarketCountry(e.target.value);try{localStorage.setItem(`storvia-market-${slug}`,e.target.value)}catch{}window.dispatchEvent(new Event('storvia-market'))}}>
       {markets.markets.filter((m:any)=>m.active!==false).map((m:any)=>
         <option key={m.country} value={m.country} data-flag={m.country}>{countryName(m.country)} · {m.currency}</option>)}
     </CustomSelect></div>}
   {shipOptions.length>0&&shipOpt?.source!=='none'&&<div style={{marginTop:18}} role="radiogroup" aria-label="Delivery ka tareeqa">
     <span style={{display:'block',fontWeight:600,marginBottom:6}}>Delivery ka tareeqa</span>
     {shipOptions.map(o=>{const fee=market?minorToMajor(optionFeeMinor(o,market),market.currency):o.fee;
      // Chosen option shows the price after the delivery code, matching
      // the summary — gross here vs Free there read as two prices.
      const netFee=shipOpt?.id===o.id?Math.max(0,fee-shipDiscNow):fee;return (
      <label key={o.id} className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
       <input type="radio" name="ship" checked={shipOpt?.id===o.id} onChange={()=>setShipOptionId(o.id)}/>
       <span><b>{o.kind==='pickup'?`Pickup — ${o.rateName}`:o.kind==='local'?`Local delivery${o.rateName?` — ${o.rateName}`:''}`:(o.rateName||t('shipping'))}</b>
       {' · '}{o.free||netFee===0?t('free'):money(netFee)}{shipOpt?.id===o.id&&shipDiscNow>0&&fee>0?<span className="muted"> (code ke baad, pehle {money(fee)})</span>:null}
       {o.estimate?<span className="muted"> · {o.estimate}</span>:null}
       {o.info?<span className="muted" style={{display:'block',fontSize:13}}>{o.info}</span>:null}</span>
      </label>)})}
    </div>}
   {noDelivery&&<div className="error" role="alert" style={{marginTop:18}}>Abhi {form.city||'is address'} par delivery nahi hoti — city ki spelling check karke dobara dekhein.{whatsappNumber&&<> Phir bhi na ho to <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Assalamualaikum, checkout par mere city (${form.city||'-'}) par delivery nahi dikh rahi. Mera order: ${items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join(', ')} — kul ${money(exactTotal)}. Kya delivery ho sakti hai?`)}`} target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par store se pooch lein</a> — order ki tafseel khud likhi jayegi.</>}</div>}
   {co.tipEnabled&&<div style={{marginTop:18}} role="radiogroup" aria-label={co.tipLabel}>
     <span style={{display:'block',fontWeight:600,marginBottom:6}}>{co.tipLabel}</span>
     <div className="row" style={{flexWrap:'wrap',gap:8}}>
      <button type="button" style={{minHeight:52}} className={!tipPercent&&!tipCustom?'btn small':'btn secondary small'} aria-pressed={!tipPercent&&!tipCustom} onClick={()=>{setTipPercent(0);setTipCustom('')}}>Tip nahi</button>
      {(co.tipPresets||[]).map((pct:number)=><button key={pct} type="button" style={{minHeight:52}} className={tipPercent===pct?'btn small':'btn secondary small'} aria-pressed={tipPercent===pct} onClick={()=>{setTipPercent(pct);setTipCustom('')}}>{pct}%</button>)}
      {co.allowCustomTip&&<input aria-label="Apni marzi ki tip rakam" className="input" type="number" min={0} inputMode="decimal" placeholder={`Apni rakam (${displayCurrency})`} value={tipCustom} style={{width:150,minHeight:52,maxWidth:'100%',minWidth:0}} onChange={e=>{setTipCustom(e.target.value);setTipPercent(0)}}/>}
     </div>{tipNow>0&&<p className="muted" style={{marginTop:6}}>Tip: {money(tipNow)}</p>}</div>}
   {(co.giftWrapEnabled||co.giftMessageEnabled)&&<div style={{marginTop:18,border:'1px solid #e7e9df',borderRadius:14,padding:'12px 14px',background:'rgba(255,255,255,.55)'}}>
     <b>Gift hai kisi ke liye? <span className="muted" style={{fontWeight:400}}>(optional)</span></b>
     {co.giftWrapEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52,flexWrap:'nowrap'}}><input type="checkbox" style={{flex:'none',width:20,height:20}} checked={giftWrap} onChange={e=>setGiftWrap(e.target.checked)}/> Gift wrap (tohfa bandh kar){co.giftWrapFee>0?` — ${money(conv(co.giftWrapFee))} kul rakam mein add hoga`:' — free hai'}</label>}
     {co.giftMessageEnabled&&<><label htmlFor="co-gift-message">Card par kya likhna hai? (optional)</label>
     <textarea id="co-gift-message" className="input" rows={2} maxLength={300} placeholder="Masalan: Janam din mubarak! — Aapki dost" value={giftMessage} onChange={e=>setGiftMessage(e.target.value)}/>
     <p className="muted" style={{margin:'6px 0 0',fontSize:13}}>{giftMessage.length}/300 · Yehi alfaaz card par likhe jayenge, apna naam likhna na bhoolein.</p></>}
   </div>}
   <div style={{marginTop:18}} role="radiogroup" aria-labelledby="co-pay-label"><span id="co-pay-label" style={{display:'block',fontWeight:600,marginBottom:6}}>{t('paymentMethod')}</span>
    {/* Shoppers see only methods they can actually pay with — never the
        full 74-method catalog greyed out with seller-side reasons. */}
    {availability?availability.filter(a=>a.available).map(a=>
      <label key={a.provider} className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
        <input type="radio" name="pay" checked={pay===a.provider}
          onChange={()=>setPay(a.provider)}/>
        <span>{a.label}{a.provider==='cod'&&codFee>0?` (COD fee ${money(conv(codFee))})`:''}
        <span className="muted" style={{display:'block',fontSize:13}}>{a.provider==='cod'?'Paisay parcel milne par rider ko dein — pehle kuch nahi dena.'
         :a.provider==='bank_transfer'?'Apne bank app se transfer karein; store milne par confirm karega.'
         :'Agli screen par card / wallet se pay hoga. Payment pending rahe to dobara pay na karein.'}</span></span></label>)
    :<>{codEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52}}><input type="radio" name="pay" checked={pay==='cod'} onChange={()=>setPay('cod')}/> {t('cashOnDelivery')}{codFee>0?` (COD fee ${money(codFee)})`:''}</label>}
    {bankTransferEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52}}><input type="radio" name="pay" checked={pay==='bank_transfer'} onChange={()=>setPay('bank_transfer')}/> {t('bankTransfer')}</label>}</>}
    {pay==='cod'&&!codBlocked&&<div className="success">COD: <b>{money(exactTotal)}</b> cash ready rakhein — rider ko parcel milne par dein. Khulay paisay hon to asani hogi.{preorderBalanceTotal>0&&<> Pre-order ke baaki <b>{money(conv(preorderBalanceTotal))}</b> release par alag dene honge, wo is rakam mein shamil nahi hain.</>}</div>}
    {pay==='cod'&&codInstructions&&<div className="success" style={{whiteSpace:'pre-line'}}>{codInstructions}</div>}
    {minOrderBlocked&&<div className="error" role="alert">Is store par kam se kam {money(conv(minOrderAmount))} ka order hota hai — abhi cheezon ki kul {money(conv(baseTotal))} hai, {money(conv(minOrderAmount-baseTotal))} ki aur cheezein add karein. <Link href={`/s/${slug}/shop`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52}}>Shop par wapas jayein</Link></div>}
    {qtyBlocked&&<div className="error" role="alert">{overPerItem?`Is store par ek cheez zyada se zyada ${maxPerItem} ho sakti hai — "${overPerItem.title}" ${overPerItem.quantity} hai, quantity kam karein.`:`Is store par ek order mein zyada se zyada ${maxItems} cheezein ho sakti hain — abhi ${totalQty} hain, kuch kam karein.`} <Link href={`/s/${slug}/cart`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52}}>Cart mein quantity theek karein</Link></div>}
   {codBlocked&&<div className="error">Is order par Cash on Delivery nahi milegi — COD sirf{codMinOrder>0?` ${money(conv(codMinOrder))} ya us se baray order par hai`:''}{codMaxOrder>0?` ${money(conv(codMaxOrder))} tak ke order par hai`:''}. Doosra payment tareeqa chunein.</div>}
    {pay==='bank_transfer'&&bankDetails&&<div className="success" style={{whiteSpace:'pre-line'}}>{bankDetails}</div>}
   </div>
   {co.marketingOptInEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:14,minHeight:52,flexWrap:'nowrap'}}><input type="checkbox" style={{flex:'none',width:20,height:20}} checked={mkt} onChange={e=>setMkt(e.target.checked)}/> {co.marketingOptInLabel}</label>}
   {co.termsRequired&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:10,minHeight:52,flexWrap:'nowrap'}}><input type="checkbox" style={{flex:'none',width:20,height:20}} required checked={terms} onChange={e=>setTerms(e.target.checked)}/> {co.termsText}</label>}
   {(form.name||form.phone||form.address)&&<div style={{marginTop:18,border:'1px dashed #cbd5b5',borderRadius:14,padding:'12px 14px',background:'rgba(247,254,231,.6)'}}>
     <b>Order se pehle check kar lein</b>
     <p style={{margin:'8px 0 0',overflowWrap:'anywhere'}}>{form.name}{form.phone&&<> · <b dir="ltr">{phoneReadback(form.phone).display}</b></>}</p>
     <p className="muted" style={{margin:'4px 0 0',overflowWrap:'anywhere'}}>{[form.address,landmark&&`Landmark: ${landmark}`,form.city].filter(Boolean).join(', ')}</p>
     <p className="muted" style={{margin:'4px 0 0',overflowWrap:'anywhere'}}>{form.email.trim()?`Email: ${form.email.trim()}`:!emailRequired?'Email nahi diya — tracking mobile number se hogi.':'Email abhi nahi diya — is order ke liye email lazmi hai, upar likh dein.'}</p>
     <p style={{margin:'4px 0 0'}}>{pay==='cod'?<>Rider ko dene hain: <b>{money(exactTotal)}</b></>:<>Kul rakam (total): <b>{money(exactTotal)}</b></>}</p>
     <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:6}}>
      {[['co-name','Naam badlein'],['co-phone','Number badlein'],['co-email','Email badlein'],['co-address','Address badlein'],['co-city','City badlein']].map(([id,label])=>
       <button key={id} type="button" className="btn secondary small" style={{minHeight:52}}
        onClick={()=>{const el=document.getElementById(id);el?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>el?.focus(),350)}}>{label}</button>)}
     </div></div>}
   <p className="muted" style={{fontSize:13}}>Order karne par store aapko call / WhatsApp par confirm kar sakta hai. Marketing messages sirf tab, jab aap upar wala box khud tick karein.</p>
   <button id="co-place-order" className="btn sv-place-order" style={{width:'100%',justifyContent:'center',minHeight:58,fontSize:16}} disabled={busy||!!priceConsent||!checkoutOpen||codBlocked||minOrderBlocked||qtyBlocked||noDelivery||(co.termsRequired&&!terms)}>{busy?t('placingOrder'):minOrderBlocked?`Kam se kam ${money(conv(minOrderAmount))} ka order chahiye`:qtyBlocked?'Pehle quantity kam karein (upar wajah likhi hai)':priceConsent?'Pehle nayi qeemat ki manzoori dein':pay==='cod'?t('placeOrderPayOnDelivery',{amount:money(exactTotal)}):t('placeOrderAmount',{amount:money(exactTotal)})}</button>
  </form>
  <div className="card" id="co-summary"><h3 style={{marginTop:0}}>{t('yourOrder')}</h3>
   {freeOver!==undefined&&barOver!==undefined&&<FreeShippingBar total={discounted} over={conv(barOver)} currency={displayCurrency} accent={accent}/>}
   {items.map((i,idx)=><p key={idx} className="row between" style={{gap:12,flexWrap:'wrap'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''}{i.planLabel?` — ${i.planLabel}`:''} × {i.quantity}{i.preorderBalance?<span style={{display:'block',fontSize:13,color:'#b45309',fontWeight:600}}>{i.sellingPlanId?'Aaj subscription wali qeemat hai — pre-order ke baaki':i.price>0?'Pre-order advance — baaki':'Abhi advance nahi hai — kul'} {money(conv(i.preorderBalance*i.quantity))} release par dene honge</span>:null}</span><b>{money(conv(i.price)*i.quantity)}</b></p>)}
   <hr style={{borderColor:'#f0eef7'}}/><p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('subtotal')}</span><b><bdi>{money(total)}</bdi></b></p>
   {appliedDisc&&(appliedDisc.applied?.length?appliedDisc.applied.filter(a=>a.amount>0).map((a,i)=><p key={i} className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{t('discount')} ({a.code||a.title})</span><b>− {money(conv(a.amount))}</b></p>):appliedDisc.discount>0?<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{t('discount')} ({appliedDisc.code||appliedDisc.title||'automatic'})</span><b>− {money(conv(appliedDisc.discount))}</b></p>:null)}
   {appliedLoyalty&&<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>Loyalty points ({appliedLoyalty.points})</span><b>− {money(loyaltyNow)}</b></p>}
   {appliedGift&&<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{t('giftCard')} (••{appliedGift.code.slice(-4)})</span><b>− {money(giftNow)}</b></p>}
   {pay==='cod'&&codFee>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('codFee')}</span><b>{money(conv(codFee))}</b></p>}
   {tipNow>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{co.tipLabel||'Tip'}{tipPercent?` (${tipPercent}%)`:''}</span><b>{money(tipNow)}</b></p>}
   {wrapNow>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>Gift wrap (tohfa bandhna){' '}
     <button type="button" aria-label="Gift wrap hata dein" onClick={()=>setGiftWrap(false)}
      style={{background:'none',border:0,color:'#b91c1c',fontWeight:700,cursor:'pointer',minHeight:52,padding:'0 6px',textDecoration:'underline'}}>hata dein</button></span><b>{money(wrapNow)}</b></p>}
   {co.giftWrapEnabled&&giftWrap&&wrapNow===0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>Gift wrap (tohfa bandhna)</span><b>{t('free')}</b></p>}
   {shipQuote
    ?<><p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{shipQuote.kind==='pickup'?'Pickup':shipQuote.kind==='local'?'Local delivery':t('shipping')}{shipQuote.rateName?` (${shipQuote.rateName})`:''}{shipDiscNow>0&&<span style={{display:'block',fontSize:13,color:'#65a30d',fontWeight:600}}>{shipDiscLabel?`${shipDiscLabel} code se `:''}delivery ke {money(shipDiscNow)} kam ho gaye hain</span>}</span><b>{shipQuote.free||shipNet===0?t('free'):<bdi>{money(shipNet)}</bdi>}</b></p>
      {shipQuote.estimate&&<p className="muted" style={{marginTop:-6}}>{shipQuote.kind==='pickup'?'Pickup ke liye tayyar':t('delivery')}: {shipQuote.estimate}</p>}
      {shipQuote.info&&<p className="muted" style={{marginTop:-6}}>{shipQuote.info}</p>}
      {taxQuote&&taxQuote.tax>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{taxQuote.label} ({taxQuote.rate}%){taxQuote.inclusive?' qeemat mein shamil':''}</span><b>{money(taxQuote.tax)}</b></p>}
      <hr style={{borderColor:'#f0eef7'}}/>
      <p className="row between" style={{gap:12,flexWrap:'wrap',fontSize:17}} aria-live="polite"><span><b>{pay==='cod'?t('totalPayOnDelivery'):t('total')}</b> <span className="muted">(kul rakam)</span></span><b><bdi>{money(exactTotal)}</bdi></b></p>
      {pay==='cod'&&<p className="muted" style={{marginTop:0}}>Yehi rakam rider ko cash deni hai{preorderBalanceTotal>0?<> — pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge</>:' — is se zyada nahi'}.</p>}
      {pay!=='cod'&&preorderBalanceTotal>0&&<p className="muted" style={{marginTop:0}}>Pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge.</p>}
      {!form.city.trim()&&<p className="muted">{t('enterCityForShipping')}</p>}</>
    :<><CheckoutEstimatedTotal payCod={pay==='cod'} currency={displayCurrency} subtotal={total} discount={conv(appliedDisc?.discount||0)} codFee={feeNow} giftApplied={giftNow} loyalty={loyaltyNow} tip={tipNow} giftWrap={wrapNow} taxAdded={taxQuote?.addedToTotal||0}/>{preorderBalanceTotal>0&&<p className="muted">Pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge.</p>}</>}
  </div>
 </div>
}
