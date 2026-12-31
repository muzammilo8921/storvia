'use client';
import '@/app/next130-shopper.css'; // dec31-next130 quantity clamp naam se
import '@/app/next132-shopper.css'; // dec31-next132 tip paste/minus naam se
import '@/app/next133-shopper.css'; // dec31-next133 lamba address+landmark katna naam se
import '@/app/next134-shopper.css'; // dec31-next134 lamba naam/city khana generic error mein phansa tha
import '@/app/next135-shopper.css'; // dec31-next135 maxLength paste ka aakhir khamoshi se kaat deta tha
import '@/app/next136-shopper.css'; // dec31-next136 cart note paste khamoshi se kat jata tha
import '@/app/next138-shopper.css'; // dec31-next138 lamba review generic error mein phansa tha
import CustomSelect from './custom-select';
import {shopperFetch,CHECKOUT_TIMEOUT_MS,REVALIDATE_TIMEOUT_MS} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy/skeleton
import {PhoneInput} from './country-select';
import {currencySymbol} from '@/lib/countries';
import {useEffect,useRef,useState} from 'react';
import {EmptyState} from './empty-state';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {FreeShippingBar,captureAbandoned} from './storefront-apps';
import {trackAddToCart} from './pixels';
import {toast} from './toast';
import {SafeImage} from './safe-image'; // dec30-next106 cart/swatch tooti photo broken icon thi
import {isOffValue} from '@/lib/validation'; // dec29-next72: active:'false' variant buy box mein zinda tha
import {type AppliedDiscount} from './discount-apply';
import {UnifiedCode} from './unified-code';
import {BankCopy} from './bank-copy'; // dec30-next108 IBAN haath se type karna padta tha
import {CheckoutEstimatedTotal,isCodBlocked} from './checkout-estimated-total';
import {type AppliedGiftCard} from './gift-card-apply';
import {LoyaltyApply,type AppliedLoyalty} from './loyalty-apply';
import {pickOption} from '@/lib/shipping-zones';
import {shippingOptionsFor,optionFeeMinor} from '@/lib/checkout-shipping';
import {computeTax,taxSettingsForMarket} from '@/lib/tax-settings';
import {marketForCountry,methodAvailability,toMarketMinor,minorToMajor,countryName,currencyExponent} from '@/lib/markets';
import {useLocale} from './language-toggle';
import {shopperError} from '@/lib/shopper-error';
import {latinDigits} from '@/lib/shopper-digits'; // dec30-next87 Urdu digits
import {blockEnterSubmit} from '@/lib/shopper-enter';
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99 internet band par 'ho bhi sakta hai' jhoot tha
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98 back par busy/stale cart atka tha // dec30-next88 Enter par ghalti se order
import {isBlankText,cleanText,joinAddressLandmark,ADDRESS_MAX,overLongCheckoutField,overLongCheckoutText,overLongCartNote,CART_NOTE_MAX,overLongReviewText} from '@/lib/shopper-blank'; // dec31-next138 // dec30-next89 spaces-only required pass tha
import {revealShopperResult} from '@/lib/shopper-result';
import {hapticDetent,RollingText,reducedMotion} from './shopper-micro'; // dec31-next142 micro-interactions
import {shopperEmailOk,shopperPhoneOk,focusShopperField} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import {cleanEmailPaste,cleanCodePaste,parseTipPaste,overLongEmail,overLongEmailMsg} from '@/lib/shopper-paste'; // dec31-next147
import {loadShopperDraft,saveShopperDraft,clearShopperDraft,draftText} from '@/lib/shopper-draft'; // dec30-next93 likha review reload par gum tha // dec30-next92 WhatsApp copy ke nishan // dec30-next91 natija upar, button neeche — mobile par dikhta nahi tha
import {onProductPage,variantFromUrl,syncVariantUrl} from '@/lib/shopper-variant-url'; // dec30-next96 chuna size share/reload par gum tha
import {optionsForProduct,optionValuesFor,valueState,findVariant,isPurchasable,purchasableCap,defaultVariant,featuredImage} from '@/lib/product-options';
import {bundleCap} from '@/lib/catalog';
import {romanIntervalLabel} from '@/lib/product-types';
import {poolEffMax,poolCapFor,poolShared,cleanPoolUse,addLimitFor,type PoolUse} from '@/lib/cart-pool';
export type CartItem={productId:string;variantId?:string;sellingPlanId?:string;planLabel?:string;kind?:string;memberOnly?:boolean;title:string;variant:string;price:number;image:string;quantity:number;weightKg?:number;requiresShipping?:boolean;maxQuantity?:number;poolUse?:PoolUse[];preorderBalance?:number;preorderReleaseAt?:string};
export const cartKey=(slug:string)=>`storvia-cart-${slug}`;
export function getCart(slug:string):CartItem[]{try{const a=JSON.parse(localStorage.getItem(cartKey(slug))||'[]');if(!Array.isArray(a))return[];return a.filter(i=>i&&typeof i.productId==='string'&&i.productId&&typeof i.price==='number'&&Number.isFinite(i.price)&&i.price>=0).map(i=>({productId:i.productId,variantId:typeof i.variantId==='string'&&i.variantId?i.variantId:undefined,sellingPlanId:typeof i.sellingPlanId==='string'&&i.sellingPlanId?i.sellingPlanId:undefined,planLabel:typeof i.planLabel==='string'&&i.planLabel?i.planLabel:undefined,kind:typeof i.kind==='string'&&i.kind?i.kind:undefined,memberOnly:i.memberOnly===true,title:typeof i.title==='string'&&i.title?i.title:'Save ki hui cheez',variant:typeof i.variant==='string'?i.variant:'',price:i.price,image:typeof i.image==='string'?i.image:'',quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1))),weightKg:typeof i.weightKg==='number'&&Number.isFinite(i.weightKg)&&i.weightKg>0?i.weightKg:0,requiresShipping:!['digital','membership'].includes(i.kind)&&!isOffValue(i.requiresShipping),maxQuantity:Number.isFinite(i.maxQuantity)&&i.maxQuantity>=1?Math.min(99,Math.floor(i.maxQuantity)):undefined,poolUse:cleanPoolUse(i.poolUse),preorderBalance:Number.isFinite(i.preorderBalance)&&i.preorderBalance>0?i.preorderBalance:undefined,preorderReleaseAt:typeof i.preorderReleaseAt==='string'?i.preorderReleaseAt:undefined})) /* dec29-next76: negative qeemat/object title-planLabel cart page gira deta aur kul negative dikhata tha; digital requiresShipping:'false' delivery wali ban jati thi */}catch{return[]}}
export function setCart(slug:string,items:CartItem[],quiet=false):boolean{try{localStorage.setItem(cartKey(slug),JSON.stringify(items))}catch{if(!quiet)toast.error('Cart is browser mein save nahi ho rahi — private/incognito setting band karke dobara try karein. Paisay nahi katay.');return false}window.dispatchEvent(new Event('storvia-cart'));return true} // dec29-next65: storage band par click murda/jhooti kamyabi tha
export const cartNoteKey=(slug:string)=>`storvia-cart-note-${slug}`;
export function getCartNote(slug:string){try{return (localStorage.getItem(cartNoteKey(slug))||'').slice(0,10000)}catch{return ''}} // dec31-next136 500 par katna band — lamba note pura rakho, had naam se ruke
export function setCartNote(slug:string,note:string):boolean{try{const v=note.slice(0,10000);if(v)localStorage.setItem(cartNoteKey(slug),v);else localStorage.removeItem(cartNoteKey(slug));return getCartNote(slug)===v}catch{return false}} // dec29-next66: note khamoshi se gum ho jata tha
// Shopper readback helpers (Sebastian47 human-POV): show the phone the way
// a Pakistani shopper reads it (0300 1234567) so a wrong digit is spotted
// before the rider calls a stranger. Display only — stored value unchanged.
export function phoneReadback(raw:string):{display:string;warn:string}{
 const d=latinDigits(raw).replace(/[^0-9]/g,''); // dec30-next87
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
 const variants=(product.variants||[]).filter((v:any)=>!isOffValue(v.active))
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
  shopperFetch(`/api/s/${slug}/product-types?productId=${product.id}`,{},REVALIDATE_TIMEOUT_MS).then(r=>r.ok?r.json():null)
   .then(d=>{if(live&&d)setTypeInfo(d)}).catch(()=>{});
  return()=>{live=false}},[slug,product.id]);
 const sanePlan=(pl:any)=>pl&&typeof pl==='object'&&typeof pl.id==='string'&&pl.id?{...pl,
   interval:typeof pl.interval==='string'?pl.interval:'month',
   intervalCount:Number.isInteger(pl.intervalCount)&&pl.intervalCount>=1?Math.min(36,pl.intervalCount):1,
   discountPercent:Number.isFinite(pl.discountPercent)?Math.min(90,Math.max(0,pl.discountPercent)):0,
   trialDays:Number.isInteger(pl.trialDays)&&pl.trialDays>0?Math.min(365,pl.trialDays):0,
   minCycles:Number.isInteger(pl.minCycles)&&pl.minCycles>1?Math.min(60,pl.minCycles):1}:null;
 const plans=(Array.isArray(typeInfo?.plans)?typeInfo.plans:[]).map(sanePlan).filter(Boolean)
   .filter((pl:any)=>!pl.variantId||pl.variantId===variantId); // dec29-next77: plans:'nope' buy box gira deta tha
 // dec28-next25: sticky bar mirrors plan choice too (else it silently
 // adds one-time after shopper picked subscription above).
 useEffect(()=>{window.dispatchEvent(new CustomEvent('storvia-plan-select',
  {detail:{productId:product.id,planId}}))},[planId,product.id]);
 const plan=plans.find((pl:any)=>pl.id===planId)||null;
 useEffect(()=>{if(planId&&typeInfo&&!plans.some((pl:any)=>pl.id===planId)){setPlanId('');
   setVariantMsg('Subscription is option par nahi hai — ye option ek baar khareed wala hai. Subscription wala option chunein to subscription wapas aa jayegi.')}},
  [planId,variantId,typeInfo]); // dec29-next77: variant badalne par subscription khamoshi se gayab, koi radio check nahi
 const kind=['digital','membership','bundle','physical'].includes(typeInfo?.kind)?typeInfo.kind:(typeof product.kind==='string'&&product.kind?product.kind:'physical');
 const preorderAt=typeInfo?.preorderReleaseAt||product.preorderReleaseAt;
 const isPreorder=preorderAt&&new Date(preorderAt)>new Date();
 const variant=variants.find((v:any)=>v.id===variantId)||initial;
 const basePrice=variant?variant.price:product.price;
 // dec28-next33: deposit % from the server prop first paint; the
 // product-types fetch only refreshes it. Fetch-only meant full price
 // + invented compare-at sale until it landed, forever if it failed.
 const depositPctRaw=typeInfo?.preorderDepositPercent??product.preorderDepositPercent??null;
 const depositPct=depositPctRaw==null?null:(!Number.isFinite(Number(depositPctRaw))||Number(depositPctRaw)<0?100:Math.min(100,Number(depositPctRaw))); // dec29-next59: server clamp 0-100 — advance kul se zyada/negative jhoot tha
 const price=plan?(plan.trialDays>0?0:Math.round(basePrice*(1-Math.min(90,Math.max(0,plan.discountPercent||0))/100)*100)/100)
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
 // dec29-next48: (a) variants hain lekin sab inactive — active-filter ke
 // baad variant undefined ho kar base price/stock par buyable ban jata tha,
 // checkout variants[0] (inactive) reject karta hai. (b) no-variant
 // backorder/untracked: card/catalog buyable kehte hain, buy box sold out.
 const deadVariants=(product.variants||[]).length>0&&variants.length===0;
 const cap=deadVariants?0:virtual?99:bc!==undefined?bc:(variant?purchasableCap(variant):purchasableCap({stock,trackStock:product.trackStock,backorder:product.backorder} as any));
 const priceSane=Number.isFinite(basePrice)&&basePrice>=0;
 const buyable=priceSane&&!deadVariants&&(virtual?true:bc!==undefined?bc>0:(variant?isPurchasable(variant):isPurchasable({stock,trackStock:product.trackStock,backorder:product.backorder} as any))); // dec29-next77
 const compareAtRaw=variant?(variant.compareAt??(variants.length>1?null:product.compareAt)):product.compareAt;
 // Sold out = no sale to promise (strike + "% kam" on a dead bundle).
 const compareAt=preorderBalance>0||!buyable||plan?null:compareAtRaw; // dec29-next47: plan/trial price beside compare-at invents a bigger sale
 const backorder=!virtual&&bc===undefined&&buyable&&(variant?variant.trackStock!==false:product.trackStock!==false)&&stock<=0; // dec29-next48: no-variant backorder bhi naam se
 const variantSellable=(v:any)=>virtual||(bc!==undefined?bc>0:isPurchasable(v));
 const fmt=(n:number)=>!(Number.isFinite(n)&&n>=0)?'qeemat tay nahi':/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec29-next77 negative qeemat buy box mein Rs -500 thi // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
 function choose(v:any,announce=true){
  if(!v)return;
  if(announce)hapticDetent(); // dec31-next142 size snap detent (supported ho to)
  setVariantId(v.id);setQty(1);setQtyDraft(null);setMsg('');
  if(options.length)setSelection(optionValuesFor(v,options));
  window.dispatchEvent(new CustomEvent('storvia-variant-image',
    {detail:{image:v.image||'',variantTitle:v.title}}));
  // Sticky buy bar mirrors this selection (and vice versa) — one product,
  // one selected variant, wherever the shopper taps.
  if(announce)window.dispatchEvent(new CustomEvent('storvia-variant-select',
    {detail:{productId:product.id,variantId:v.id}}));
  // dec30-next96: product page par chuna variant URL mein bhi — share/
  // reload par wahi size/rang khule, default par param saaf. Quick-view
  // mein guard rok deta hai (shop ka URL nahi badalta).
  syncVariantUrl(slug,product,v.id,initial?.id||'');
 }
 // dec30-next96: share/reload wala link ?variant= laaye to wahi option
 // chuna khule (sold-out ho to wahi sold-out dikhe, chupke se default
 // na bane); bogus/band variant ka param saaf + Roman wajah.
 const urlVariantDone=useRef(false);
 useEffect(()=>{
  if(urlVariantDone.current)return;urlVariantDone.current=true;
  if(!realVariants||!onProductPage(slug,product))return;
  const wanted=variantFromUrl();if(!wanted)return;
  const v=variants.find((x:any)=>x.id===wanted);
  if(!v){syncVariantUrl(slug,product,initial?.id||'',initial?.id||'');
   setVariantMsg(`Link wala option ab available nahi hai — "${initial?.title||'pehla option'}" select kar diya hai. Order se pehle check kar lein, paisay nahi katay.`);return;}
  if(v.id!==variantId)choose(v);
  else syncVariantUrl(slug,product,v.id,initial?.id||'');
  if(!variantSellable(v))
   setVariantMsg(`Link wala option "${v.title}" ab sold out hai — doosra option chunein. Paisay nahi katay.`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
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
  // dec31-next120: sold-out/qeemat-tay-nahi par dono button khamosh
  // disabled thay (Buy Now par label bhi "Buy now" hi tha) — tap par
  // wajah hi nahi milti thi. Ab tappable hain, wajah item ke naam se.
  if(!buyable){setVariantMsg(!priceSane
    ?`"${product.title}" ki qeemat tay nahi hai — ${goCheckout?'Buy Now nahi hoga':'cart mein nahi dala gaya'}, store se qeemat pooch lein. Paisay nahi katay.`
    :`"${product.title}" sold out hai (stock khatam) — ${goCheckout?'Buy Now nahi hoga':'cart mein nahi dala gaya'}, doosra option ya doosri cheez chunein. Paisay nahi katay.`);return;}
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
  if(!setCart(slug,items)){setMsg(`"${product.title}" cart mein save nahi ho saka — is browser mein cart save nahi ho rahi, private/incognito setting band karke dobara try karein. Paisay nahi katay.`);return} // dec29-next65
  const inCart=(items.find(i=>i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(planId||''))||{}).quantity||qty;
  setMsg(limit<=0?`Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai, aur nahi daali gayi.`
    :before>=limit?(limit<cap?`Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai, aur nahi daali gayi.`:`Cart mein pehle se hi zyada se zyada ${limit} hain — aur nahi daale gaye. Stock itna hi hai.`)
    :before+qty>limit?`Sirf ${inCart-before} aur daale gaye — kul ${inCart}. Stock itna hi hai, is se zyada available nahi.`
    :t('addedToCart'));trackAddToCart({id:product.id,title:product.title,price,quantity:qty,currency});
  if(goCheckout&&limit>0){const others=items.some(i=>!(i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(planId||'')));
   // dec29-next67: session save fail par cart baghair wajah khulta tha —
   // shopper purani cheezon samait kul rakam order kar sakta tha.
   let noteSaved=!others;
   if(others){try{sessionStorage.setItem(`storvia-buynow-note-${slug}`,String(Date.now()));
     noteSaved=!!sessionStorage.getItem(`storvia-buynow-note-${slug}`)}catch{}}
   router.push(`/s/${slug}/${others?'cart':'checkout'}${others&&!noteSaved?'?buynow=others':''}`)}
 }
 const qtyMax=Math.max(1,cap||1);
 return <div translate="no" className="notranslate">
  {grouped?options.map(axis=><div key={axis.name} style={{marginBottom:12}}>
    <label>{axis.name==='Variant'?'Option chunein':axis.name}{selection[axis.name]?`: ${selection[axis.name]}`:''}</label>
    <div className="row" style={{flexWrap:'wrap',gap:8}}>{axis.values.map(ov=>{
     const state=virtual||bc!==undefined?(buyable?'available':'soldout'):valueState(variants,options,selection,axis.name,ov.value);
     const selected=selection[axis.name]===ov.value;
     const swatch=ov.color||ov.image;
     return <button key={ov.value} type="button" aria-disabled={state==='unavailable'}
      aria-pressed={selected} aria-label={`${axis.name}: ${ov.value}${state!=='available'?` (${state==='soldout'?t('soldOut'):'unavailable'})`:''}`}
      title={ov.value}
      className={selected?'btn small':'btn secondary small'}
      style={{minHeight:52,...(state!=='available'?{opacity:.45,textDecoration:'line-through',cursor:state==='unavailable'?'not-allowed':'pointer'}:{}),
        ...(swatch?{display:'inline-flex',alignItems:'center',gap:7}:{})}}
      onClick={()=>chooseValue(axis.name,ov.value)}>
      {ov.image
        ? <SafeImage src={ov.image} alt="" width={18} height={18} style={{borderRadius:999,objectFit:'cover',border:'1px solid rgba(0,0,0,.15)'}}/>
        : ov.color
          ? <span aria-hidden="true" style={{width:18,height:18,borderRadius:999,background:ov.color,border:'1px solid rgba(0,0,0,.2)',display:'inline-block'}}/>
          : null}
      {ov.value}{state==='soldout'?` — ${t('soldOut')}`:''}</button>})}</div>
   </div>)
  :realVariants&&<><label>{t('variant')}</label><div className="row" style={{flexWrap:'wrap',gap:8}}>{variants.map((v:any)=>
   <button key={v.id} type="button" aria-disabled={!variantSellable(v)} aria-pressed={v.id===variantId}
    className={v.id===variantId?'btn small':'btn secondary small'}
    style={{minHeight:52,maxWidth:'100%',whiteSpace:'normal',overflowWrap:'anywhere',textAlign:'start',...(!variantSellable(v)?{opacity:.45,textDecoration:'line-through'}:{})}} onClick={()=>{if(!variantSellable(v)){setVariantMsg(`"${v.title}" sold out hai (stock khatam) — doosra option chunein. Paisay nahi katay.`);return}setVariantMsg('');choose(v)}}>{v.title}{new Set(variants.map((x:any)=>x.price)).size>1?` · ${fmt(v.price)}${isPreorder&&depositPct!=null&&depositPct<100?' kul qeemat':plan?' kul qeemat (subscription wali qeemat alag hai)':''}`:''}{!variantSellable(v)?` — ${t('soldOut')}`:bc===undefined&&!virtual&&isPurchasable(v)&&v.trackStock!==false&&!String(v.backorder||'').startsWith('allow')&&v.stock>0&&v.stock<=5?` · sirf ${v.stock} bache`:''}</button>)}</div></>}
  {variantMsg&&<p role="status" className="sv130-qty-msg" style={{margin:'10px 0 0',fontSize:14,color:'#b45309',fontWeight:600,overflowWrap:'anywhere'}}>{variantMsg}</p>}
  {(kind!=='physical'||isPreorder||typeInfo?.memberOnly===true)&&<p className="row" style={{gap:6,flexWrap:'wrap',marginTop:14}}>
   {kind==='digital'&&<span className="pill">Download — payment / store confirm ke baad</span>}
   {kind==='bundle'&&<span className="pill">Bundle (ek saath kai cheezein)</span>}
   {kind==='membership'&&<span className="pill">Membership (member ke liye)</span>}
   {isPreorder&&<span className="pill">Pre-order · {new Date(preorderAt).toISOString().slice(0,10)} ke baad {kind==='digital'?'download milega (payment/confirm ke baad)':'bheja jayega'}</span>}
   {typeInfo?.memberOnly===true&&<span className="pill">Sirf members ke liye</span>}
  </p>}
  {kind==='bundle'&&Array.isArray(typeInfo?.components)&&typeInfo.components.length>0&&<p className="muted">Is bundle mein hai: {typeInfo.components.filter((c:any)=>c&&typeof c.title==='string').map((c:any)=>`${Number.isInteger(c.qty)&&c.qty>0?c.qty:1} × ${c.title}${typeof c.variantTitle==='string'&&c.variantTitle?` (${c.variantTitle})`:''}`).join(', ')}</p>}
  {kind==='digital'&&Array.isArray(typeInfo?.assets)&&typeInfo.assets.length>0&&<p className="muted">Files: {typeInfo.assets.filter((a:any)=>a&&typeof a.name==='string').map((a:any)=>a.name).join(', ')} — payment ke baad download link milega.</p>}
  {plans.length>0&&<div role="radiogroup" aria-label="Khareedne ka tareeqa" style={{marginTop:14}}>
   <label className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
    <input type="radio" name="buytype" checked={!planId} onChange={()=>setPlanId('')}/>
    <span>Ek baar khareedein · {preorderBalance>0?(Math.round(basePrice*(depositPct??100))/100>0?`advance ${fmt(Math.round(basePrice*(depositPct??100))/100)} (kul qeemat ${fmt(basePrice)})`:`abhi advance nahi, kul qeemat ${fmt(basePrice)} release par`):fmt(basePrice)}</span></label>
   {plans.map((pl:any)=><label key={pl.id} className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
    <input type="radio" name="buytype" checked={planId===pl.id} onChange={()=>setPlanId(pl.id)}/>
    <span>Subscription — {romanIntervalLabel(pl.interval,pl.intervalCount)} khud order · {pl.trialDays?<>aaj <b>{fmt(0)}</b> (pehle {pl.trialDays} din muft trial), phir {fmt(Math.round(basePrice*(1-Math.min(90,Math.max(0,pl.discountPercent||0))/100)*100)/100)} {romanIntervalLabel(pl.interval,pl.intervalCount)}</>:fmt(Math.round(basePrice*(1-Math.min(90,Math.max(0,pl.discountPercent||0))/100)*100)/100)}
     {pl.discountPercent?` (−${pl.discountPercent}%)`:''}
     <span className="muted" style={{display:'block',fontSize:13}}>Har dafa naya order banta hai jis ki payment aap karte hain. {pl.minCycles>1?`Kam se kam ${pl.minCycles} dafa ka waada hai — us se pehle cancel nahi ho sakti, rok sakte hain.`:'Kabhi bhi rok ya cancel kar sakte hain.'}</span></span></label>)}
  </div>}
  {<p role="status" style={{margin:'14px 0 0',fontSize:15}}>
   {realVariants&&<><span className="muted">Chuna hua:</span> <b style={{overflowWrap:'anywhere'}}>{variant?.title}</b> · </>}
   {(realVariants||compareAt>price||qty>1||preorderBalance>0)&&<><b><RollingText text={fmt(price)}/></b>{compareAt>price&&<> <s className="muted">{fmt(compareAt)}</s></>}
   {qty>1&&<> · {qty} × {fmt(price)} = <b><RollingText text={fmt(price*qty)}/></b></>}{' · '}</>}{!priceSane?<span style={{color:'#b91c1c',fontWeight:700}}>Qeemat tay nahi hai — store se pooch lein, is par order nahi hoga. Paisay nahi katay.</span>:!buyable?<span style={{color:'#b91c1c',fontWeight:700}}>{bc!==undefined?'Bundle ka stock khatam hai':`${t('soldOut')} — doosra option chunein`}</span>
    :backorder?<span style={{color:'#b45309',fontWeight:700}}>Stock khatam hai, backorder par milega — delivery mein waqt lagega</span>
    :cap>0&&cap<=5&&!virtual?<span style={{color:'#b45309',fontWeight:700}}>Sirf {cap} bache hain</span>
    :<span style={{color:'#15803d',fontWeight:700}}>{isPreorder?(kind==='digital'?'Pre-order hai — release par, payment/confirm ke baad download milega':'Pre-order hai — release par bheja jayega'):kind==='digital'?'Payment / store confirm ke baad download milega — email lazmi hai':kind==='membership'?'Membership payment / store confirm ke baad shuru hogi — email lazmi hai':'Stock mein hai'}</span>}
   {preorderBalance>0&&<span style={{color:'#b45309',fontWeight:700}}> · {plan?`Aaj subscription wali qeemat hai — pre-order ke baaki ${fmt(preorderBalance*qty)} release par alag dene honge`:price>0?`Ye advance hai — baaki ${fmt(preorderBalance*qty)} release par dene honge (kul qeemat ${fmt(basePrice*qty)})`:`Abhi advance nahi hai — kul ${fmt(preorderBalance*qty)} release par dene honge`}</span>}
   {compareAt>price&&price>0&&<span className="muted"> · {Math.round((1-price/compareAt)*100)}% kam</span>}
   {qty>=qtyMax&&buyable&&cap>0&&cap<99&&<span className="muted"> · Is se zyada quantity available nahi hai</span>}
  </p>}
  <div className="row sv-buy-row" style={{marginTop:18,alignItems:'stretch',flexWrap:'wrap',gap:10}}>
   <div className="row" style={{gap:0,flex:'none'}} role="group" aria-label={t('quantity')}>
    <button type="button" className="btn secondary" aria-label={t('decreaseQuantity')} aria-disabled={qty<=1}
     style={{minWidth:52,minHeight:52,borderRadius:'14px 0 0 14px',fontSize:20,...(qty<=1?{opacity:.55}:{})}} onClick={()=>{if(qty<=1){setVariantMsg('Quantity 1 se kam nahi hoti — cheez nahi chahiye to cart mein daale baghair wapas chale jayein. Paisay nahi katay.');return}setQtyDraft(null);setQty(Math.max(1,qty-1))}}>−</button>
    <input aria-label={t('quantity')} className="input sv130-qty-input" type="text" inputMode="numeric" pattern="[0-9]*" value={qtyDraft??qty} onFocus={e=>e.target.select()} onChange={e=>{const v=latinDigits(e.target.value).replace(/\D/g,'').slice(0,2);setQtyDraft(v);if(v){const n=Number(v);
     // dec31-next130: type ki hui quantity chup chaap kat jati thi —
     // box mein 9, cart mein 3 (stock), wajah kahin nahi; 0 par box
     // 0 aur cart 1. Cart page ye wajah pehle se naam se deta tha,
     // buy box (quick-view bhi yehi) nahi deta tha.
     if(!buyable)setVariantMsg(`"${product.title}" sold out hai (stock khatam) — quantity ${qty} hi hai, cart mein nahi dala gaya. Paisay nahi katay.`);
     else if(n>qtyMax)setVariantMsg(`"${product.title}" sirf ${qtyMax} mil sakte hain — aap ne ${n} likha, quantity ${qtyMax} hi rakhi hai, is se zyada cart mein nahi dala jayega. Paisay nahi katay.`);
     else if(n===0)setVariantMsg(`Quantity 0 nahi hoti — "${product.title}" ki quantity 1 hi rakhi hai. Cheez nahi chahiye to cart mein daale baghair wapas chale jayein. Paisay nahi katay.`);
     else setVariantMsg('');
     setQty(Math.min(qtyMax,Math.max(1,n)))}}} onBlur={()=>setQtyDraft(null)} style={{width:64,minHeight:52,textAlign:'center',borderRadius:0,fontSize:16}}/>
    <button type="button" className="btn secondary" aria-label={t('increaseQuantity')} aria-disabled={qty>=qtyMax}
     style={{minWidth:52,minHeight:52,borderRadius:'0 14px 14px 0',fontSize:20,...(qty>=qtyMax?{opacity:.55}:{})}} onClick={()=>{if(qty>=qtyMax){setVariantMsg(buyable?`Is se zyada quantity available nahi hai — zyada se zyada ${qtyMax} mil sakte hain. Paisay nahi katay.`:`"${product.title}" sold out hai (stock khatam) — quantity nahi barhegi, doosri cheez chunein. Paisay nahi katay.`);return}setQtyDraft(null);setQty(Math.min(qtyMax,qty+1))}}>+</button>
   </div>
   <button className="btn" aria-disabled={!buyable} style={{flex:'1 1 160px',minHeight:52,justifyContent:'center',...(!buyable?{opacity:.55}:{})}} onClick={()=>add(false)}>{!priceSane?'Qeemat tay nahi':!buyable?t('soldOut'):t('addToCart')}</button>
   <button className="btn secondary sv-buy-now" aria-disabled={!buyable} style={{flex:'1 1 140px',minHeight:52,justifyContent:'center',...(!buyable?{opacity:.55}:{})}} onClick={()=>add(true)}>{t('buyNow')}</button>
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
 // dec30-next93: ReviewsSection wala hi draft (ek hi key) — likha
 // review reload/app-switch par gum nahi hota, email save nahi hota.
 const draftKey=`storvia-review-draft-${slug}-${productId}`;
 const [draftNote,setDraftNote]=useState('');const [draftErr,setDraftErr]=useState('');
 const [draftReady,setDraftReady]=useState(false);
 useShopperBfcache(()=>setBusy(false)); // dec30-next98
 useEffect(()=>{const d=loadShopperDraft(draftKey,(raw:any)=>raw&&typeof raw==='object'
   ?{authorName:draftText(raw.authorName,10000),title:draftText(raw.title,10000),body:draftText(raw.body,10000), // dec31-next138 draft reload par kata nahi, warning dikhe
     rating:Number.isInteger(raw.rating)&&raw.rating>=1&&raw.rating<=5?raw.rating:5}:null);
  if(d){setForm(f=>({...f,...d}));setDraftNote('Aapka pichla likha review wapas aa gaya hai — is phone par saved tha. Email save nahi hota.')}
  setDraftReady(true)},[draftKey]);
 useEffect(()=>{if(!draftReady)return;
  const t=setTimeout(()=>{const d={authorName:form.authorName,title:form.title,body:form.body,rating:form.rating};
   if(!(d.authorName.trim()||d.title.trim()||d.body.trim())){clearShopperDraft(draftKey);setDraftErr('');return}
   setDraftErr(saveShopperDraft(draftKey,d)?''
    :'Likha hua is browser mein save nahi ho raha — page band ya app switch ho gaya to review dobara likhna hoga. Review yahin mukammal kar lein.')},500);
  return()=>clearTimeout(t)},[draftReady,draftKey,form.authorName,form.title,form.body,form.rating]);
 // dec31-next138: yahan maxLength nahi tha lekin Naam 80 / Unwaan 120 /
 // Review 2000 se lamba paste server ke generic error mein phans jata
 // tha, khane ka naam hi nahi — ab yahin naam se warning + submit rok
 // (0 POST), ReviewsSection wala hi usool, ek hi draft key.
 const overReview=overLongReviewText(form);
 const overReviewMsg=(o:NonNullable<typeof overReview>)=>`${o.label} bohat lamba hai — ${o.len} harf likhe hain, had ${o.max} hai, ${o.len-o.max} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. ${o.hint[0].toUpperCase()+o.hint.slice(1)}.` ;
 return <form translate="no" className="card notranslate" noValidate onKeyDown={blockEnterSubmit} onSubmit={async e=>{e.preventDefault();if(busy)return;
  // dec31-next111: noValidate — khaali/ghalat khaana browser ke English
  // bubble par nahi rukta, Roman wajah yahin milti hai.
  if(isBlankText(form.authorName)){setErr('Naam khaali hai — apna naam likh kar review bhejein, kuch save nahi hua.');focusShopperField('rv-name');return}
  const overRvEmail=overLongEmail(form.authorEmail,254); // dec31-next147
  if(overRvEmail){setErr(overLongEmailMsg(form.authorEmail,overRvEmail,254,'Review nahi bheja gaya, likha hua yahin hai.','Apna chhota wala email likhein, saath ki tafseel hata dein.'));focusShopperField('rv-email');return}
  if(!shopperEmailOk(form.authorEmail)){setErr('Email theek likhein — maslan naam@gmail.com. Review abhi nahi bheja gaya, likha hua yahin hai.');focusShopperField('rv-email');return}
  if(isBlankText(form.body)){setErr('Review khaali hai — cheez kaisi lagi, wo likh kar bhejein, kuch save nahi hua.');focusShopperField('rv-body');return}
  const overRev=overLongReviewText(form); // dec31-next138
  if(overRev){revealShopperResult('rv-err');setErr(`${overReviewMsg(overRev)} Review nahi bheja gaya, paisay nahi katay.`);
   focusShopperField(overRev.id==='name'?'rv-name':overRev.id==='title'?'rv-title':'rv-body');return}
  if(shopperOffline()){revealShopperResult('rv-err');setErr('Internet band hai — review nahi bheja gaya, likha hua yahin hai. Internet on karke dobara bhejein.');return} // dec30-next99
  setBusy(true);setErr('');setMsg('');
  try{const r=await shopperFetch(`/api/s/${slug}/reviews`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productId,...form,authorName:cleanText(form.authorName),authorEmail:cleanText(form.authorEmail),title:cleanText(form.title),body:cleanText(form.body),rating:Number(form.rating)})});
  const d=await r.json().catch(()=>({}));
  if(r.ok&&d.ok!==false&&d.ok!=='false'){clearShopperDraft(draftKey);setDraftNote('');setDraftErr('');setForm({authorName:'',authorEmail:'',rating:5,title:'',body:''});revealShopperResult('rv-msg');setMsg(d.status==='pending'?'Shukriya! Review store ke approve karne ke baad dikhega.':'Shukriya! Aapka review lag gaya hai.');router.refresh()} // dec30-next88 ok:'false' par "lag gaya" jhoot tha
  else{revealShopperResult('rv-err');setErr(r.ok?'Review save hua ya nahi, tay nahi hai — likha hua yahin hai. Pehle list check karein, review na dikhe to dobara bhejein.':shopperError(d.error,'Review nahi bheja ja saka — naam aur review check karke dobara try karein. Likha hua yahin hai.'))}}
  catch{revealShopperResult('rv-err');setErr('Connection toot gaya ya der lag gayi — review save ho bhi sakta hai aur nahi bhi, likha hua yahin hai. Pehle list check karein; review na dikhe to dobara bhejein.')} // dec30-next90 timeout par 'nahi gaya' jhoot tha
  finally{setBusy(false)}}}>
  <h3 style={{marginTop:0}}>Review likhein</h3>
  {draftNote&&<p className="muted" role="status" style={{margin:'0 0 8px',fontSize:14}}>{draftNote}{' '}
   <button type="button" style={{background:'none',border:0,color:'#b91c1c',fontWeight:700,cursor:'pointer',minHeight:52,padding:'0 6px',textDecoration:'underline'}}
    onClick={()=>{clearShopperDraft(draftKey);setDraftNote('');setForm(f=>({authorName:'',authorEmail:f.authorEmail,rating:5,title:'',body:''}))}}>likha saaf karein</button></p>}
  {draftErr&&<p role="alert" style={{margin:'0 0 8px',color:'#b91c1c',fontWeight:600,fontSize:14}}>{draftErr}</p>}{msg&&<div className="success" id="rv-msg" tabIndex={-1} role="status">{msg}</div>}{err&&<div className="error" id="rv-err" tabIndex={-1} role="alert">{err}</div>}
  <div className="form-grid">
   <div><label htmlFor="rv-name">Naam</label><input dir="auto" id="rv-name" name="name" className="input sv138-long-input" required autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={form.authorName} onChange={e=>setForm({...form,authorName:e.target.value})}/>{overReview?.id==='name'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}</div>
   <div><label htmlFor="rv-email">Email</label><input id="rv-email" name="email" className="input" type="email" required autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={form.authorEmail} onChange={e=>setForm({...form,authorEmail:cleanEmailPaste(e.target.value)})}/></div>
   <div><label htmlFor="rv-rating">Rating (kitne stars)</label><CustomSelect id="rv-rating" className="input" style={{minHeight:52}} value={form.rating} onChange={e=>setForm({...form,rating:Number(e.target.value)})}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} star</option>)}</CustomSelect></div>
   <div><label htmlFor="rv-title">Unwaan (title)</label><input dir="auto" id="rv-title" name="title" className="input sv138-long-input" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>{overReview?.id==='title'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}</div>
  </div>
  <label htmlFor="rv-body">Review — cheez kaisi lagi?</label><textarea dir="auto" id="rv-body" className="input sv138-long-input" rows={4} required value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>{overReview?.id==='body'&&<p role="alert" className="sv138-long-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overReviewMsg(overReview)} Paisay nahi katay.</p>}
  <p className="muted" style={{fontSize:13,marginTop:10}}>Email sirf is liye hai ke store confirm kar sake ke review asal khareedar ka hai — email public nahi hoga.</p>
  <button className="btn" disabled={busy} style={{marginTop:8,minHeight:52}}>{busy?'Bhej rahe hain…':'Review bhejein'}</button>
 </form>
}
// dec30-next79: revalidate echo corrupt ho (available:'false', qeemat
// -500, title object, quantity -3) to cart/checkout page gir jata tha ya
// kul negative ho jata tha. Tay-nahi = purani cart waisi hi, notice saaf.
function revalLine(l:any):CartItem|null|'corrupt'{
 if(!l||typeof l!=='object'||typeof l.available!=='boolean')return 'corrupt';
 if(!l.available)return null;
 const str=(v:any)=>typeof v==='string'?v:undefined;
 if(typeof l.title!=='string'||!l.title.trim()||typeof l.price!=='number'||!Number.isFinite(l.price)||l.price<0
  ||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>99)return 'corrupt';
 if([l.variant,l.planLabel,l.kind,l.image,l.preorderReleaseAt].some((v:any)=>v!=null&&typeof v!=='string'))return 'corrupt';
 if(l.weightKg!=null&&(typeof l.weightKg!=='number'||!Number.isFinite(l.weightKg)||l.weightKg<0))return 'corrupt';
 if(l.maxQuantity!=null&&(!Number.isInteger(l.maxQuantity)||l.maxQuantity<0))return 'corrupt';
 if(l.preorderBalance!=null&&(typeof l.preorderBalance!=='number'||!Number.isFinite(l.preorderBalance)||l.preorderBalance<0))return 'corrupt';
 const kind=str(l.kind);
 return {productId:l.productId,variantId:str(l.variantId)||undefined,sellingPlanId:str(l.sellingPlanId)||undefined,
  planLabel:str(l.planLabel)||undefined,kind,memberOnly:l.memberOnly===true,title:l.title.trim().slice(0,200),
  variant:str(l.variant)||'',price:l.price,image:str(l.image)||'',quantity:l.quantity,weightKg:l.weightKg||0,
  requiresShipping:!['digital','membership'].includes(kind||'')&&!isOffValue(l.requiresShipping),
  maxQuantity:l.maxQuantity,poolUse:cleanPoolUse(l.poolUse),
  preorderBalance:l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:str(l.preorderReleaseAt)||undefined};
}
export function CartView({slug,currency,freeOver,accent,showCartNote=true,minOrderAmount=0}:{slug:string;currency:string;freeOver?:number;accent?:string;showCartNote?:boolean;minOrderAmount?:number}){
 const {t}=useLocale();
 const fmtAmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec29-next56
 const [items,setItems]=useState<CartItem[]>([]);const [notice,setNotice]=useState('');const [cartNote,setCartNoteState]=useState('');const [noteErr,setNoteErr]=useState(''); // dec29-next66
 const cartNoteOver=overLongCartNote(cartNote); // dec31-next136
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
  // dec29-next68: save fail par bhi "hata diya" undo bar aata tha,
  // halanke cheez cart mein hi thi — pehle save, phir undo wada.
  if(!update(next))return;
  setUndos(u=>[...u.slice(-2),{id,removed,label,note}]);
  setTimeout(()=>setUndos(u=>u.filter(x=>x.id!==id)),9000)} // label says 9s — keep in sync
 function doUndo(id:number){const entry=undos.find(u=>u.id===id);if(!entry)return;
  const next=[...getCart(slug)];
  for(const {item,index} of entry.removed){
   const k=next.findIndex(n=>n.productId===item.productId&&(n.variantId||'')===(item.variantId||'')&&(n.sellingPlanId||'')===(item.sellingPlanId||''));
   if(k>=0){next[k]={...next[k],quantity:Math.max(next[k].quantity,Math.min(poolCapFor(next,next[k]),next[k].quantity+item.quantity))};}
   else{const back={...item,quantity:Math.max(1,Math.min(poolCapFor([...next,item],item)||1,item.quantity))};next.splice(Math.min(index,next.length),0,back);}}
  update(next);
  if(entry.note!==undefined&&!getCartNote(slug)){if(setCartNote(slug,entry.note))setCartNoteState(entry.note);else{setCartNoteState(entry.note);setNoteErr('Note save nahi ho raha — checkout par note dobara likh dein, warna store tak nahi jayega. Paisay nahi katay.')}}
  setUndos(u=>u.filter(x=>x.id!==id))}
 useEffect(()=>{setCartNoteState(getCartNote(slug))},[slug]);
 useEffect(()=>{try{if(new URLSearchParams(window.location.search).get('buynow')==='others')
    setNotice('Buy Now par cart is liye khula hai ke cart mein pehle se bhi items thay — kul rakam check karke checkout karein, ya jo nahi chahiye woh hata dein.');
   const at=Number(sessionStorage.getItem(`storvia-buynow-note-${slug}`)||0);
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
  shopperFetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})},REVALIDATE_TIMEOUT_MS)
  .then(r=>r.ok?r.json():null).then(d=>{if(!live)return;
   // dec29-next61: revalidate fail chup tha — purani qeemat kul tay jaisi.
   // dec29-next69: echo kisi aur item ka ho to cart us se badalna jhoot tha
   if(d?.lines&&!(Array.isArray(d.lines)&&d.lines.length===cur.length&&d.lines.every((l:any,idx:number)=>l&&l.productId===cur[idx].productId&&(l.variantId||'')===(cur[idx].variantId||'')&&(l.sellingPlanId||'')===(cur[idx].sellingPlanId||'')))){setNotice(prev=>prev||'Taaza qeemat / stock check tay nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga, order se pehle kul dekh lein. Paisay abhi nahi katay.');return}
   if(!d?.lines){setNotice(prev=>prev||'Taaza qeemat / stock check nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga, order se pehle kul dekh lein. Paisay abhi nahi katay.');return}
   if(d.lines.some((l:any)=>revalLine(l)==='corrupt')){setNotice(prev=>prev||'Taaza qeemat / stock check tay nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga, order se pehle kul dekh lein. Paisay nahi katay.');return}
   // dec31-next118: drawer par ye guard tha, cart page par nahi — check
   // ke dauran quantity badli / cheez hatayi to purana jawab edit ko
   // overwrite karke hatayi cheez wapas la deta tha. Edit jeetegi;
   // taaza check checkout par phir hoga.
   if(JSON.stringify(getCart(slug))!==JSON.stringify(cur)){setNotice(prev=>prev||'Cart mein tabdeeli kar di hai — wahi rakhi hai. Taaza qeemat / stock checkout par dobara check hoga, order se pehle kul rakam dekh lein. Paisay nahi katay.');return}
   const notes:string[]=[];const next:CartItem[]=[];
   d.lines.forEach((l:any,idx:number)=>{const old=cur[idx];const line=revalLine(l);
    if(!line||line==='corrupt'){notes.push(l.reason==='members_only'?'Members-only item cart se hata diya — member account se sign in karke khareedein.':`"${old.title||'Ek item'}" cart se hata diya (${l.reason==='out_of_stock'?'stock khatam ho gaya':'ab available nahi hai'}).`);return}
    if(line.price!==old.price)notes.push(`"${line.title}" ki qeemat badal kar ${fmtAmt(line.price)} ho gayi hai — kul rakam check kar lein.`);
    if(line.quantity<old.quantity)notes.push(`"${line.title}" ki quantity available stock ke mutabiq ${line.quantity} kar di hai.`);
    next.push(line)});
   if(JSON.stringify(next)!==JSON.stringify(cur)){if(setCart(slug,next))setItems(next);else notes.push('Taaza cart is browser mein save nahi ho saka — checkout par qeemat/stock dobara check hoga, kul rakam wahan dekh lein. Paisay nahi katay.')} // dec29-next65
   if(notes.length)setNotice(notes.join(' '))}).catch(()=>{if(live)setNotice(prev=>prev||'Taaza qeemat / stock check nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga, order se pehle kul dekh lein. Paisay abhi nahi katay.')});
  return()=>{live=false}},[slug,currency]);
 useEffect(()=>{const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))setItems(getCart(slug))};window.addEventListener('storage',g);return()=>window.removeEventListener('storage',g)},[slug]);
 useShopperBfcache(()=>setItems(getCart(slug))); // dec30-next98 same-tab cart badla, back par purana tha
 function update(next:CartItem[]):boolean{if(setCart(slug,next)){setItems(next);return true}setItems(getCart(slug));setNotice('Cart ki tabdeeli is browser mein save nahi ho saki — purani cart hi hai. Private/incognito setting band karke dobara try karein. Paisay nahi katay.');return false} // dec29-next65/68
 const total=items.reduce((a,i)=>a+i.price*i.quantity,0);
 // dec28-next38: steppers share one stock pool across plan lines —
 // maxQuantity is the pool cap, other lines of the same variant eat it.
 const effMaxOf=(i:CartItem)=>poolEffMax(items,i); // dec28-next39: bundle/component/subscription ek pool
 const undoBar=undos.length>0&&<div style={{display:'grid',gap:8,marginBottom:16}}>{undos.map(u=>
  <div key={u.id} role="status" className="row between" style={{gap:12,flexWrap:'wrap',background:'#111827',color:'#fff',borderRadius:14,padding:'10px 14px'}}>
   <span style={{overflowWrap:'anywhere'}}>{u.label} 9 second ke andar wapas la sakte hain.</span>
   <button type="button" className="btn small" style={{minHeight:52,background:'#a3e635',color:'#111827'}}
    onClick={()=>doUndo(u.id)}>Undo · Wapas lao</button></div>)}</div>;
 if(items.length===0)return <EmptyState kind="cart" title={t('cartEmpty')} action={{label:t('shopNow'),href:`/s/${slug}/shop`}}>{undoBar}{notice&&<div className="error" role="status" style={{marginBottom:16,background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e',overflowWrap:'anywhere'}}>{notice}</div>} {/* dec31-next119 sakoon wali khabar laal error nahi */}{freeOver!==undefined&&<div style={{width:'100%',maxWidth:440,textAlign:'start'}}><FreeShippingBar total={0} over={freeOver} currency={currency} accent={accent}/></div>}</EmptyState>;
 return <div translate="no" className="notranslate">{undoBar}{notice&&<div className="error" role="status" style={{marginBottom:16,background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e',overflowWrap:'anywhere'}}>{notice}</div>} {/* dec31-next119 sakoon wali khabar laal error nahi */}
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
  <div className="card">{items.map((i,idx)=><div key={i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')} className="row between" style={{borderBottom:'1px solid #f0eef7',padding:'14px 0',flexWrap:'wrap',gap:10}}>
   <div className="row"><Link href={`/s/${slug}/product/${i.productId}`} aria-label={i.title} style={{flex:'none',display:'block'}}>{i.image
     ?<SafeImage src={i.image} alt="" style={{width:64,height:64,objectFit:'cover',borderRadius:12,display:'block'}}/>
     :<span aria-hidden="true" style={{width:64,height:64,borderRadius:12,display:'grid',placeItems:'center',background:'rgba(132,204,22,.14)',fontSize:24}}>🛍</span>}</Link>
   <div style={{minWidth:0,overflowWrap:'anywhere'}}><Link href={`/s/${slug}/product/${i.productId}`} style={{color:'inherit',textDecoration:'none',display:'inline-flex',alignItems:'center',minHeight:52}}><b>{i.title}</b></Link>{i.variant&&<div className="muted">{i.variant}</div>}{i.planLabel&&<div className="muted">{i.planLabel}</div>}<div className="muted">{fmtAmt(i.price)}{i.preorderBalance?<span style={{display:'block',color:'#b45309',fontWeight:600}}>{i.sellingPlanId?'Aaj subscription wali qeemat hai — pre-order ke baaki':i.price>0?'Pre-order advance hai — baaki':'Abhi advance nahi hai — kul'} {fmtAmt(i.preorderBalance*i.quantity)} release par dene honge</span>:null}</div>{effMaxOf(i)<99&&i.quantity>=effMaxOf(i)&&<div role="status" style={{fontSize:13,color:'#b45309',fontWeight:600}}>{poolShared(items,i)||items.some(n=>n!==i&&n.productId===i.productId&&(n.variantId||'')===(i.variantId||''))?`Is cart mein sirf ${effMaxOf(i)} ho sakte hain — bundle/subscription wali cheez bhi ek hi stock se aati hai.`:`Sirf ${i.maxQuantity} available hain — is se zyada nahi mil sakte`}.</div>}</div></div>
   <div className="row sv-cart-controls">
    <button className="btn secondary small" style={{minWidth:52,minHeight:52}} aria-label={i.quantity<=1?`${t('remove')} ${i.title}`:t('decreaseQuantity')} onClick={()=>{const a=[...items];if(a[idx].quantity<=1)removeWithUndo(items.filter((_,k)=>k!==idx),`"${i.title}" cart se hata diya.`);else{a[idx]={...a[idx],quantity:a[idx].quantity-1};update(a)}}}>-</button>
    <input aria-label={t('quantityOf',{title:i.title})} className="input sv130-qty-input" type="text" inputMode="numeric" pattern="[0-9]*" value={qtyDraft[i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')]??i.quantity} style={{width:64,textAlign:'center',minHeight:52,fontSize:16}} onFocus={e=>e.target.select()} onChange={e=>{const k=i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'');const v=latinDigits(e.target.value).replace(/\D/g,'').slice(0,2);setQtyDraft(d=>({...d,[k]:v}));if(v){if(Number(v)>effMaxOf(i))setNotice(`"${i.title}" sirf ${effMaxOf(i)} mil sakte hain — aap ne ${Number(v)} likha, quantity ${effMaxOf(i)} hi rakhi hai, is se zyada nahi dala gaya. Paisay nahi katay.`);else if(Number(v)===0)setNotice(`Quantity 0 nahi hoti — "${i.title}" ki quantity 1 hi rakhi hai. Cheez nahi chahiye to Hataein dabayein. Paisay nahi katay.`); /* dec31-next130: cart mein 0 chup chaap 1 ban jata tha, box 0 dikhata tha */const a=[...items];a[idx]={...a[idx],quantity:Math.min(effMaxOf(i),Math.max(1,Number(v)))};update(a)}}} onBlur={()=>setQtyDraft(d=>{const n={...d};delete n[i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')];return n})}/>
    <button type="button" className="btn secondary small" style={{minWidth:52,minHeight:52,...(i.quantity>=effMaxOf(i)?{opacity:.55}:{})}} aria-label={`${i.title} ki quantity barhayein`} aria-disabled={i.quantity>=effMaxOf(i)} onClick={()=>{if(i.quantity>=effMaxOf(i)){setNotice(`"${i.title}" sirf ${effMaxOf(i)} mil sakte hain — is se zyada cart mein nahi dala gaya, quantity ${i.quantity} hi hai. Paisay nahi katay.`);return}const a=[...items];a[idx]={...a[idx],quantity:Math.min(effMaxOf(i),a[idx].quantity+1)};update(a)}}>+</button> {/* dec31-next121: cap par + band khamosh tha */}
    <b>{fmtAmt(i.price*i.quantity)}</b>
    <button className="btn secondary small sv-remove" style={{minHeight:52}} onClick={()=>removeWithUndo(items.filter((_,j)=>j!==idx),`"${i.title}" cart se hata diya.`)}>{t('remove')}</button>
   </div></div>)}
   <button className="btn secondary small sv-clear-cart" style={{marginTop:14,minHeight:52}} onClick={()=>{removeWithUndo([],'Cart khaali kar diya.',cartNote);if(getCart(slug).length)return;if(setCartNote(slug,'')){setCartNoteState('');setNoteErr('')}else setNotice('Cart khaali ho gaya, lekin purana note hat nahi saka — checkout par note check karke saaf kar dein, warna wahi store ko jayega.')}}>{t('clearCart')}</button>
  </div>
  <div className="card"><h3 style={{marginTop:0}}>{t('summary')}</h3>
   {freeOver!==undefined&&(items.some(i=>i.requiresShipping!==false)
    ?<FreeShippingBar total={total} over={freeOver} currency={currency} accent={accent} preDiscount/>
    :<p className="muted" role="status" style={{fontWeight:600}}>Is cart mein delivery wali cheez nahi hai — delivery charges nahi lagenge.</p>)}
   <p className="row between"><span>{t('items')}</span><b>{items.reduce((a,i)=>a+i.quantity,0)}</b></p>
   <p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('subtotal')}</span><b><bdi>{fmtAmt(total)}</bdi></b></p>
   {showCartNote&&<><label htmlFor="cart-note">Order note (optional — zaroori nahi) — {items.some(i=>i.requiresShipping!==false)?'delivery ke liye':'store ke liye'} kuch kehna hai?</label>
   <textarea dir="auto" id="cart-note" className="input sv136-note-input" rows={2} placeholder={items.some(i=>i.requiresShipping!==false)?'Masalan: sham ko deliver karein, gate par call kar lein':items.some(i=>i.kind==='digital')&&!items.some(i=>i.kind==='membership')?'Masalan: download isi email par bhejein':'Masalan: is order ke baray mein kuch kehna hai'} value={cartNote}
    onChange={e=>{setCartNoteState(e.target.value);setNoteErr(setCartNote(slug,e.target.value)?'':e.target.value?'Note save nahi ho raha — checkout par note dobara likh dein, warna store tak nahi jayega. Paisay nahi katay.':'Purana note hat nahi saka — checkout par note check karke saaf kar dein, warna wahi store ko jayega.')}}/>
   {cartNoteOver&&<p role="alert" className="sv136-note-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>Order note bohat lamba hai — {cartNoteOver.len} harf likhe hain, had {CART_NOTE_MAX} hai, {cartNoteOver.over} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega, is liye checkout par order ruk jayega. Note chhota karein — sirf wohi rakhein jo rider/store ko zaroor parhna hai. Paisay nahi katay.</p>}
   {noteErr&&<div className="error" role="alert" style={{marginTop:8}}>{noteErr}</div>}</>}
   {items.some(i=>i.preorderBalance)&&<p className="muted" role="status" style={{fontWeight:600}}>Is kul mein pre-order ki aaj wali rakam shamil hai — baaki {fmtAmt(items.reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0))} release par alag dene honge, wo is kul mein shamil nahi hain.</p>}
   {items.some(i=>i.requiresShipping!==false)
    ?<p className="muted">Delivery charges hon to checkout par add honge (pickup / muft delivery par nahi) — tax / COD fee bhi wahan kul rakam mein saaf dikhega, order se pehle.</p>
    :<p className="muted">Delivery charges nahi lagenge — checkout par tax / COD fee ho to wo add hoga, code lagayein to kam ho sakti hai. Kul rakam wahan saaf dikhegi.</p>}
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
 if(co.marketingOptInLabel==='Email me offers and updates')co.marketingOptInLabel='Offers aur khabrein email par bhejein (optional — zaroori nahi)';
 if(co.termsText==='I agree to the terms and conditions.')co.termsText='Main store ki shartein (terms) manzoor karta/karti hoon.';
 const [marketCountry,setMarketCountry]=useState<string>(markets?.markets?.find((m:any)=>m.isDefault)?.country||markets?.markets?.[0]?.country||'');const [marketNote,setMarketNote]=useState('');const [noteErr,setNoteErr]=useState(''); // dec29-next66
 // Header market selector (components/market-selector) writes localStorage
 // and dispatches 'storvia-market'; checkout must follow it live, not only
 // on mount, or totals/shipping/payment methods stay on the old market.
 useEffect(()=>{const read=(e?:Event)=>{const d=(e as CustomEvent)?.detail?.country;
   if(d&&markets?.markets?.some((m:any)=>m.country===d&&m.active!==false)){setMarketCountry(d);return} // dec29-next66 storage band par bhi chuna mulk
   try{const saved=localStorage.getItem(`storvia-market-${slug}`);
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
   const first=availability.find(a=>a.available);if(first)setPay(first.provider)}},[marketCountry,pay]); // dec29-next69: draft wala band payment tareeqa bhi theek ho
 const checkoutOpen=availability?availability.some(a=>a.available):(codEnabled||bankTransferEnabled);
 const displayCurrency=currencySymbol(market?market.currency:currency);
 const conv=(base:number)=>market?minorToMajor(toMarketMinor(base,market),market.currency):base;
 const router=useRouter();const {locale,t}=useLocale();const [items,setItems]=useState<CartItem[]|null>(null);
 const [form,setForm]=useState({name:prefill?.name||'',email:prefill?.email||'',phone:prefill?.phone||'',company:'',address:prefill?.address||'',city:prefill?.city||'',province:'',postalCode:'',note:'',discountCode:'',giftCardCode:''});const [shipOptionId,setShipOptionId]=useState('');const [terms,setTerms]=useState(false);const [placeMsg,setPlaceMsg]=useState('');const [mkt,setMkt]=useState(!!co.marketingOptInDefaultChecked);
 const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 // dec31-next142 (9/10): prepaid par 1s hold-to-confirm (release=cancel),
 // COD par aam tap hi — COD truth nahi badla. Keyboard (detail 0) aur
 // reduced-motion par aam click hi accessible alternative hai.
 const [holdPct,setHoldPct]=useState(0);const [placed,setPlaced]=useState(false);
 const holdRef=useRef<{raf:number;done:boolean;pointer:boolean}>({raf:0,done:false,pointer:false});
 const holdStart=(e:any)=>{if(pay==='cod'||busy||reducedMotion())return;
  const formEl=e.currentTarget.form; // synthetic event baad mein null ho jata hai
  holdRef.current.pointer=true;holdRef.current.done=false;
  const t0=performance.now();
  const tick=()=>{const p=Math.min(1,(performance.now()-t0)/1000);setHoldPct(p);
   if(p>=1){holdRef.current.done=true;setHoldPct(0);hapticDetent();
    formEl?.requestSubmit();return}
   holdRef.current.raf=requestAnimationFrame(tick)};
  holdRef.current.raf=requestAnimationFrame(tick)};
 const holdCancel=()=>{cancelAnimationFrame(holdRef.current.raf);
  if(!holdRef.current.done)setHoldPct(0)};
 const [netNote,setNetNote]=useState('');const offlineErrRef=useRef(false); // dec30-next99
 const showErr=(m:string)=>{offlineErrRef.current=false;setErr(m);revealShopperResult('co-error')};
 // dec30-next99: internet wapas aaye to bata dein, lekin order khud
 // kabhi na bhejein — dabana shopper ka kaam hai.
 useEffect(()=>{const on=()=>{if(!offlineErrRef.current)return;offlineErrRef.current=false;setErr('');
   setNetNote('Internet wapas aa gaya hai — details yahin hain, ab order button dabayein. Order khud nahi bheja gaya, paisay nahi katay.')};
  window.addEventListener('online',on);return()=>window.removeEventListener('online',on)},[]); // dec30-next91 submit natija screen par lao (blank-field par field focus hi rehta hai)
 const [landmark,setLandmark]=useState('');const [draftNote,setDraftNote]=useState('');const [draftErr,setDraftErr]=useState('');const clearedSigRef=useRef(''); // dec29-next67
 const draftKey=`storvia-checkout-draft-${slug}`;
 const draftRef=useRef<any>(null);draftRef.current={form,landmark,pay};
 // Autosave draft on this phone only: switching to WhatsApp / a wallet app
 // (or the browser killing the tab) must not wipe a half-filled checkout.
 useEffect(()=>{try{const raw=localStorage.getItem(draftKey);if(!raw)return;
   const d=JSON.parse(raw);if(!d||typeof d!=='object')return;
   // Stale drafts (shared phone, old address) expire; a signed-in shopper
   // never gets a different person's guest draft over their own prefill.
   // dec30-next79: at gayab/garbage ho to draft kabhi expire nahi hota
   // tha; signed-in shopper ko baghair-email wala doosre bande ka draft
   // (naam/address/phone) apni prefill par mil jata tha; aur poisoned
   // draft ke discount/gift codes bhi wapas aa jate thay (autosave unhein
   // strip karta hai, restore nahi karta tha).
   const at=Number(d.at);
   if(!Number.isFinite(at)||at<=0||Date.now()-at>7*24*3600*1000||at-Date.now()>5*60*1000){try{localStorage.removeItem(draftKey)}catch{}return}
   if(prefill?.email&&String(d.form?.email||'').trim().toLowerCase()!==prefill.email.trim().toLowerCase())return;
   const caps:Record<string,number>={name:160,email:254,phone:40,company:160,address:500,city:120,province:120,postalCode:20,note:10000}; // dec31-next135/136 note reload par kat jata tha
   const restored=d.form&&typeof d.form==='object'?Object.fromEntries(Object.entries(d.form).filter(([k,v])=>k in caps&&typeof v==='string'&&v).map(([k,v])=>[k,(v as string).slice(0,caps[k])])):{};
   if(Object.keys(restored).length)setForm(f=>({...f,...restored}));
   if(typeof d.landmark==='string'&&d.landmark)setLandmark(d.landmark.slice(0,1000)); // dec31-next135 landmark reload par 120 par kat jata tha
   if(typeof d.pay==='string'&&d.pay&&(markets||(d.pay==='cod'?codEnabled:d.pay==='bank_transfer'?bankTransferEnabled:false)))setPay(d.pay); // dec29-next77: draft ka COD band store par wapas aa kar koi radio check nahi, email-optional jhoot tha
   if(Object.keys(restored).length||(typeof d.landmark==='string'&&d.landmark))setDraftNote('Aapki pichli details wapas aa gayi hain — is phone par saved thi.')}catch{}},[slug]); // eslint-disable-line
 useEffect(()=>{const save=()=>{const d=draftRef.current;
    if(!(Object.values(d.form).some(v=>String(v||'').trim())||d.landmark))return;
    if(clearedSigRef.current&&clearedSigRef.current===JSON.stringify([d.form,d.landmark]))return;
    // Discount/gift codes are money — never park them in localStorage.
    // dec29-next67: save fail khamosh tha — app switch par details gum,
    // shopper ko pata hi nahi ke draft save nahi ho raha.
    try{const v=JSON.stringify({...d,at:Date.now(),form:{...d.form,discountCode:'',giftCardCode:''}});
     localStorage.setItem(draftKey,v);
     if(localStorage.getItem(draftKey)!==v)throw new Error('save');
     setDraftErr('')}catch{setDraftErr('Aapki details is browser mein save nahi ho rahi — page band ya app switch ho gaya to details dobara likhni hongi. Order yahin mukammal kar lein. Paisay nahi katay.')}};
   const id=setTimeout(save,500);
   const onHide=()=>{if(document.visibilityState==='hidden')save()};
   document.addEventListener('visibilitychange',onHide);
   window.addEventListener('pagehide',save);
   return()=>{clearTimeout(id);document.removeEventListener('visibilitychange',onHide);
    window.removeEventListener('pagehide',save)}},[form,landmark,pay,draftKey]);
 function clearDraft(){// Clearing saved details must NOT erase the interrupted-order
  // guard (pending key/idempotency): that guard is what stops a duplicate
  // order if the earlier submit actually reached the store.
  // dec29-next67: clear fail par bhi "saaf" lagta tha — shared phone par
  // purani details reload par wapas aa jati thi.
  let cleared=false;try{localStorage.removeItem(draftKey);
   cleared=!localStorage.getItem(draftKey)}catch{}
  const blank={name:prefill?.name||'',email:prefill?.email||'',phone:prefill?.phone||'',company:'',address:prefill?.address||'',city:prefill?.city||'',province:'',postalCode:'',note:'',discountCode:'',giftCardCode:''};
  clearedSigRef.current=JSON.stringify([blank,'']);
  if(cleared){setDraftNote('');setDraftErr('')}
  else setDraftErr('Saved details saaf nahi ho sakin — is browser mein purani details reh gayi hain, page dobara khula to wapas aa sakti hain. Shared phone hai to browser ki site data saaf kar dein. Paisay nahi katay.');
  setLandmark('');setForm(blank)}
 // dec30-next102: doosri tab se sign out / account delete ho to khula
 // checkout purana naam/address dikhata rehta tha aur pagehide autosave
 // draft wapas bana deta tha. Saaf honay ki khabar par yahan bhi khaali
 // karein (cart ki cheezein aur pending guard mehfooz).
 useEffect(()=>{const wipe=()=>{const d=draftRef.current;
   if(!(Object.values(d.form).some(v=>String(v||'').trim())||d.landmark))return;
   const blank={name:'',email:'',phone:'',company:'',address:'',city:'',province:'',postalCode:'',note:'',discountCode:'',giftCardCode:''};
   clearedSigRef.current=JSON.stringify([blank,'']);
   setLandmark('');setForm(blank);setDraftErr('');
   setDraftNote('Sign out / details saaf honay par yahan ka naam, number aur address bhi saaf kar diya hai. Cart ki cheezein reh gayi hain, paisay nahi katay.')};
  const onCustom=(e:Event)=>{if((e as CustomEvent)?.detail?.slug===slug)wipe()};
  const onStorage=(e:StorageEvent)=>{if(e.key===draftKey&&!e.newValue)wipe()};
  window.addEventListener('storvia-personal-cleared',onCustom);
  window.addEventListener('storage',onStorage);
  return()=>{window.removeEventListener('storvia-personal-cleared',onCustom);
   window.removeEventListener('storage',onStorage)}},[slug,draftKey]);
 const [tipPercent,setTipPercent]=useState(0);const [tipCustom,setTipCustom]=useState('');const [tipNote,setTipNote]=useState(''); // dec31-next132 minus tip naam se
 const [giftWrap,setGiftWrap]=useState(false);const [giftMessage,setGiftMessage]=useState('');
 const idemRef=useRef<{key:string;sig:string}>({key:'',sig:''});
 const [priceConsent,setPriceConsent]=useState('');const [cartStale,setCartStale]=useState(''); // dec29-next61 entry revalidate fail
 const [interrupted,setInterrupted]=useState(false);const [guardSaved,setGuardSaved]=useState(true);const guardSavedRef=useRef(true); // dec29-next67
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
      JSON.stringify({key:d.key,sig:h,at:d.at}));
      if(!localStorage.getItem(pendingKey))throw new Error('save')}catch{setGuardSaved(false)};idemRef.current={key:d.key,sig:h}});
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
 // dec30-next98: payment/confirmation se Back = bfcache restore, state
 // purani: busy atka, cart khaali honay par bhi payable order zinda.
 // Busy kholo, taaza cart parho; order adhoora tha to interrupted
 // wali hidayat dikhao (pending guard ho ya submit beech mein tha).
 // Dobara submit wahi idempotency key use karega, duplicate nahi.
 useShopperBfcache(()=>{const wasBusy=busyRef.current;busyRef.current=false;setBusy(false);
  const next=getCart(slug);
  if(JSON.stringify(itemsRef.current)!==JSON.stringify(next)){setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);setItems(next)}
  let pending=false;try{const d=JSON.parse(localStorage.getItem(pendingKey)||'null');
   pending=!!(d?.key&&d?.sig&&Date.now()-(d.at||0)<2*3600_000)}catch{}
  if(wasBusy||pending)setInterrupted(true)});
 // Revalidate against the server on entry (price/stock/availability), same
 // as CartView, so the total below is what checkout will actually charge.
 useEffect(()=>{const cur=getCart(slug);if(!cur.length)return;let live=true;
  shopperFetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})},REVALIDATE_TIMEOUT_MS)
  .then(r=>r.ok?r.json():null).then(d=>{if(!live)return;
   // dec29-next61: entry revalidate fail chup tha — purani qeemat par
   // exact kul tay jaisa. Submit par dobara check hota hai, pehle bataein.
   if(d?.lines&&!(Array.isArray(d.lines)&&d.lines.length===cur.length&&d.lines.every((l:any,idx:number)=>l&&l.productId===cur[idx].productId&&(l.variantId||'')===(cur[idx].variantId||'')&&(l.sellingPlanId||'')===(cur[idx].sellingPlanId||'')))){setCartStale('Taaza qeemat / stock check tay nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Order dabane par dobara check hoga; qeemat badli to pehle aapki manzoori maangi jayegi, paisay nahi katay.');return} // dec29-next69 echo
   if(!d?.lines){setCartStale('Taaza qeemat / stock check nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Order dabane par dobara check hoga; qeemat badli to pehle aapki manzoori maangi jayegi, paisay nahi katay.');return}
   if(d.lines.some((l:any)=>revalLine(l)==='corrupt')){setCartStale('Taaza qeemat / stock check tay nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Order dabane par dobara check hoga; qeemat badli to pehle aapki manzoori maangi jayegi, paisay nahi katay.');return}
   // dec31-next118: drawer se cart badla ho check ke dauran to purana
   // jawab hatayi cheez checkout mein wapas la kar kul badal deta tha,
   // aur manzoori wala jumla bhi purani cart se banta tha. Edit jeetegi.
   if(JSON.stringify(getCart(slug))!==JSON.stringify(cur)){setCartStale('Cart mein tabdeeli kar di hai — wahi rakhi hai. Order dabane par taaza qeemat / stock dobara check hoga; qeemat badli to pehle aapki manzoori maangi jayegi, paisay nahi katay.');return}
   setCartStale('');
   const next:CartItem[]=[];
   d.lines.forEach((l:any)=>{const line=revalLine(l);if(line&&line!=='corrupt')next.push(line)});
   if(JSON.stringify(next)!==JSON.stringify(cur)){if(!setCart(slug,next)){setCartStale('Taaza cart is browser mein save nahi ho saka — neeche purani qeemat hai, kul rakam badal sakti hai. Private/incognito setting band karke page dobara kholein; order dabane par dobara check hoga, paisay nahi katay.');return}setItems(next); // dec29-next65
    // Consent only when money/lines actually changed. JSON key order
    // differs between an AddToCart-written cart and these rebuilt lines
    // (maxQuantity position), so a string compare alone demanded
    // "nayi qeemat manzoor hai" on every direct Buy Now → checkout at
    // the SAME subtotal (dec28-next28 harness).
    const moneyChanged=next.length!==cur.length||next.some((n,i)=>n.productId!==cur[i].productId||(n.variantId||'')!==(cur[i].variantId||'')||n.price!==cur[i].price||n.quantity!==cur[i].quantity);
    if(moneyChanged){const oldSub=cur.reduce((a,i)=>a+i.price*i.quantity,0),newSub=next.reduce((a,i)=>a+i.price*i.quantity,0);
     const fmt0=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(n).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec29-next56 KWD decimals round nahi
     setPriceConsent(next.length<cur.length
       ?`Kuch items ab available nahi hain aur cart se hata diye gaye hain. Naya subtotal ${fmt0(newSub)} hai (pehle ${fmt0(oldSub)} tha).`
       :`Qeemat / quantity badal gayi hai. Naya subtotal ${fmt0(newSub)} hai (pehle ${fmt0(oldSub)} tha). Order sirf aapki manzoori ke baad hoga.`);}
   }}).catch(()=>{if(live)setCartStale('Taaza qeemat / stock check nahi hua — neeche purani qeemat hai, kul rakam badal sakti hai. Order dabane par dobara check hoga; qeemat badli to pehle aapki manzoori maangi jayegi, paisay nahi katay.')});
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
 const barOver=shipOpt&&shipOpt.kind!=='pickup'&&shipOpt.freeOver>0?shipOpt.freeOver:undefined; // dec29-next69: bar chune hue tareeqay ki had par — Express par Standard ki muft wali khabar jhoot thi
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
 const wrapNow=co.giftWrapEnabled&&giftWrap&&shipLines.length>0?conv(co.giftWrapFee||0):0; // dec29-next53: download/membership par tohfa bandhna nahi hota — wrap fee jhoot thi
 const loyaltyNow=Math.min(conv(appliedLoyalty?.discount||0),Math.max(0,discounted+shipNet+(taxQuote?.addedToTotal||0)+feeNow+tipNow+wrapNow));
 const beforeGift=Math.max(0,discounted+shipNet+(taxQuote?.addedToTotal||0)+feeNow+tipNow+wrapNow-loyaltyNow);
 const giftNow=Math.min(conv(appliedGift?.applied||0),beforeGift);
 const exactTotal=Math.max(0,beforeGift-giftNow);
 const preorderBalanceTotal=(items??[]).reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0); // due at release, never in exactTotal
 const money=(n:number)=>/^(rs|pkr)$/i.test(String(displayCurrency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${displayCurrency} ${Number(n).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(displayCurrency)})}`; // dec29-next56 summary rows JPY/KWD
 // dec29-next41: COD email-optional is only for plain physical orders —
 // server rejects no-email digital/membership/subscription/member-only
 // after the whole form, while UI promised optional. Name it up front.
 const emailCartItems=(items??[]).filter(i=>['digital','membership'].includes(i.kind||'')||i.sellingPlanId||i.memberOnly); // dec29-next47: member-only bhi server par email maangta hai — pehle se bataein
 const emailRequired=pay!=='cod'||emailCartItems.length>0;
 const isPickup=shipOpt?.kind==='pickup';const noShip=shipLines.length===0; // dec29-next47: digital/membership-only — koi parcel/rider nahi, COD wording bhi waisi // dec29-next44: pickup par rider nahi aata; Rs 0 par cash ready ka jhoot bhi nahi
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
 const addrJoin=joinAddressLandmark(form.address,landmark); // dec31-next133
 const overLong=overLongCheckoutField(form); // dec31-next134 server had se lamba khana naam se
 const overText=overLongCheckoutText({landmark,note:form.note,giftMessage,showNote:!!co.showOrderNote,showGift:!!co.giftMessageEnabled&&!noShip}); // dec31-next135 maxLength paste kaat deta tha
 const overTextMsg=overText?`${overText.label} bohat lamba hai — ${overText.len} harf likhe hain, had ${overText.max} hai, ${overText.len-overText.max} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. ${overText.hint[0].toUpperCase()+overText.hint.slice(1)}.`:'';
 const overCartNote=co.showCartNote&&!co.showOrderNote?overLongCartNote(form.note):null; // dec31-next136 order-note band, cart note phir bhi had se lamba
 const overTextNote=(id:string)=>overText?.id===id?<p role="alert" className="sv135-long-note" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{overTextMsg} Paisay nahi katay.</p>:null;
 if(items===null)return <div className="card" aria-busy="true">{t('loadingCart')}</div>;
 if(items.length===0)return <>{interrupted&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e',marginBottom:16}}>
   <b>Pichla order adhoora reh gaya tha — cart khaali hai, is ka matlab ye nahi ke order nahi hua.</b>
   <p style={{margin:'8px 0'}}>Dobara order ya dobara payment na karein. Pehle order number + mobile number / email se track karein; order mil jaye to wahi aapka order hai. Na mile aur paisay bhi na katay hon, tab hi naya order karein.</p>
   <Link className="btn small" style={{minHeight:52}} href={`/s/${slug}/track`}>Order track karein</Link></div>}
  <EmptyState kind="cart" title={t('cartEmpty')} action={{label:t('shopNow'),href:`/s/${slug}/shop`}}/></>;
 return <div translate="no" className="grid notranslate" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',alignItems:'start'}}>
  <form className="card" noValidate onKeyDown={blockEnterSubmit} onSubmit={async e=>{e.preventDefault();if(busyRef.current)return;
   // dec31-next121: band button khamosh tha aur label phir bhi order ka
   // wada karta tha (terms/COD-band/delivery-nahi/checkout-band). Button
   // ab tappable hai; rukawat yahin naam se, koi POST nahi.
   const blockedMsg=!checkoutOpen?'Is store par order abhi band hai — order nahi bheja gaya, paisay nahi katay. Kuch dair baad dobara dekhein ya store se rabta karein.'
    :codBlocked?'Is order par Cash on Delivery nahi milegi — upar doosra payment tareeqa chunein, phir order karein. Order nahi bheja gaya, paisay nahi katay.'
    :noDelivery?`Abhi ${form.city||'is city'} par delivery nahi hoti — city ki spelling check karein ya store se pooch lein. Order nahi bheja gaya, paisay nahi katay.`
    :minOrderBlocked?`Is store par kam se kam ${money(conv(minOrderAmount))} ka order hota hai — aur cheezein add karein, phir order karein. Order nahi bheja gaya, paisay nahi katay.`
    :qtyBlocked?'Quantity zyada hai — upar likhi had ke mutabiq quantity kam karein, phir order karein. Order nahi bheja gaya, paisay nahi katay.'
    :priceConsent?'Qeemat badal gayi hai — pehle nayi kul rakam check karke manzoori dein, phir order karein. Order nahi bheja gaya, paisay nahi katay.'
    :(co.termsRequired&&!terms)?'Store ki shartein (terms) abhi manzoor nahi keen — order button ke upar wala tick wala khaana tick karein, phir order karein. Order nahi bheja gaya, paisay nahi katay.':'';
   if(blockedMsg){setPlaceMsg(blockedMsg);if(co.termsRequired&&!terms&&checkoutOpen&&!codBlocked&&!noDelivery)document.getElementById('co-terms')?.focus();return}
   setPlaceMsg('');
   // dec30-next89: spaces/NBSP-only naam/address required pass karke COD
   // order khaali details par bhej deta tha — rider kis ko call kare?
   // dec31-next111: noValidate — pehle khaali/ghalat khaana (phone pehle)
   // Roman mein naam ke saath, browser ke English bubble ki jagah. COD
   // par email khaali chalega; likha ho to theek hona chahiye.
   const blankField=(co.requirePhone||pay==='cod')&&isBlankText(form.phone)?['co-phone','Mobile number khaali hai — apna mobile number likhein (masalan 0300 1234567), rider/store isi par call karega. Paisay nahi katay, order nahi bheja gaya.']
    :!isBlankText(form.phone)&&!shopperPhoneOk(form.phone)?['co-phone','Mobile number theek nahi lag raha — Pakistan ka mobile 03 se shuru, kul 11 digits hota hai (masalan 0300 1234567, yahan 300 1234567 likhein). Number theek karke dobara dabayein. Paisay nahi katay, order nahi bheja gaya.']
    :isBlankText(form.name)?['co-name','Naam khaali hai — apna pura naam likhein, rider/store isi naam se poochhega. Paisay nahi katay, order nahi bheja gaya.']
    :emailRequired&&isBlankText(form.email)?['co-email',pay==='cod'?`Email khaali hai — is cart mein ${emailCartItems.map(i=>i.title).join(', ')} hai, ye email se milti hai is liye email lazmi hai (maslan naam@gmail.com). Paisay nahi katay, order nahi bheja gaya.`:'Email khaali hai — is payment tareeqay ke liye email lazmi hai, receipt isi par aayegi (maslan naam@gmail.com). Paisay nahi katay, order nahi bheja gaya.']
    :!isBlankText(form.email)&&!shopperEmailOk(form.email)?['co-email',emailRequired?'Email theek nahi lag raha — maslan naam@gmail.com likhein, ye cheez/receipt email se milegi. Paisay nahi katay, order nahi bheja gaya.':'Email theek nahi lag raha — maslan naam@gmail.com likhein, ya COD par email khaali chhor dein, tracking mobile number se hogi. Paisay nahi katay, order nahi bheja gaya.']
    :shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'&&isBlankText(form.city)?['co-city','City (shehar) khaali hai — apna shehar likhein taake delivery ho sake. Paisay nahi katay, order nahi bheja gaya.']
    :shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'&&isBlankText(form.address)?['co-address','Address khaali hai — ghar/flat number, gali aur area likhein taake parcel pohanch sake. Paisay nahi katay, order nahi bheja gaya.']
    :addrJoin.overBy>0?['co-address',`Address + landmark mil kar ${addrJoin.joined.length} harf hain — had ${ADDRESS_MAX} hai, ${addrJoin.overBy} harf zyada. Itna lamba bheja to aakhir wala hissa (landmark) kat jayega aur rider ko pura pata nahi milega. Address chhota karein — ghar/gali/area rakhein, baaki tafseel kam kar dein — phir order karein. Paisay nahi katay, order nahi bheja gaya.`]
    :overLong?[overLong.id,`${overLong.label} bohat lamba hai — ${overLong.len} harf likhe hain, had ${overLong.max} hai, ${overLong.len-overLong.max} harf zyada. ${overLong.hint[0].toUpperCase()+overLong.hint.slice(1)} — phir order karein. Paisay nahi katay, order nahi bheja gaya.`]
    :overText?[overText.id,`${overTextMsg} Phir order karein. Paisay nahi katay, order nahi bheja gaya.`]
    :(()=>{const storedNote=co.showCartNote?getCartNote(slug):'';const oc=co.showCartNote?overLongCartNote(storedNote||form.note):null;if(oc&&storedNote&&storedNote!==form.note)setForm(f=>({...f,note:storedNote}));return oc?[co.showOrderNote?'co-note':'co-cart-note',`Cart wala order note bohat lamba hai — ${oc.len} harf likhe hain, had ${CART_NOTE_MAX} hai, ${oc.over} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. Neeche note chhota karein — sirf wohi rakhein jo rider/store ko zaroor parhna hai — phir order karein. Paisay nahi katay, order nahi bheja gaya.`]:null})()??(co.companyField==='required'&&isBlankText(form.company)?['co-company','Company khaali hai — company ka naam likhein. Paisay nahi katay, order nahi bheja gaya.']
    :co.showOrderNote&&co.orderNoteRequired&&isBlankText(getCartNote(slug)||form.note)?['co-note','Order note khaali hai — store ke liye note likhein. Paisay nahi katay, order nahi bheja gaya.']:null);
   if(blankField){setErr(blankField[1]);focusShopperField(blankField[0]);return}
   // dec30-next99: internet pehle se band hai to order gaya hi nahi —
   // pending guard/interrupted wala darr jhoot tha. Kuch bheja nahi,
   // tay hai; internet on karke dobara dabayein.
   if(shopperOffline()){const names=items.map(i=>i.title).filter(Boolean);setNetNote('');
    showErr(`Internet band hai — ${names.length?`"${names[0]}"${names.length>1?` aur baaki ${names.length-1} cheezon`:''} ka `:''}order nahi bheja gaya, paisay nahi katay. Details yahin hain; internet on karke dobara order button dabayein.`);
    offlineErrRef.current=true;return}
   busyRef.current=true; // dec30-next88 tip/landmark Enter = order tha
   const fresh=getCart(slug);
   if(!fresh.length){busyRef.current=false;setItems([]);return}
   if(JSON.stringify(fresh)!==JSON.stringify(items)){busyRef.current=false;setItems(fresh);setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);revealShopperResult('co-consent');setPriceConsent('Cart badal gaya hai — nayi kul rakam check karke manzoori dein, phir order karein.');return}
   setBusy(true);setErr('');
   // Stale guard at submit (not just on entry): price/stock/availability may
   // have changed while this page sat open. Never place an order at a total
   // the shopper did not just see — refresh the cart and ask for review.
   try{const vr=await shopperFetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:fresh.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})},REVALIDATE_TIMEOUT_MS);
    const vd=await vr.json().catch(()=>null);
    if(vr.ok&&vd?.lines&&!(Array.isArray(vd.lines)&&vd.lines.length===fresh.length&&vd.lines.every((l:any,idx:number)=>l&&l.productId===fresh[idx].productId&&(l.variantId||'')===(fresh[idx].variantId||'')&&(l.sellingPlanId||'')===(fresh[idx].sellingPlanId||'')))){setBusy(false);busyRef.current=false;showErr('Taaza qeemat / stock check tay nahi hua — order nahi bheja gaya, paisay nahi katay. Page dobara khol kar kul rakam dekh lein, phir order karein.');return} // dec29-next69 echo
    if(vr.ok&&vd?.lines&&vd.lines.some((l:any)=>revalLine(l)==='corrupt')){setBusy(false);busyRef.current=false;showErr('Taaza qeemat / stock check tay nahi hua — order nahi bheja gaya, paisay nahi katay. Page dobara khol kar kul rakam dekh lein, phir order karein.');return}
    if(vr.ok&&vd?.lines){const next:CartItem[]=[];let changed=false;
     vd.lines.forEach((l:any,idx:number)=>{const line=revalLine(l);if(!line||line==='corrupt'){changed=true;return}
      if(line.price!==fresh[idx].price||line.quantity!==fresh[idx].quantity)changed=true;
      next.push(line)});
     if(changed){if(!setCart(slug,next)){setBusy(false);busyRef.current=false;showErr('Taaza cart is browser mein save nahi ho saka — order nahi bheja gaya, paisay nahi katay. Private/incognito setting band karke page dobara kholein, phir kul rakam dekh kar order karein.');return}setItems(next);setAppliedDisc(null);setAppliedGift(null);setAppliedLoyalty(null);setBusy(false); // dec29-next77: comment ne gift/loyalty clear + setBusy(false) nigal liye thay — qeemat badalne par button hamesha busy, purana gift/loyalty nayi kul mein
      busyRef.current=false;
      const oldSub=fresh.reduce((a,i)=>a+i.price*i.quantity,0),newSub=next.reduce((a,i)=>a+i.price*i.quantity,0);
      revealShopperResult('co-consent');setPriceConsent(next.length?`Order karte waqt qeemat / stock badal gaya. Naya subtotal ${money(conv(newSub))} hai (pehle ${money(conv(oldSub))} tha) — kul rakam neeche dobara check karke manzoori dein, phir order karein.`:'Kuch items ab available nahi hain aur cart se hata diye gaye hain.');
      setErr('');return}}
   }catch{/* offline: server checkout still recomputes and rejects stale lines */}
   // Idempotency key: stable across retries of this exact payload, fresh
   // when cart/email/payment/extras change so a new order is never swallowed.
   // Sig covers every order-shaping field: changing address/note/gift
   // message/delivery option after a failed attempt is a NEW order, not
   // an idempotent replay of the old details.
   // Digest only: the raw signature embeds form (discount/gift codes,
   // phone, address) and must never be parked in localStorage.
   const sig=await sha256Hex(JSON.stringify([items.map(i=>[i.productId,i.variantId||'',i.sellingPlanId||'',i.quantity,i.price]),form,landmark,pay,market?.country||'',exactTotal,tipPercent,tipCustomMinor,giftWrap,giftMessage,shipOpt?.id||'',co.showCartNote?(getCartNote(slug)||form.note):'',appliedLoyalty?.points||0])); // dec29-next66 storage band par typed note gum tha
   if(idemRef.current.sig!==sig)idemRef.current={key:(typeof globalThis.crypto?.randomUUID==='function'?crypto.randomUUID():`ck-${Date.now()}-${Math.random().toString(36).slice(2,12)}`),sig};
   // dec29-next67: guard save fail khamosh tha — reload ke baad naya key,
   // "duplicate nahi banega" wala wada jhoot ho jata tha.
   try{const pv=JSON.stringify({key:idemRef.current.key,sig,at:Date.now()});
    localStorage.setItem(pendingKey,pv);
    if(localStorage.getItem(pendingKey)!==pv)throw new Error('save');
    guardSavedRef.current=true;setGuardSaved(true)}catch{guardSavedRef.current=false;setGuardSaved(false)}
   try{const r=await shopperFetch(`/api/s/${slug}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,name:cleanText(form.name),city:cleanText(form.city),company:cleanText(form.company),province:cleanText(form.province),postalCode:cleanText(form.postalCode),email:cleanText(form.email),address:addrJoin.joined /* dec31-next133 had se zyada upar naam se rukta hai, yahan kaatna nahi */,cartNote:co.showCartNote?cleanText(getCartNote(slug)||form.note):'',idempotencyKey:idemRef.current.key,tipPercent:co.tipEnabled?tipPercent:0,tipCustomMinor:co.tipEnabled&&!tipPercent?tipCustomMinor:0,giftWrap:co.giftWrapEnabled&&giftWrap&&shipLines.length>0,giftMessage:co.giftMessageEnabled&&shipLines.length>0?cleanText(giftMessage):'',discountCodes:form.discountCode.split(',').map((c:string)=>cleanCodePaste(c)).filter(Boolean),giftCardCodes:form.giftCardCode.split(',').map((c:string)=>cleanCodePaste(c)).filter(Boolean),loyaltyPoints:appliedLoyalty?.points||0,shippingOptionId:shipOpt?.id||'',locale,termsAccepted:terms,marketingOptIn:mkt,paymentMethod:pay,marketCountry:market?.country||'',country:market?countryName(market.country):'',items:items.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})},CHECKOUT_TIMEOUT_MS);
   const d=await r.json().catch(()=>({}));
   // dec29-next69: ok lekin na order number, na payment screen — cart
   // khaali karke mare hue confirmation link par bhejna jhoot tha.
   const safeDest=(v:any)=>typeof v==='string'&&(/^(\/(?![/\\]))/.test(v.trim())||/^https:\/\//i.test(v.trim()))?v.trim():'';
   const payAction=d.paymentForm?safeDest(d.paymentForm.action):'';
   const redir=d.redirectUrl?safeDest(d.redirectUrl):'';
   const fieldsOk=!d.paymentForm||(d.paymentForm.fields&&typeof d.paymentForm.fields==='object'&&!Array.isArray(d.paymentForm.fields)&&Object.values(d.paymentForm.fields).every(v=>['string','number','boolean'].includes(typeof v)));
   // dec29-next77: ok:false / javascript: redirect / object number par cart khaali karke mare link par bhej deta tha
   if(r.ok&&(d.ok===false||!(d.paymentForm?payAction&&fieldsOk:d.redirectUrl?redir:typeof d.number==='string'&&d.number.trim()))){busyRef.current=false;setBusy(false);setInterrupted(true);showErr('Order ho gaya ya nahi, ye tay nahi hua — cart aur details yahin hain, dobara order ya dobara payment na karein. Pehle order number + mobile number se track karein ya store se confirm karein; order na mila ho aur paisay bhi na katay hon, tab hi dobara dabayein. Paisay nahi katay.');return}
   if(r.ok&&d.paymentForm){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[],true);const f=document.createElement('form');f.method='POST';f.action=payAction;for(const [k,v] of Object.entries(d.paymentForm.fields||{})){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=String(v);f.appendChild(i)}document.body.appendChild(f);f.submit();return}
   // dec29-next77: 5xx par guard hata kar naya key duplicate order bana sakta tha — guard rehta hai
   if(r.ok&&d.redirectUrl){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[],true);window.location.href=redir;return} if(r.ok){try{localStorage.removeItem(draftKey);localStorage.removeItem(pendingKey)}catch{}setCart(slug,[],true);setCartNote(slug,'');setPlaced(true);await new Promise(r2=>setTimeout(r2,reducedMotion()?0:500));router.push(`/s/${slug}/confirmation?order=${encodeURIComponent(d.number)}${d.proof?`&proof=${encodeURIComponent(d.proof)}`:''}`)}else if(r.status>=500){busyRef.current=false;setBusy(false);setInterrupted(true);showErr('Store ki taraf se masla hai — order ho gaya ya nahi, ye tay nahi hua. Details waisi hi rakh kar dobara wahi button dabayein, wahi order check hoga, duplicate nahi banega. Dobara payment na karein.')}else{try{localStorage.removeItem(pendingKey)}catch{}setInterrupted(false);busyRef.current=false;setBusy(false);showErr((()=>{const fb='Order nahi ho saka — details check karke dobara try karein. Dobara payment na karein jab tak pehla clear na ho.';const m=shopperError(d.error,fb);return m!==fb&&!/paisay|dobara pay|pehle hi ho chuka|already/i.test(m)?m+' Paisay nahi katay.':m})())}}
   catch{busyRef.current=false;setBusy(false);setInterrupted(true);showErr(guardSavedRef.current
    ?'Connection toot gaya — order ho bhi sakta hai aur nahi bhi. Dobara wahi button dabayein: wahi order check hoga, duplicate order nahi banega. Details badal kar naya order na karein jab tak ye clear na ho.'
    :'Connection toot gaya — order ho bhi sakta hai aur nahi bhi. Is browser mein order guard save nahi ho saka, is liye page band ya refresh na karein: yahin dobara wahi button dabayein to wahi order check hoga. Page band ho gaya to dobara order ya payment se pehle order track karein ya store se confirm karein.')}}}>
   <button type="button" className="btn secondary sv-co-summary-jump" style={{width:'100%',justifyContent:'space-between',minHeight:52,margin:'0 0 14px'}}
    onClick={()=>document.getElementById('co-summary')?.scrollIntoView({behavior:'smooth',block:'start'})}>
    <span>Order dekhein · {items.reduce((a,i)=>a+i.quantity,0)} item</span><b><RollingText text={money(exactTotal)}/></b></button>
   <h2 style={{marginTop:0}}>{t('yourDetails')}</h2>
   <p className="muted" style={{marginTop:0}}>Account zaroori nahi — guest checkout hai. {noShip?'Parcel nahi aayega — download / membership email par milegi.':'Details sirf delivery ke liye hain.'}</p>
   {draftNote&&<div className="success" role="status">{draftNote}{' '}
    <button type="button" onClick={clearDraft} style={{background:'none',border:0,color:'inherit',fontWeight:700,textDecoration:'underline',cursor:'pointer',minHeight:52,padding:'0 4px'}}>Clear kar dein</button></div>}
   {draftErr&&<div className="error" role="alert" aria-live="polite" style={{overflowWrap:'anywhere'}}>{draftErr}</div>}{co.checkoutNotice&&<div className="success">{co.checkoutNotice}</div>}{err&&<div className="error" id="co-error" tabIndex={-1} role="alert" aria-live="polite">{err}</div>}{netNote&&<div className="success" role="status" aria-live="polite">{netNote}</div>}
   {interrupted&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>
     <b>Pichla order adhoora reh gaya tha.</b> {guardSaved?'Agar order ho chuka tha to dobara submit karne par wahi order milega — duplicate nahi banega. Pehle details waisi hi rakhein aur order button dabayein; order number mil jaye to track kar lein.':'Is browser mein order guard save nahi ho saka — page band ya refresh na karein, yahin details waisi hi rakh kar order button dabayein to wahi order check hoga. Page band ho gaya to dobara order ya payment se pehle track karein ya store se confirm karein.'}
     <span className="row" style={{gap:8,flexWrap:'wrap',marginTop:8}}>
      <button type="button" className="btn small" style={{minHeight:52}}
       onClick={()=>document.getElementById('co-place-order')?.scrollIntoView({behavior:'smooth',block:'center'})}>Order button par jayein</button>
      <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/track`}>Pehle track karein</Link>
     </span></div>}
   {cartStale&&!priceConsent&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>{cartStale}</div>}
   {priceConsent&&<div className="error" id="co-consent" tabIndex={-1} role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>
     <b>Qeemat badal gayi hai — aapki manzoori chahiye.</b> {priceConsent}
     <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:6}}>
      <button type="button" className="btn small" style={{minHeight:52}} onClick={()=>setPriceConsent('')}>Nayi qeemat manzoor hai</button>
      <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/cart`}>Cart dekhein</Link>
     </div></div>}
   {!checkoutOpen&&<div className="error">{t('checkoutClosed')}</div>}
   <div className="form-grid">
    <div style={{minWidth:0}}><label htmlFor="co-phone">{t('phone')}{co.requirePhone||pay==='cod'?'':` (${t('optional')})`} <span className="muted" style={{fontWeight:400}}>(pehle mobile number — {noShip?'store':isPickup?'store':'rider / store'} isi par call karega{pay==='cod'?', email na ho to yehi pehchan hai':''})</span></label><PhoneInput id="co-phone" name="tel" autoComplete="shipping tel-national" enterKeyHint="next" strictMobile required={co.requirePhone||pay==='cod'} defaultCountry={market?.country||'PK'} value={form.phone} onChange={phone=>setForm({...form,phone})}/>
     {form.phone&&(()=>{const rb=phoneReadback(form.phone);return rb.warn
      ?<p role="alert" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{rb.warn}</p>
      :<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Number check kar lein: <b dir="ltr">{rb.display}</b></p>})()}</div>
    <div><label htmlFor="co-name">{t('name')}</label><input dir="auto" id="co-name" name="name" className="input" required autoComplete="shipping name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Apna pura naam" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div>
    <div><label htmlFor="co-email">{t('email')} <span className="muted" style={{fontWeight:400}}>{emailRequired?(pay==='cod'?'(is cart ke liye zaroori — download / membership / subscription / member-only cheez email se milti hai)':'(order ki update ke liye zaroori)'):'(optional — email nahi hai to khaali chhor dein, tracking mobile number se hogi)'}</span></label><input id="co-email" name="email" className="input" type="email" required={emailRequired} autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder={emailRequired?'name@gmail.com':'name@gmail.com (optional)'} value={form.email} onChange={e=>setForm({...form,email:cleanEmailPaste(e.target.value)})}
     onBlur={e=>{if(abandonedApp&&e.target.value.trim())captureAbandoned(slug,e.target.value.trim(),items)}}/>
     {pay==='cod'&&!emailRequired&&!form.email.trim()&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Email ke baghair order ho jayega — koi farzi email nahi banega. Order number note kar lein; tracking order number + mobile number se hogi, store call/WhatsApp par confirm karega.</p>}
     {emailRequired&&!form.email.trim()&&<p role="alert" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>{pay==='cod'?`Is cart mein ${emailCartItems.map(i=>i.title).join(', ')} hai — is ke liye email lazmi hai, kyunke download / membership / subscription / member-only cheez email se milti hai. Baaki cheezein COD par email ke baghair order ho sakti hain.`:`Is payment tareeqay ke liye email lazmi hai — receipt aur order ki update email par aayegi, farzi email nahi chalega.${codEnabled&&!emailCartItems.length?' Email nahi hai to neeche Cash on Delivery chunein, wahan sirf mobile number chalega.':''}`}</p>}
     {emailTypoFix(form.email)&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>Kya aapka matlab{' '}
      <button type="button" style={{background:'none',border:0,padding:'10px 2px',minHeight:52,color:'#4d7c0f',fontWeight:800,cursor:'pointer',textDecoration:'underline'}}
       onClick={()=>setForm({...form,email:emailTypoFix(form.email)})}>{emailTypoFix(form.email)}</button> tha? Tap karke theek kar lein.</p>}</div>
    <div><label htmlFor="co-city">{t('city')}{(noShip||isPickup)?` (${t('optional')})`:''}</label><input dir="auto" id="co-city" name="city" className="input" list="co-cities" required={shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'} autoComplete="shipping address-level2" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Lahore, Karachi…" value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/>
     <datalist id="co-cities">{PK_CITIES.map(c=><option key={c} value={c}/>)}</datalist></div>
   </div>
   {co.companyField!=='hidden'&&<><label htmlFor="co-company">{t('company')}{co.companyField==='optional'?` (${t('optional')})`:''}</label><input dir="auto" id="co-company" name="organization" className="input" autoComplete="shipping organization" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" required={co.companyField==='required'} value={form.company} onChange={e=>setForm({...form,company:e.target.value})}/></>}
   <label htmlFor="co-address">{t('address')}{(shipOpt?.kind==='pickup'||noShip)?` (${t('optional')})`:''}</label><textarea dir="auto" id="co-address" name="street-address" className="input" rows={2} required={shipOpt?.kind!=='pickup'&&shipOpt?.source!=='none'} autoComplete="shipping street-address" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Ghar / flat no., gali, mohalla, area" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/>
   {!noShip&&!isPickup&&form.address.trim()&&form.address.trim().length<10&&<p role="status" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>Address chhota lag raha hai — ghar/flat number, gali aur area bhi likh dein, warna parcel dhoondna mushkil hoga.</p>}
   <label htmlFor="co-landmark">Qareebi mashhoor jagah / landmark ({t('optional')})</label>
   <input dir="auto" id="co-landmark" name="landmark" className="input sv135-long-input" autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Masalan: masjid, school ya bazaar ke paas" value={landmark} onChange={e=>setLandmark(e.target.value)}/>
   {overTextNote('co-landmark')}
   {addrJoin.overBy>0&&<p role="alert" className="sv133-addr-note" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>Address + landmark mil kar {addrJoin.joined.length} harf hain — had {ADDRESS_MAX} hai, {addrJoin.overBy} harf zyada. Itna lamba bheja to aakhir wala hissa (landmark) kat jayega. Address chhota karein — ghar/gali/area rakhein, baaki tafseel kam kar dein. Paisay nahi katay.</p>}
   <div className="form-grid">
    <div><label htmlFor="co-province">Sooba / Province (optional — zaroori nahi)</label><input dir="auto" id="co-province" name="province" className="input" autoComplete="shipping address-level1" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Masalan: Punjab" value={form.province} onChange={e=>setForm({...form,province:e.target.value})}/></div>
    <div><label htmlFor="co-postal">Postal code (optional — zaroori nahi)</label><input id="co-postal" name="postal-code" className="input" inputMode="numeric" autoComplete="shipping postal-code" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="Masalan: 54000" value={form.postalCode} onChange={e=>setForm({...form,postalCode:latinDigits(e.target.value)})}/></div>
   </div>
   {whatsappNumber&&!noShip&&!isPickup&&<p style={{margin:'8px 0 0',fontSize:14}}>Address samjhana mushkil hai? {/* dec29-next59: pickup par address/pin jhoot */}{' '}
    <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Assalamualaikum, main order kar raha/rahi hoon. Naam: ${form.name||'-'}, Phone: ${form.phone||'-'}, Address: ${form.address||'-'}${landmark?`, Landmark: ${landmark}`:''}, City: ${form.city||'-'}. Location pin bhi bhej raha/rahi hoon.`)}`}
     target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par address + location pin bhej dein</a>
    <span className="muted"> — phir yahan order bhi kar dein, dono mil jayenge.</span></p>}
   {overCartNote&&<><label htmlFor="co-cart-note">Cart wala order note</label><textarea dir="auto" id="co-cart-note" className="input sv136-note-input" rows={3} value={form.note} onChange={e=>{setForm({...form,note:e.target.value});setNoteErr(setCartNote(slug,e.target.value)?'':'Note save nahi ho raha — is order ke saath phir bhi jayega, lekin page band ho gaya to note dobara likhna hoga. Paisay nahi katay.')}}/><p role="alert" className="sv136-note-warn" style={{margin:'6px 0 0',fontSize:14,color:'#b45309',fontWeight:600}}>Cart wala order note bohat lamba hai — {overCartNote.len} harf likhe hain, had {CART_NOTE_MAX} hai, {overCartNote.over} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. Yahan note chhota karein — sirf wohi rakhein jo rider/store ko zaroor parhna hai. Paisay nahi katay.</p>{noteErr&&<div className="error" role="alert" style={{marginTop:8}}>{noteErr}</div>}</>}
   {co.showOrderNote&&<><label htmlFor="co-note">{co.orderNoteLabel}</label><textarea dir="auto" id="co-note" className="input sv135-long-input" rows={2} required={co.orderNoteRequired} value={form.note} onChange={e=>{setForm({...form,note:e.target.value});if(co.showCartNote)setNoteErr(setCartNote(slug,e.target.value)?'':'Note save nahi ho raha — is order ke saath phir bhi jayega, lekin page band ho gaya to note dobara likhna hoga. Paisay nahi katay.')}}/>{overTextNote('co-note')}{noteErr&&<div className="error" role="alert" style={{marginTop:8}}>{noteErr}</div>}</>}
   {(co.allowDiscountCodes||co.allowGiftCards||loyaltyApp)?<details open={!!(form.discountCode||form.giftCardCode||appliedDisc||appliedGift)}
     style={{marginTop:18,border:'1px solid #e7e9df',borderRadius:14,padding:'4px 14px 10px',background:'rgba(255,255,255,.55)'}}>
    <summary style={{cursor:'pointer',fontWeight:700,minHeight:52,display:'flex',alignItems:'center'}}>
     {co.allowDiscountCodes&&co.allowGiftCards?'Code hai? Discount / gift card yahan likhein':co.allowGiftCards?'Code hai? Gift card yahan likhein':co.allowDiscountCodes?'Code hai? Discount code yahan likhein':'Points hai? Yahan lagayein'} <span className="muted" style={{fontWeight:400}}>&nbsp;(optional)</span></summary>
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
       onChange={(e:any)=>{setMarketCountry(e.target.value);let saved=false;try{localStorage.setItem(`storvia-market-${slug}`,e.target.value);saved=localStorage.getItem(`storvia-market-${slug}`)===e.target.value}catch{}setMarketNote(saved?'':'Mulk is page par ho gaya hai, lekin mulk save nahi hua — page dobara khula to purana mulk aa sakta hai, order se pehle mulk phir check kar lein. Paisay nahi katay.');window.dispatchEvent(new CustomEvent('storvia-market',{detail:{country:e.target.value}}))}}>
       {markets.markets.filter((m:any)=>m.active!==false).map((m:any)=>
         <option key={m.country} value={m.country} data-flag={m.country}>{countryName(m.country)} · {m.currency}</option>)}
     </CustomSelect>{marketNote&&<div className="error" role="alert" style={{marginTop:8}}>{marketNote}</div>}</div>}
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
      <button type="button" style={{minHeight:52}} className={!tipPercent&&!tipCustom?'btn small':'btn secondary small'} aria-pressed={!tipPercent&&!tipCustom} onClick={()=>{setTipPercent(0);setTipCustom('');setTipNote('')}}>Tip nahi</button>
      {(co.tipPresets||[]).map((pct:number)=><button key={pct} type="button" style={{minHeight:52}} className={tipPercent===pct?'btn small':'btn secondary small'} aria-pressed={tipPercent===pct} onClick={()=>{setTipPercent(pct);setTipCustom('');setTipNote('')}}>{pct}%</button>)}
      {co.allowCustomTip&&<input aria-label="Apni marzi ki tip rakam" className="input sv132-tip-input" type="text" inputMode="decimal" enterKeyHint="done" placeholder={`Apni rakam (${displayCurrency})`} value={tipCustom} style={{width:150,minHeight:52,maxWidth:'100%',minWidth:0}} onChange={e=>{const t=parseTipPaste(e.target.value);setTipCustom(t.value);setTipPercent(0);setTipNote(t.negative?`Tip minus mein nahi hoti — aap ne -${t.negative} likha tha, tip 0 rakhi hai, paisay nahi katay. Tip deni hai to sirf rakam likhein, maslan 500.`:'')}}/>}
     </div>{tipNote&&<p role="status" className="sv132-tip-note" style={{marginTop:6,fontSize:14,color:'#b45309',fontWeight:600}}>{tipNote}</p>}{tipNow>0&&<p className="muted" style={{marginTop:6}}>Tip: {money(tipNow)}</p>}
     {tipCustom&&(Number(tipCustom)||0)>(market?minorToMajor(discSubMinor,market.currency):discSubMinor/100)&&<p role="status" style={{marginTop:6,fontSize:14,color:'#b45309',fontWeight:600}}>Tip zyada se zyada {money(market?minorToMajor(discSubMinor,market.currency):discSubMinor/100)} ho sakti hai (cheezon ki kul rakam tak) — aap ne {money(Number(tipCustom)||0)} likha hai, tip {money(tipNow)} hi lagegi, is se zyada nahi katega.</p>}</div>}
   {(co.giftWrapEnabled||co.giftMessageEnabled)&&!noShip&&<div style={{marginTop:18,border:'1px solid #e7e9df',borderRadius:14,padding:'12px 14px',background:'rgba(255,255,255,.55)'}}>
     <b>Gift hai kisi ke liye? <span className="muted" style={{fontWeight:400}}>(optional)</span></b>
     {co.giftWrapEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52,flexWrap:'nowrap'}}><input type="checkbox" style={{flex:'none',width:20,height:20}} checked={giftWrap} onChange={e=>setGiftWrap(e.target.checked)}/> Gift wrap (tohfa bandh kar){co.giftWrapFee>0?` — ${money(conv(co.giftWrapFee))} kul rakam mein add hoga`:' — free hai'}</label>}
     {co.giftMessageEnabled&&<><label htmlFor="co-gift-message">Card par kya likhna hai? (optional)</label>
     <textarea dir="auto" id="co-gift-message" className="input sv135-long-input" rows={2} placeholder="Masalan: Janam din mubarak! — Aapki dost" value={giftMessage} onChange={e=>setGiftMessage(e.target.value)}/>
     {overTextNote('co-gift-message')}<p className="muted" style={{margin:'6px 0 0',fontSize:13}}>{giftMessage.length}/300 · Yehi alfaaz card par likhe jayenge, apna naam likhna na bhoolein.</p></>}
   </div>}
   <div style={{marginTop:18}} role="radiogroup" aria-labelledby="co-pay-label"><span id="co-pay-label" style={{display:'block',fontWeight:600,marginBottom:6}}>{t('paymentMethod')}</span>
    {/* Shoppers see only methods they can actually pay with — never the
        full 74-method catalog greyed out with seller-side reasons. */}
    {availability?availability.filter(a=>a.available).map(a=>
      <label key={a.provider} className="row" style={{gap:8,alignItems:'center',minHeight:52,cursor:'pointer'}}>
        <input type="radio" name="pay" checked={pay===a.provider}
          onChange={()=>setPay(a.provider)}/>
        <span>{a.label}{a.provider==='cod'&&codFee>0?` (COD fee ${money(conv(codFee))})`:''}
        <span className="muted" style={{display:'block',fontSize:13}}>{a.provider==='cod'?(noShip?'Paisay store ko dein — store confirm karega, phir download / membership milegi. Pehle kuch nahi dena.':isPickup?'Paisay pickup par store ko dein — pehle kuch nahi dena.':'Paisay parcel milne par rider ko dein — pehle kuch nahi dena.')
         :a.provider==='bank_transfer'?'Apne bank app se transfer karein; store milne par confirm karega.'
         :'Agli screen par card / wallet se pay hoga. Payment pending rahe to dobara pay na karein.'}</span></span></label>)
    :<>{codEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52}}><input type="radio" name="pay" checked={pay==='cod'} onChange={()=>setPay('cod')}/> {t('cashOnDelivery')}{codFee>0?` (COD fee ${money(codFee)})`:''}</label>}
    {bankTransferEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',minHeight:52}}><input type="radio" name="pay" checked={pay==='bank_transfer'} onChange={()=>setPay('bank_transfer')}/> {t('bankTransfer')}</label>}</>}
    {pay==='cod'&&!codBlocked&&<div className="success">{exactTotal>0?<>COD: <b>{money(exactTotal)}</b> cash ready rakhein — {noShip?'store ko dein, store confirm karega':isPickup?'pickup par store ko dein':'rider ko parcel milne par dein'}{noShip?'':'. Khulay paisay hon to asani hogi'}.</>:`Is order par abhi cash nahi dena — kul rakam ${money(0)} hai.`}{preorderBalanceTotal>0&&<> Pre-order ke baaki <b>{money(conv(preorderBalanceTotal))}</b> release par alag dene honge, wo is rakam mein shamil nahi hain.</>}</div>}
    {pay==='cod'&&codInstructions&&exactTotal>0&&!noShip&&!isPickup&&<div className="success" style={{whiteSpace:'pre-line'}}>{codInstructions}</div>} {/* dec29-next59: seller rider-cash hidayat pickup/download/Rs0 par jhoot (confirmation next57 residual) */}
    {minOrderBlocked&&<div className="error" role="alert">Is store par kam se kam {money(conv(minOrderAmount))} ka order hota hai — abhi cheezon ki kul {money(conv(baseTotal))} hai, {money(conv(minOrderAmount-baseTotal))} ki aur cheezein add karein. <Link href={`/s/${slug}/shop`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52}}>Shop par wapas jayein</Link></div>}
    {qtyBlocked&&<div className="error" role="alert">{overPerItem?`Is store par ek cheez zyada se zyada ${maxPerItem} ho sakti hai — "${overPerItem.title}" ${overPerItem.quantity} hai, quantity kam karein.`:`Is store par ek order mein zyada se zyada ${maxItems} cheezein ho sakti hain — abhi ${totalQty} hain, kuch kam karein.`} <Link href={`/s/${slug}/cart`} style={{fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52}}>Cart mein quantity theek karein</Link></div>}
   {codBlocked&&<div className="error">Is order par Cash on Delivery nahi milegi — COD sirf{codMinOrder>0?` ${money(conv(codMinOrder))} ya us se baray order par hai`:''}{codMaxOrder>0?` ${money(conv(codMaxOrder))} tak ke order par hai`:''}. Doosra payment tareeqa chunein.</div>}
    {pay==='bank_transfer'&&bankDetails&&<div className="success" style={{whiteSpace:'pre-line',overflowWrap:'anywhere'}}>{bankDetails}<BankCopy details={bankDetails}/></div>}
   </div>
   {co.marketingOptInEnabled&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:14,minHeight:52,flexWrap:'nowrap'}}><input type="checkbox" style={{flex:'none',width:20,height:20}} checked={mkt} onChange={e=>setMkt(e.target.checked)}/> {co.marketingOptInLabel}</label>}
   {co.termsRequired&&<label className="row" style={{gap:8,alignItems:'center',cursor:'pointer',marginTop:10,minHeight:52,flexWrap:'nowrap'}}><input id="co-terms" type="checkbox" style={{flex:'none',width:20,height:20}} required checked={terms} onChange={e=>setTerms(e.target.checked)}/> {co.termsText}</label>}
   {(form.name||form.phone||form.address)&&<div style={{marginTop:18,border:'1px dashed #cbd5b5',borderRadius:14,padding:'12px 14px',background:'rgba(247,254,231,.6)'}}>
     <b>Order se pehle check kar lein</b>
     <p style={{margin:'8px 0 0',overflowWrap:'anywhere'}}><bdi>{form.name}</bdi>{form.phone&&<> · <b dir="ltr">{phoneReadback(form.phone).display}</b></>}</p>
     <p className="muted" style={{margin:'4px 0 0',overflowWrap:'anywhere'}}><bdi>{[form.address,landmark&&`Landmark: ${landmark}`,form.city].filter(Boolean).join(', ')}</bdi></p>
     <p className="muted" style={{margin:'4px 0 0',overflowWrap:'anywhere'}}>{form.email.trim()?`Email: ${form.email.trim()}`:!emailRequired?'Email nahi diya — tracking mobile number se hogi.':'Email abhi nahi diya — is order ke liye email lazmi hai, upar likh dein.'}</p>
     <p style={{margin:'4px 0 0'}}>{pay==='cod'&&exactTotal>0?<>{noShip?'Store ko dene hain (confirm ke baad download / membership)':isPickup?'Pickup par store ko dene hain':'Rider ko dene hain'}: <b>{money(exactTotal)}</b></>:pay==='cod'?<>Abhi cash nahi dena — kul <b>{money(exactTotal)}</b></>:<>Kul rakam (total): <b>{money(exactTotal)}</b></>}</p>
     <div className="row" style={{gap:8,flexWrap:'wrap',marginTop:6}}>
      {[['co-name','Naam badlein'],['co-phone','Number badlein'],['co-email','Email badlein'],['co-address','Address badlein'],['co-city','City badlein']].map(([id,label])=>
       <button key={id} type="button" className="btn secondary small" style={{minHeight:52}}
        onClick={()=>{const el=document.getElementById(id);el?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>el?.focus(),350)}}>{label}</button>)}
     </div></div>}
   <p className="muted" style={{fontSize:13}}>Order karne par store aapko call / WhatsApp par confirm kar sakta hai.{co.marketingOptInEnabled?(co.marketingOptInDefaultChecked?' Upar wala offers box pehle se tick hai — offers nahi chahiyein to order se pehle untick kar dein.':' Marketing messages sirf tab, jab aap upar wala box khud tick karein.'):''}</p> {/* dec29-next68: box band / pehle se tick ho to "khud tick karein" jhoot tha */}
   {overLong&&<p role="alert" className="sv134-long-note" style={{margin:'0 0 10px',fontSize:14,color:'#b45309',fontWeight:600}}>{overLong.label} bohat lamba hai — {overLong.len} harf likhe hain, had {overLong.max} hai, {overLong.len-overLong.max} harf zyada. {overLong.hint[0].toUpperCase()+overLong.hint.slice(1)}. Paisay nahi katay.</p>}
   {placeMsg&&<div className="error" role="alert" style={{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e',overflowWrap:'anywhere',marginBottom:10}}>{placeMsg}</div>}
   {pay!=='cod'&&!busy&&!placed&&<p id="co-hold-hint" className="muted" style={{fontSize:13,margin:'0 0 8px'}}>Payment wala order hai — button 1 second daba kar rakhein, chhor dein to cancel. Keyboard se Enter bhi chalega.</p>}
   <button id="co-place-order" className="btn sv-place-order sv142-pay" aria-describedby={pay!=='cod'?'co-hold-hint':undefined}
    onPointerDown={holdStart} onPointerUp={holdCancel} onPointerLeave={holdCancel} onPointerCancel={holdCancel}
    onClick={e=>{if(pay!=='cod'&&!reducedMotion()&&e.detail>0&&holdRef.current.pointer&&!holdRef.current.done){e.preventDefault();holdRef.current.pointer=false}}}
    style={{width:'100%',justifyContent:'center',minHeight:58,fontSize:16,...((!!priceConsent||!checkoutOpen||codBlocked||minOrderBlocked||qtyBlocked||noDelivery||(co.termsRequired&&!terms))?{opacity:.55}:{})}} disabled={busy||placed} aria-disabled={!!priceConsent||!checkoutOpen||codBlocked||minOrderBlocked||qtyBlocked||noDelivery||(co.termsRequired&&!terms)}>{holdPct>0&&<span className="sv142-pay-hold" style={{transform:`scaleX(${holdPct})`}} aria-hidden="true"/>}{placed?<><span className="sv142-check" aria-hidden="true">✓</span>Order ho gaya hai</>:busy?<><span className="sv142-spinner" aria-hidden="true"/>{t('placingOrder')}</>:!checkoutOpen?'Order abhi band hai — tap par wajah':codBlocked?'COD is order par nahi milegi — doosra tareeqa chunein':noDelivery?'Is city par delivery nahi hoti — city check karein':minOrderBlocked?`Kam se kam ${money(conv(minOrderAmount))} ka order chahiye`:qtyBlocked?'Pehle quantity kam karein (upar wajah likhi hai)':priceConsent?'Pehle nayi qeemat ki manzoori dein':(co.termsRequired&&!terms)?'Pehle shartein manzoor karein (upar tick karein)':pay==='cod'&&exactTotal===0?'Order kar dein — abhi cash nahi dena':pay==='cod'&&noShip?`Order kar dein — ${money(exactTotal)} store ko dene hain`:pay==='cod'?t('placeOrderPayOnDelivery',{amount:money(exactTotal)}):t('placeOrderAmount',{amount:money(exactTotal)})}</button>
  </form>
  <div className="card" id="co-summary"><h3 style={{marginTop:0}}>{t('yourOrder')}</h3>
   {freeOver!==undefined&&barOver!==undefined&&!isPickup&&shipLines.length>0&&<FreeShippingBar total={discounted} over={conv(barOver)} currency={displayCurrency} accent={accent}/>}
   {items.map((i,idx)=><p key={idx} className="row between" style={{gap:12,flexWrap:'wrap'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''}{i.planLabel?` — ${i.planLabel}`:''} × {i.quantity}{i.preorderBalance?<span style={{display:'block',fontSize:13,color:'#b45309',fontWeight:600}}>{i.sellingPlanId?'Aaj subscription wali qeemat hai — pre-order ke baaki':i.price>0?'Pre-order advance — baaki':'Abhi advance nahi hai — kul'} {money(conv(i.preorderBalance*i.quantity))} release par dene honge</span>:null}</span><b>{money(conv(i.price)*i.quantity)}</b></p>)}
   <hr style={{borderColor:'#f0eef7'}}/><p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('subtotal')}</span><b><bdi>{money(total)}</bdi></b></p>
   {appliedDisc&&(appliedDisc.applied?.length?appliedDisc.applied.filter(a=>a.amount>0).map((a,i)=><p key={i} className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{t('discount')} ({a.code||a.title})</span><b>− {money(conv(a.amount))}</b></p>):appliedDisc.discount>0?<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{t('discount')} ({appliedDisc.code||appliedDisc.title||'automatic'})</span><b>− {money(conv(appliedDisc.discount))}</b></p>:null)}
   {appliedLoyalty&&<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>Loyalty points ({appliedLoyalty.points})</span><b>− {money(loyaltyNow)}</b></p>}
   {appliedGift&&<p className="row between" style={{color:'#65a30d',gap:12,flexWrap:'wrap'}}><span>{(appliedGift.cards?.length||0)>1?`${appliedGift.cards!.length} gift cards`:`${t('giftCard')} (••${appliedGift.code.slice(-4)})`}</span> {/* dec29-next59: kai cards ka kul ek code ke naam par jhoot tha */}<b>− {money(giftNow)}</b></p>}
   {pay==='cod'&&codFee>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{t('codFee')}</span><b>{money(conv(codFee))}</b></p>}
   {tipNow>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{co.tipLabel||'Tip'}{tipPercent?` (${tipPercent}%)`:''}</span><b>{money(tipNow)}</b></p>}
   {wrapNow>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>Gift wrap (tohfa bandhna){' '}
     <button type="button" aria-label="Gift wrap hata dein" onClick={()=>setGiftWrap(false)}
      style={{background:'none',border:0,color:'#b91c1c',fontWeight:700,cursor:'pointer',minHeight:52,padding:'0 6px',textDecoration:'underline'}}>hata dein</button></span><b>{money(wrapNow)}</b></p>}
   {co.giftWrapEnabled&&giftWrap&&!noShip&&wrapNow===0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>Gift wrap (tohfa bandhna)</span><b>{t('free')}</b></p>}
   {shipQuote
    ?<><p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{noShip?'Shipping (parcel nahi hai)':shipQuote.kind==='pickup'?'Pickup':shipQuote.kind==='local'?'Local delivery':t('shipping')}{shipQuote.rateName?` (${shipQuote.rateName})`:''}{shipDiscNow>0&&<span style={{display:'block',fontSize:13,color:'#65a30d',fontWeight:600}}>{shipDiscLabel?`${shipDiscLabel} code se `:''}delivery ke {money(shipDiscNow)} kam ho gaye hain</span>}</span><b>{shipQuote.free||shipNet===0?t('free'):<bdi>{money(shipNet)}</bdi>}</b></p>
      {shipQuote.estimate&&<p className="muted" style={{marginTop:-6}}>{shipQuote.kind==='pickup'?'Pickup ke liye tayyar':t('delivery')}: {shipQuote.estimate}</p>}
      {shipQuote.info&&<p className="muted" style={{marginTop:-6}}>{shipQuote.info}</p>}
      {taxQuote&&taxQuote.tax>0&&<p className="row between" style={{gap:12,flexWrap:'wrap'}}><span>{taxQuote.label} ({taxQuote.rate}%){taxQuote.inclusive?' qeemat mein shamil':''}</span><b>{money(taxQuote.tax)}</b></p>}
      <hr style={{borderColor:'#f0eef7'}}/>
      <p className="row between" style={{gap:12,flexWrap:'wrap',fontSize:17}} aria-live="polite"><span><b>{pay==='cod'&&exactTotal>0&&!noShip?t('totalPayOnDelivery'):t('total')}</b> <span className="muted">(kul rakam)</span></span><b><bdi>{money(exactTotal)}</bdi></b></p>
      {pay==='cod'&&exactTotal>0&&<p className="muted" style={{marginTop:0}}>Yehi rakam {noShip?'store ko':isPickup?'pickup par store ko':'rider ko'} cash deni hai{preorderBalanceTotal>0?<> — pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge</>:' — is se zyada nahi'}.</p>}
      {pay==='cod'&&exactTotal===0&&<p className="muted" style={{marginTop:0}}>Abhi cash nahi dena hai{preorderBalanceTotal>0?<> — pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge</>:''}.</p>}
      {pay!=='cod'&&preorderBalanceTotal>0&&<p className="muted" style={{marginTop:0}}>Pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge.</p>}
      {!form.city.trim()&&shipQuote.kind!=='pickup'&&shipQuote.source!=='none'&&<p className="muted">{t('enterCityForShipping')}</p>}</>
    :<><CheckoutEstimatedTotal payCod={pay==='cod'} currency={displayCurrency} subtotal={total} discount={conv(appliedDisc?.discount||0)} codFee={feeNow} giftApplied={giftNow} loyalty={loyaltyNow} tip={tipNow} giftWrap={wrapNow} taxAdded={taxQuote?.addedToTotal||0}/>{preorderBalanceTotal>0&&<p className="muted">Pre-order ke baaki {money(conv(preorderBalanceTotal))} release par alag dene honge.</p>}</>}
  </div>
 </div>
}
