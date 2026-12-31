'use client';
import {useEffect,useRef,useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {getCart,setCart,phoneReadback,emailTypoFix} from './storefront';
import {mergeWishlistWithAccount,setWishlist,getWishlist,wishSyncedKey} from './wishlist';
import {CustomerReturn} from './customer-return';
import Link from 'next/link';
import styles from './customer-account.module.css';
import {PhoneInput,CountrySelect} from './country-select';
import {currencySymbol} from '@/lib/countries';
import {shopperError,reorderReasonRoman} from '@/lib/shopper-error';
import {addLimitFor} from '@/lib/cart-pool';
import {whatsappChatLink} from '@/lib/whatsapp';
import {latinDigits} from '@/lib/shopper-digits';
import {cleanEmailPaste,cleanOrderNumberPaste,overLongOrderNumber,overLongOrderNumberMsg} from '@/lib/shopper-paste'; // dec31-next145
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98 // dec30-next92 paste nishan (OTP code untouched) // dec30-next87 Urdu digits (OTP untouched)
import '@/app/next133-shopper.css'; // dec31-next133 lamba address+landmark katna naam se
import {isBlankText,cleanText,joinAddressLandmark,ADDRESS_MAX,overLongAccountAddress,overLongProfile,overLongSearch,overLongSearchMsg,ORDER_SEARCH_MAX} from '@/lib/shopper-blank'; // dec31-next149 order talash 80 par khamoshi se kat-ti thi // dec31-next139 save-address landmark katna + label/naam/city generic error
import {shopperPhoneOk,shopperEmailOk,focusShopperField} from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti; dec31-next118 account OTP form bhi (sirf display jaanch, OTP logic waisa hi)
import {shopperOffline} from '@/lib/shopper-offline'; // dec31-next118 band internet par code bheja hi nahi gaya
import {clearShopperPersonalDrafts} from '@/lib/shopper-draft'; // dec30-next102 sign-out/delete par shared-phone residue
import {revealShopperResult} from '@/lib/shopper-result'; // dec30-next91 natija page ke upar, button neeche tha + wahi msg do jagah tha // dec30-next89 spaces-only naam/address save ho jata tha // dec30-next78 raw wa.me number
import {minorToMajor,currencyExponent} from '@/lib/markets'; // dec29-next53: refund minor units, /100 JPY/KWD par ghalat tha
/** Storefront customer account (complete100/087): email-OTP sign-in/register,
 * order history with items/status, loyalty points, editable profile/address. */
type Item={id:string;productId?:string|null;title:string;variant:string;variantOptions?:string[];price:number;quantity:number};
type Wish={productId:string;title:string;price:number;priceRange?:boolean;savedPrice:number;image:string;stock:number;variantId?:string;variantTitle?:string;kind?:string;requiresShipping?:boolean;weightKg?:number;maxQuantity?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null};
type Download={orderItemId:string;orderNumber:string;title:string;fileName:string;downloadsUsed:number;downloadLimit:number;remaining:number|null;expiresAt:string|null;expired:boolean;revoked?:boolean;canDownload:boolean};
type Order={id:string;number:string;status:string;paymentMethod:string;paymentStatus?:string;currency?:string;total:number;discount:number;shipping:number;shippingDiscount?:number;tax?:number;discountCode?:string|null;preorderBalance?:number;preorderReleaseAt?:string|null;createdAt:string;items:Item[];promoDiscount?:number;giftCardAmount?:number;loyaltyDiscount?:number;loyaltyPointsRedeemed?:number;codFee?:number;tip?:number;giftWrap?:boolean;giftWrapFee?:number;taxLabel?:string;taxRate?:number;taxInclusive?:boolean;noShip?:boolean;shippingMethod?:string}; // dec29-next59 pickup truth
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
const payLabel=(o:Order)=>{const m=String(o.paymentMethod||'').toLowerCase();const st=orderState(o);return ['cancelled','refunded','returned','failed','draft'].includes(st)&&m==='cod'?'Cash on Delivery tha — ab cash nahi dena':String(o.paymentStatus||'')==='paid'?'Payment mil gayi hai — dobara na dein':o.noShip&&m==='cod'?'Cash — store ko dene hain':o.shippingMethod==='pickup'&&m==='cod'?'Cash on Delivery (pickup par cash)':PAY_LABEL[m]||String(o.paymentMethod||'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())}; // dec29-next57: band/paid COD par parcel-cash label jhoot tha
// dec29-next49: download/membership-only order par parcel wording jhoot thi.
const statusLabel=(o:Order)=>o.noShip&&orderState(o)==='shipped'?'Bhej diya gaya hai':o.noShip&&orderState(o)==='processing'?'Tayyar ho raha hai':o.noShip&&orderState(o)==='ready_for_pickup'?'Tayyar hai — email check karein':o.shippingMethod==='pickup'&&orderState(o)==='shipped'?'Pickup ke liye tayyar hai':STATUS[orderState(o)]||o.status; // dec29-next57 download; dec29-next59: pickup shipped parcel-raste jhoot tha
const RETURN_KIND:Record<string,string>={return:'Return — cheez wapas',exchange:'Exchange — doosri cheez / size',refund_only:'Sirf refund',cancel_request:'Order cancel'};
const RETURN_STATUS:Record<string,string>={requested:'Request bhej di — store check karega',approved:'Manzoor ho gayi',declined:'Manzoor nahi hui',in_transit:'Parcel wapas ja raha hai',received:'Store ko parcel mil gaya',inspected:'Check ho raha hai',completed:'Mukammal ho gaya',cancelled:'Cancel ho gayi'};
const REFUND_METHOD:Record<string,string>={provider:'Online payment wapas',cod_payout:'COD refund',bank:'Bank transfer',wallet:'JazzCash / EasyPaisa',store_credit:'Store credit',gift_card:'Gift card',manual:'Store khud dega'};
const REFUND_STATUS:Record<string,string>={pending:'abhi baqi hai',processing:'ho raha hai',completed:'mil gaya',paid:'mil gaya',cancelled:'cancel ho gaya',failed:'nahi ho saka — store se pooch lein'};

export function CustomerAccount({slug,storeName:rawStoreName,currency,wishlistEnabled,loyaltyEnabled,whatsappNumber='',codEnabled}:{slug:string;storeName:string;currency:string;wishlistEnabled?:boolean;loyaltyEnabled?:boolean;whatsappNumber?:string;codEnabled?:boolean}){ // dec29-next76: COD band store par sign-in page COD order ka wada karta tha
 const enc=encodeURIComponent(slug);const api=`/api/s/${enc}/account`; // dec30-next86 slug raw api/links tod deta tha (storage keys raw slug par hi)
 const storeName=typeof rawStoreName==='string'&&rawStoreName.trim()?rawStoreName.trim().slice(0,80):'Store';
 const [loading,setLoading]=useState(true);const [loadErr,setLoadErr]=useState('');const [ordersErr,setOrdersErr]=useState('');const ordersSeq=useRef(0);const ordersBusy=useRef(false); // dec30-next78 double-tap append // dec29-next61 load/search fail chup tha
 const [customer,setCustomer]=useState<Customer|null>(null);
 const [orders,setOrders]=useState<Order[]>([]);
 const [stats,setStats]=useState<any>({orders:0,spent:0,points:0});
 const [step,setStep]=useState<'email'|'code'>('email');
 const [email,setEmail]=useState('');const [name,setName]=useState('');const [code,setCode]=useState('');
 const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
 useShopperBfcache(()=>{setBusy(false);setLoading(false)}); // dec30-next98 OTP/save busy atka tha
 const showMsg=(m:string)=>{setMsg(m);if(m)revealShopperResult('acct-msg')}; // dec30-next91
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
 const [deleteText,setDeleteText]=useState('');const [confirmAddr,setConfirmAddr]=useState(''); // dec29-next73 address delete two-step
 const [reordering,setReordering]=useState('');
 const mergedFor=useRef('');const searchReady=useRef(false);
 const [addrForm,setAddrForm]=useState<any>(null);
 const visibleOrders=orders;
 const overOrderSearch=overLongSearch(orderQuery,ORDER_SEARCH_MAX); // dec31-next149
 // Per-order currency: an order keeps the market currency it was placed in
 // (o.currency from the API), even if the store default later differs.
 // Store-currency money() remains for wishlist/stats (current catalog).
 const money=(n:number,cur?:string)=>{const c=typeof cur==='string'&&cur?currencySymbol(cur):(typeof currency==='string'&&currency?currency:'Rs');return /^(rs|pkr)$/i.test(String(c||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${c} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(c)})}`}; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
 // dec29-next76: corrupt account echo (object naam/number, items
 // string, negative kul) poora account page gira deta tha. Sane
 // rows hi lagein; giri hui rows par list adhoori honay ka sach.
 const saneAmt=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const saneStr=(v:any)=>typeof v==='string'?v:'';
 const saneDate=(v:any)=>typeof v==='string'&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'tareekh store se pooch lein'; // dec30-next78 Invalid Date
 const apply=(d:any)=>{
  const cust=d?.customer&&typeof d.customer==='object'?{name:saneStr(d.customer.name).slice(0,80),email:saneStr(d.customer.email).slice(0,160),phone:saneStr(d.customer.phone).slice(0,40),address:saneStr(d.customer.address).slice(0,500),city:saneStr(d.customer.city).slice(0,120) /* dec31-next141: default address sync se 500/120 aata tha, profile 300/80 par kaat kar naam-badalne par wahi kata save ho kar landmark mit jata tha */,points:saneAmt(d.customer.points)?Math.floor(d.customer.points):0}:null;
  const rawOrders=Array.isArray(d?.orders)?d.orders:[];
  const cleanOrders=rawOrders.filter((o:any)=>o&&typeof o.id==='string'&&o.id&&typeof o.number==='string'&&o.number&&saneAmt(o.total)&&Array.isArray(o.items))
   .map((o:any)=>({...o,status:saneStr(o.status),paymentMethod:saneStr(o.paymentMethod),paymentStatus:saneStr(o.paymentStatus),currency:saneStr(o.currency)||undefined,createdAt:saneStr(o.createdAt),discount:saneAmt(o.discount)?o.discount:0,shipping:saneAmt(o.shipping)?o.shipping:0,
    promoDiscount:saneAmt(o.promoDiscount)?o.promoDiscount:0,giftCardAmount:saneAmt(o.giftCardAmount)?o.giftCardAmount:0,loyaltyDiscount:saneAmt(o.loyaltyDiscount)?o.loyaltyDiscount:0,loyaltyPointsRedeemed:saneAmt(o.loyaltyPointsRedeemed)?Math.floor(o.loyaltyPointsRedeemed):0,codFee:saneAmt(o.codFee)?o.codFee:0,tip:saneAmt(o.tip)?o.tip:0,giftWrapFee:saneAmt(o.giftWrapFee)?o.giftWrapFee:0,giftWrap:o.giftWrap===true,tax:saneAmt(o.tax)?o.tax:0,taxLabel:saneStr(o.taxLabel)||undefined,taxRate:saneAmt(o.taxRate)?o.taxRate:0,taxInclusive:o.taxInclusive===true,shippingDiscount:saneAmt(o.shippingDiscount)?o.shippingDiscount:0,discountCode:saneStr(o.discountCode)||undefined,preorderBalance:saneAmt(o.preorderBalance)?o.preorderBalance:0,preorderReleaseAt:saneStr(o.preorderReleaseAt)||null,refundedMinor:saneAmt(o.refundedMinor)?o.refundedMinor:0,noShip:o.noShip===true,shippingMethod:saneStr(o.shippingMethod)||undefined,
    items:o.items.filter((i:any)=>i&&typeof i.title==='string'&&saneAmt(i.price)).map((i:any)=>({...i,id:saneStr(i.id)||i.title,variant:saneStr(i.variant),quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1)))}))}));
  if(cleanOrders.length<rawOrders.length)setOrdersErr('Kuch orders ki maloomat tay nahi hui — neeche wali list adhoori ho sakti hai. Page dobara kholein; order track karna hai to order number + mobile number se ho jayega.');
  const rawWish=Array.isArray(d?.wishlist)?d.wishlist:[];
  const cleanWish=rawWish.filter((w:any)=>w&&typeof w.productId==='string'&&w.productId&&typeof w.title==='string'&&w.title&&saneAmt(w.price))
   .map((w:any)=>({...w,title:w.title.slice(0,160),savedPrice:saneAmt(w.savedPrice)?w.savedPrice:w.price,image:saneStr(w.image),stock:saneAmt(w.stock)?Math.floor(w.stock):0,
    variantId:saneStr(w.variantId)||undefined,variantTitle:saneStr(w.variantTitle).slice(0,80)||undefined,priceRange:w.priceRange===true, // dec30-next86 object variantTitle account 500, priceRange 'false' se-shuru jhoot
    kind:saneStr(w.kind)||undefined,requiresShipping:!(w.requiresShipping===false||w.requiresShipping==='false'),weightKg:saneAmt(w.weightKg)?w.weightKg:0,
    maxQuantity:saneAmt(w.maxQuantity)&&w.maxQuantity>=1?Math.min(99,Math.floor(w.maxQuantity)):undefined,
    preorderReleaseAt:typeof w.preorderReleaseAt==='string'&&Number.isFinite(new Date(w.preorderReleaseAt).getTime())?w.preorderReleaseAt:null,
    preorderDepositPercent:saneAmt(w.preorderDepositPercent)?Math.min(100,w.preorderDepositPercent):null}));
  const cleanDownloads=(Array.isArray(d?.downloads)?d.downloads:[]).filter((x:any)=>x&&typeof x.orderItemId==='string'&&x.orderItemId)
   .map((x:any)=>({...x,fileName:saneStr(x.fileName).slice(0,160)||'File',title:saneStr(x.title).slice(0,160),orderNumber:saneStr(x.orderNumber).slice(0,40),canDownload:x.canDownload===true,expired:x.expired===true,revoked:x.revoked===true,remaining:saneAmt(x.remaining)?Math.floor(x.remaining):null,downloadLimit:saneAmt(x.downloadLimit)?Math.floor(x.downloadLimit):0,expiresAt:typeof x.expiresAt==='string'&&Number.isFinite(new Date(x.expiresAt).getTime())?x.expiresAt:null}));
  const cleanReturns=(Array.isArray(d?.returns)?d.returns:[]).filter((x:any)=>x&&typeof x.number==='string'&&x.number)
   .map((x:any)=>({...x,number:x.number.slice(0,40),orderNumber:saneStr(x.orderNumber).slice(0,40),kind:saneStr(x.kind).slice(0,40),status:saneStr(x.status).slice(0,40),noShip:x.noShip===true,instructions:saneStr(x.instructions).slice(0,400),declineReason:saneStr(x.declineReason).slice(0,400), // dec30-next86 noShip 'false' parcel-nahi jhoot, be-had hidayat/code
    refunds:(Array.isArray(x.refunds)?x.refunds:[]).filter((r:any)=>r&&saneAmt(r.amountMinor)).map((r:any)=>({...r,method:saneStr(r.method).slice(0,40),status:saneStr(r.status).slice(0,40),currency:saneStr(r.currency).slice(0,8)||undefined,storeCreditCode:saneStr(r.storeCreditCode).slice(0,60)||undefined}))}));
  // dec31-next140: save shuda address yahan server hadon se chhota kat
  // jata tha (line 500 ki jagah 300, naam/city 120 ki jagah 80, mulk
  // 80 ki jagah 60) — list mein aakhir ghayab, aur Badlein par wahi
  // kata hua save ho kar asal landmark/naam hamesha ke liye mit jata
  // tha, koi warning nahi. Slice ab server hadon jitni hi hai; had se
  // zyada edit next133/139 naam se rokta hai, khamoshi se kaatta nahi.
  const cleanAddresses=(Array.isArray(d?.addresses)?d.addresses:[]).filter((a:any)=>a&&typeof a.id==='string'&&a.id)
   .map((a:any)=>({...a,label:saneStr(a.label).slice(0,60)||'Address',name:saneStr(a.name).slice(0,120),phone:saneStr(a.phone).slice(0,40),line:saneStr(a.line).slice(0,500),city:saneStr(a.city).slice(0,120),country:saneStr(a.country).slice(0,80),isDefault:a.isDefault===true}));
  const st=d?.stats&&typeof d.stats==='object'?d.stats:{};
  setCustomer(cust);setAddresses(cleanAddresses);setOrders(cleanOrders);
  if(cust)searchReady.current=true; // dec31-next149: pehle sign-in ke baad pehli order-search change (WhatsApp paste) searchReady kha jati thi — fetch jata hi nahi tha, purani list talash ka natija lagti thi
  setStats({orders:saneAmt(st.orders)?Math.floor(st.orders):cleanOrders.length,spent:saneAmt(st.spent)?st.spent:0,points:saneAmt(st.points)?Math.floor(st.points):(cust?.points||0),
   spentByCurrency:Array.isArray(st.spentByCurrency)?st.spentByCurrency.filter((x:any)=>x&&saneAmt(x.amount)&&typeof x.currency==='string'):undefined});
  setWishlistState(cleanWish);setDownloads(cleanDownloads);setReturns(cleanReturns);setReturnOptions(d?.returnOptions);
  if(d?.ordersPage&&saneAmt(d.ordersPage.total))setOrdersPage({page:Math.max(1,Math.floor(Number(d.ordersPage.page)||1)),total:Math.floor(d.ordersPage.total),hasMore:d.ordersPage.hasMore===true});
  if(d?.statusCounts&&typeof d.statusCounts==='object'&&!Array.isArray(d.statusCounts))setStatusCounts(Object.fromEntries(Object.entries(d.statusCounts).filter(([,v])=>saneAmt(v)).map(([k,v])=>[k,Math.floor(v as number)])));
  if(cust)setForm({name:cust.name,phone:cust.phone,address:cust.address,city:cust.city});
  // Merge guest wishlist into the account once per sign-in (C13).
  if(wishlistEnabled&&cust&&cust.email&&mergedFor.current!==cust.email){mergedFor.current=cust.email;
   mergeWishlistWithAccount(slug).then(list=>{if(list)setWishlistState(list)});}};
 useEffect(()=>{if(cooldown<=0)return;const t=setTimeout(()=>setCooldown(c=>c-1),1000);return ()=>clearTimeout(t);},[cooldown]);
 // dec29-next61: sirf 401 guest hai — 404 store-band/429/5xx/network par
 // sign-in form dikhana signed-out ka jhoot tha (signed-in shopper dobara
 // OTP karta). Ab wajah naam se + dobara check, form neeche rehta hai.
 async function loadAccount(){setLoading(true);
  try{const r=await shopperFetch(api);
   if(r.ok){apply(await r.json());setLoadErr('');}
   else if(r.status===401)setLoadErr('');
   else setLoadErr(r.status===404?'Ye store link ab kaam nahi kar raha — account load nahi hua. Link bhejne walay se sahi link maang lein; order track karna hai to order number + mobile number se ho jayega.'
    :r.status===429?'Bohat zyada koshish ho gayi hai — account abhi load nahi hua, is ka matlab sign out nahi hai. Kuch minute ruk kar dobara check karein.'
    :'Store ki taraf se masla hai — account load nahi hua, is ka matlab sign out nahi hai. Thodi dair baad dobara check karein, dobara code mangwane ki zaroorat nahi.');
  }catch{setLoadErr('Internet ka masla hai — account load nahi hua, is ka matlab sign out nahi hai. Dobara check karein, dobara code mangwane ki zaroorat nahi.');}
  finally{setLoading(false);}}
 useEffect(()=>{loadAccount();},[api]); // eslint-disable-line
 async function fetchOrders(page:number,append=false){
  if(overLongSearch(orderQuery,ORDER_SEARCH_MAX))return; // dec31-next149 had se lambi talash server par kat kar chalti thi, ab naam wali warning hi jawab hai
  if(ordersBusy.current)return;ordersBusy.current=true; // dec30-next78
  // dec29-next61: fail chup tha — purani list naye search ka natija lagti
  // thi, "aur orders" button murda. Slow purana jawab naye ko bhi
  // overwrite kar sakta tha; seq guard + wajah naam se.
  const seq=++ordersSeq.current;
  const qs=new URLSearchParams({page:String(page),q:orderQuery.trim(),status:orderStatus});
  try{const r=await shopperFetch(`${api}?${qs}`);
   if(seq!==ordersSeq.current)return;
   if(!r.ok){setOrdersErr(r.status===401?'Sign in khatam ho gaya lagta hai — orders ki list taaza nahi hui, neeche purani list hai. Page dobara khol kar sign in karein.'
     :r.status===429?'Bohat zyada koshish ho gayi hai — orders ki list taaza nahi hui, neeche purani list hai. Kuch minute ruk kar dobara try karein.'
     :'Orders ki list load nahi hui — neeche purani list hai, ye taaza nahi hai. Dobara try karein.');return;}
   const d=await r.json();if(seq!==ordersSeq.current)return;
   setOrdersErr('');
   const rawPage=Array.isArray(d.orders)?d.orders:[]; // dec29-next76: corrupt search echo crash/adhoori list chup thi
   const cleanPage=rawPage.filter((o:any)=>o&&typeof o.id==='string'&&o.id&&typeof o.number==='string'&&o.number&&saneAmt(o.total)&&Array.isArray(o.items))
    .map((o:any)=>({...o,status:saneStr(o.status),paymentMethod:saneStr(o.paymentMethod),paymentStatus:saneStr(o.paymentStatus),currency:saneStr(o.currency)||undefined,createdAt:saneStr(o.createdAt),discount:saneAmt(o.discount)?o.discount:0,shipping:saneAmt(o.shipping)?o.shipping:0,promoDiscount:saneAmt(o.promoDiscount)?o.promoDiscount:0,giftCardAmount:saneAmt(o.giftCardAmount)?o.giftCardAmount:0,loyaltyDiscount:saneAmt(o.loyaltyDiscount)?o.loyaltyDiscount:0,codFee:saneAmt(o.codFee)?o.codFee:0,tip:saneAmt(o.tip)?o.tip:0,tax:saneAmt(o.tax)?o.tax:0,shippingDiscount:saneAmt(o.shippingDiscount)?o.shippingDiscount:0,refundedMinor:saneAmt(o.refundedMinor)?o.refundedMinor:0,noShip:o.noShip===true,shippingMethod:saneStr(o.shippingMethod)||undefined,
     items:o.items.filter((i:any)=>i&&typeof i.title==='string'&&saneAmt(i.price)).map((i:any)=>({...i,id:saneStr(i.id)||i.title,variant:saneStr(i.variant),quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1)))}))})); // dec30-next78 corrupt search row
   if(cleanPage.length<rawPage.length||cleanPage.some((o:any,ix:number)=>o.items.length!==(rawPage[ix]?.items?.length??o.items.length)))setOrdersErr('Kuch orders ki maloomat tay nahi hui — list adhoori ho sakti hai. Dobara try karein.');
   setOrders(prev=>{if(!append)return cleanPage;const seen=new Set(prev.map(o=>o.id));return [...prev,...cleanPage.filter((o:any)=>!seen.has(o.id))]}); // dec30-next78 duplicate append
   if(d.ordersPage&&saneAmt(d.ordersPage.total))setOrdersPage({page:Math.max(1,Math.floor(Number(d.ordersPage.page)||1)),total:Math.floor(d.ordersPage.total),hasMore:d.ordersPage.hasMore===true});
  }catch{if(seq===ordersSeq.current)setOrdersErr('Internet ka masla hai — orders ki list taaza nahi hui, neeche purani list hai. Dobara try karein.');}finally{ordersBusy.current=false}}
 // Server-side search/filter so orders beyond the first page are findable.
 useEffect(()=>{if(!customer)return;
  if(!searchReady.current){searchReady.current=true;return;}
  if(overLongSearch(orderQuery,ORDER_SEARCH_MAX))return; // dec31-next149
  const t=setTimeout(()=>fetchOrders(1),350);return ()=>clearTimeout(t);
 },[orderQuery,orderStatus]); // eslint-disable-line
 async function post(body:any){
  setBusy(true);setMsg('');
  try{const r=await (body?.action==='request-otp'||body?.action==='verify'?fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}):shopperFetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})); // dec30-next90 OTP untouched, baaki latak sakta tha
   const d=await r.json().catch(()=>({}));
   if(!r.ok){showMsg(shopperError(d.error,'Kuch masla ho gaya — dobara try karein. Likhi hui details yahin hain.'));return null;}
   // dec30-next78: ok:false echo kamyabi ban jata tha (link/address/logout)
   if(d?.ok===false&&body?.action!=='request-otp'&&body?.action!=='verify'){showMsg(shopperError(d.error,'Ye tabdeeli tay nahi hui — save nahi hua lagta hai, paisay nahi katay. Dobara try karein, likhi hui details yahin hain.'));return null;}
   return d;
  }catch{showMsg(body?.action==='delete-account'?'Connection toot gaya — account delete ho bhi sakta hai aur nahi bhi. Page dobara kholein: sign in na ho to delete ho gaya hai, dobara delete na karein.'
    :body?.action==='link-order'?'Connection toot gaya — order account mein jud bhi sakta hai aur nahi bhi. Pehle order list dobara check karein, phir zaroorat ho to dobara jodein.'
    :body?.action==='address-delete'?'Connection toot gaya — address hat bhi sakta hai aur nahi bhi. Page dobara khol kar list check karein.'
    :body?.action==='address-default'?'Connection toot gaya — ye address default ban bhi sakta hai aur nahi bhi. Page dobara khol kar list check karein.'
    :String(body?.action||'').startsWith('address')?'Connection toot gaya — address save ho bhi sakta hai aur nahi bhi. Page dobara khol kar list check karein, dobara save karne se duplicate ban sakta hai.'
    :body?.action==='logout'?'Connection toot gaya — sign out ho bhi sakta hai aur nahi bhi. Shared phone hai to page dobara khol kar check karein ke account band hai.'
    :body?.action==='reorder'?'Internet ka masla hai — cart mein kuch nahi dala gaya. Dobara try karein.'
    :'Internet ka masla hai — dobara try karein. Aapki likhi hui details yahin hain, dobara likhna nahi parega.');return null;}finally{setBusy(false);}
 }
 async function requestOtp(e:{preventDefault():void}){e.preventDefault();
  // dec31-next118: khaali/ghalat email par browser ka English bubble
  // submit rok deta tha, Roman wajah kabhi aati hi nahi thi. Jaanch
  // sirf wahi jo native required/type=email karta tha.
  if(isBlankText(email)){showMsg('Email khaali hai — apna email likhein, code usi par aayega. Code nahi bheja gaya.');focusShopperField('acct-email');return}
  if(!shopperEmailOk(email)){showMsg('Email theek nahi lag raha — maslan naam@gmail.com likhein. Code nahi bheja gaya.');focusShopperField('acct-email');return}
  if(shopperOffline()){showMsg('Internet band hai — code bheja hi nahi gaya. Internet on karke dobara Email par code bhejein dabayein.');return}
  const d=await post({action:'request-otp',email});if(!d)return;
  // Resend re-sends the same code while valid; 30s anti-bomb gap (lib/auth).
  setStep('code');setCooldown(Math.max(1,Math.ceil(d.retryAfterSeconds||30)));
  setMsg(d.devOtp?`Dev code: ${d.devOtp}`:(d.cooldown?'Code pehle hi bheja gaya tha aur abhi bhi chalta hai — wahi code likhein, naya nahi aayega.':'Email par 6-digit code bhej diya hai. 10 minute mein khatam ho jayega — spam / promotions folder bhi check kar lein.'));}
 async function verify(e:React.FormEvent){e.preventDefault();
  // dec31-next118: adhoora code pattern bubble par rukta tha (English).
  if(code.length!==6){showMsg(`Code ${code.length} digits ka likha hai — email par aaya poora 6-digit code likhein. Sign in nahi hua, code wahi chalega.`);focusShopperField('acct-code');return}
  if(shopperOffline()){showMsg('Internet band hai — code check hi nahi hua, sign in nahi hua. Internet on karke wahi code dobara likh kar Sign in dabayein.');return}
  const d=await post({action:'verify',email,code,name:name||undefined});if(d)apply(d);}
 async function addressAction(body:any){const d=await post(body);if(d){apply(d);setAddrForm(null);showMsg(body.action==='address-delete'?'Address hata diya hai — ab ye checkout par nahi aayega.':body.action==='address-default'?'Ye address default ho gaya hai — checkout par yehi pehle aayega.':'Address save ho gaya hai — checkout par khud aa jayega.');}} // dec29-next68: delete/default par bhi "save ho gaya" jhoot tha
 async function logout(){const d=await post({action:'logout'});if(!d){showMsg('Sign out tay nahi hua — account abhi khula dikh raha hai. Page dobara khol kar check karein aur dobara try karein; shared phone hai to sirf page band karne par bharosa na karein.');return}try{localStorage.removeItem(wishSyncedKey(slug))}catch{} // dec29-next65/68: logout fail par signed-out screen jhoot thi, session zinda tha
  // dec30-next102: sign out ka matlab agla banda — naam/number/address
  // wala draft is phone par na rahe. Cart ki cheezein reh jati hain.
  const cleared=clearShopperPersonalDrafts(slug);
  mergedFor.current='';searchReady.current=false;setCustomer(null);setOrders([]);setAddresses([]);setWishlistState([]);setDownloads([]);setReturns([]);setStep('email');setCode('');setEmail('');setName('');setForm({name:'',phone:'',address:'',city:''});setLinkForm({number:'',phone:''});setDeleteText('');setOrderQuery('');
  showMsg(cleared?'Sign out ho gaya hai — is phone par saved naam, number aur address saaf kar diya hai. Cart ki cheezein reh gayi hain.':'Sign out ho gaya hai, lekin is phone par saved naam/address saaf nahi ho saka — shared phone hai to browser ki site data saaf kar dein. Cart ki cheezein reh gayi hain.');}
 async function reorder(o:Order){setReordering(o.id);setMsg('');
  let d=await post({action:'reorder',orderId:o.id});setReordering('');
  if(!d)return;
  const cleanLines=(Array.isArray(d.lines)?d.lines:[]).filter((l:any)=>l&&typeof l.productId==='string'&&l.productId&&typeof l.title==='string'&&l.title&&typeof l.price==='number'&&Number.isFinite(l.price)&&l.price>=0&&Number.isInteger(l.quantity)&&l.quantity>=1&&l.quantity<=99)
   .map((l:any)=>({...l,variantId:typeof l.variantId==='string'?l.variantId:undefined,variant:typeof l.variant==='string'?l.variant:'',image:typeof l.image==='string'?l.image:'',maxQuantity:Number.isInteger(l.maxQuantity)&&l.maxQuantity>=1?Math.min(99,l.maxQuantity):undefined,preorderBalance:typeof l.preorderBalance==='number'&&Number.isFinite(l.preorderBalance)&&l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:typeof l.preorderReleaseAt==='string'?l.preorderReleaseAt:undefined,kind:typeof l.kind==='string'?l.kind:undefined,weightKg:typeof l.weightKg==='number'&&Number.isFinite(l.weightKg)&&l.weightKg>=0?l.weightKg:0,requiresShipping:l.requiresShipping!==false,capped:l.capped===true})); // dec30-next78 quantity/max/preorder zeher
  d={...d,skipped:(Array.isArray(d.skipped)?d.skipped:[]).map((x:any)=>({title:typeof x?.title==='string'&&x.title?x.title:'Kuch cheezein',reason:typeof x?.reason==='string'?x.reason:'unavailable'}))};
  if(cleanLines.length!==(Array.isArray(d.lines)?d.lines.length:0))d={...d,lines:cleanLines,skipped:[...(Array.isArray(d.skipped)?d.skipped:[]),{title:'Kuch cheezein',reason:'unavailable'}]};
  if(!d.lines?.length){showMsg(`Order #${o.number} ki koi cheez dobara nahi mil sakti${d.skipped?.length?`: ${d.skipped.map((x:any)=>`${x.title} (${reorderReasonRoman(x.reason)})`).join(', ')}`:''} — stock khatam ho sakta hai.`);return;}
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
  if(!setCart(slug,cart)){showMsg(`Order #${o.number} ki cheezein cart mein save nahi ho sakin — is browser mein cart save nahi ho rahi, private/incognito setting band karke dobara try karein. Paisay nahi katay.`);return} // dec29-next65
  const cappedLines=d.lines.filter((l:any)=>l.capped).length+cappedMerge;
  showMsg(`Order #${o.number} ke ${addedQty} item cart mein dal diye hain${cappedLines?`. Kuch cheezon ki quantity stock ke mutabiq kam rakhi hai — cart mein check kar lein`:''}${d.skipped?.length?`. Ye nahi mile: ${d.skipped.map((x:any)=>`${x.title} (${reorderReasonRoman(x.reason)})`).join(', ')}`:''}. Qeemat checkout par dobara check ho jayegi.`);}
 function wishMove(w:Wish){
  // dec31-next120: account wishlist ka sold-out button khamosh disabled
  // tha (next119 ne wishlist page theek kiya, account wali copy reh gayi).
  if(w.stock<=0){showMsg(`"${w.title}" sold out hai (stock khatam) — cart mein nahi dala gaya, wishlist mein rakha hai. Stock wapas aaye to yahin se cart mein dal sakte hain. Paisay nahi katay.`);return}
  const cart=getCart(slug);
  const cap=w.maxQuantity&&w.maxQuantity>=1?Math.min(99,w.maxQuantity):99;
  // dec28-next38: one-time line only + shared pool (see reorder).
  const f=cart.find(c=>c.productId===w.productId&&(c.variantId||'')===(w.variantId||'')&&!c.sellingPlanId);
  const otherQty=cart.filter(c=>c!==f&&c.productId===w.productId&&(c.variantId||'')===(w.variantId||'')).reduce((a,c)=>a+c.quantity,0);
  const limit=addLimitFor(cart,f,cap,w.kind==='bundle'?null:w.productId+':'+(w.variantId||''),otherQty); // dec28-next39
  // dec28-next29: cap + kind/shipping/weight truth (was merge-to-99 and
  // digital lines entered the cart as delivery items).
  if(limit<=0||(f&&f.quantity>=limit)){showMsg(`Cart mein pehle se hi "${w.title}" ka sara stock (${cap}) hai${otherQty?' — bundle/subscription wali cheez bhi ek hi stock se aati hai':''} — aur nahi daala gaya. Wishlist mein rakha hai.`);return}
  const pct=w.preorderReleaseAt&&new Date(w.preorderReleaseAt)>new Date()&&w.preorderDepositPercent!=null&&w.preorderDepositPercent>=0?Math.min(100,w.preorderDepositPercent):null; // dec29-next59 negative=full-now
  const adv=pct==null?w.price:Math.round(w.price*pct)/100;
  const line={productId:w.productId,variantId:w.variantId||undefined,title:w.title,variant:w.variantTitle||'',price:adv,preorderBalance:pct!=null&&w.price>adv?Math.round((w.price-adv)*100)/100:undefined,preorderReleaseAt:pct!=null?String(w.preorderReleaseAt):undefined,image:w.image,quantity:1,maxQuantity:cap,kind:w.kind,weightKg:w.weightKg||0,requiresShipping:w.requiresShipping!==false};
  if(f){f.quantity=Math.min(limit,f.quantity+1);Object.assign(f,line,{quantity:f.quantity})}
  else cart.push(line);
  if(!setCart(slug,cart)){showMsg(`"${w.title}" cart mein save nahi ho saka — is browser mein cart save nahi ho rahi, private/incognito setting band karke dobara try karein. Wishlist mein rakha hai, paisay nahi katay.`);return} // dec29-next65
  if(!setWishlist(slug,getWishlist(slug).filter(i=>!(i.id===w.productId&&(i.variantId||'')===(w.variantId||''))))){showMsg(`"${w.title}" cart mein dal diya hai, lekin wishlist se hatana save nahi hua — dobara khulne par wishlist mein bhi dikh sakta hai. Paisay nahi katay.`);return}
  setWishlistState(prev=>prev.filter(i=>!(i.productId===w.productId&&(i.variantId||'')===(w.variantId||''))));
  showMsg(`"${w.title}" cart mein dal diya hai.`);}
 function wishRemove(w:Wish){if(!setWishlist(slug,getWishlist(slug).filter(i=>!(i.id===w.productId&&(i.variantId||'')===(w.variantId||''))))){showMsg(`"${w.title}" wishlist se nahi hat saka — is browser mein wishlist save nahi ho rahi, private/incognito setting band karke dobara try karein. Paisay nahi katay.`);return} // dec29-next65
  setWishlistState(prev=>prev.filter(i=>!(i.productId===w.productId&&(i.variantId||'')===(w.variantId||''))));}
 async function deleteAccount(e:React.FormEvent){e.preventDefault();
  // dec31-next120: DELETE adhoora/ghalat ho to button khamosh disabled
  // tha — tap par wajah nahi milti thi ke account q nahi delete hua.
  if(deleteText.trim().toUpperCase()!=='DELETE'){showMsg(deleteText.trim()
    ?`Account delete nahi hua — "${deleteText.trim()}" likha hai, poora DELETE nahi likha. Theek DELETE likh kar phir dabayein; account waisa hi khula hai, paisay nahi katay.`
    :'Account delete nahi hua — pehle khaanay mein poora DELETE likhein, phir button dabayein. Account waisa hi khula hai, paisay nahi katay.');
   focusShopperField('acct-delete-confirm');return}
  if(!customer)return; // dec31-next112: mobile keyboard Delete/delete likhta tha, button hamesha band
  const d=await post({action:'delete-account',confirm:'DELETE',email:customer.email});
  if(d?.deleted){try{localStorage.removeItem(wishSyncedKey(slug))}catch{} mergedFor.current=''; // dec29-next73: ye bhi comment mein phansa tha
   // dec30-next102: delete ke baad bhi checkout draft purana naam/pata
   // wapas la deta tha — "details mit gayi" jhoot tha. Phone bhi saaf.
   const cleared=clearShopperPersonalDrafts(slug);
   setCustomer(null);setOrders([]);setAddresses([]);setWishlistState([]);setDownloads([]);setReturns([]);setStep('email');setDeleteText('');setEmail('');setName('');setCode('');setForm({name:'',phone:'',address:'',city:''});setLinkForm({number:'',phone:''});setOrderQuery('');
   showMsg(cleared?'Aapka account aur personal details delete ho gayi hain, aur is phone par saved naam/address bhi saaf kar diya hai. Purane orders se naam/pata hata diya gaya hai.':'Aapka account delete ho gaya hai, lekin is phone par saved naam/address saaf nahi ho saka — shared phone hai to browser ki site data saaf kar dein. Purane orders se naam/pata hata diya gaya hai.');}
  else if(d)showMsg('Account delete tay nahi hua — account abhi khula hai, delete ho bhi sakta hai aur nahi bhi. Page dobara khol kar check karein; sign in na ho to delete ho gaya hai, dobara delete na karein.');} // dec30-next78 khamosh nakami
 async function saveProfile(e:React.FormEvent){e.preventDefault();
  // dec31-next120: koi tabdeeli na ho to save button khamosh disabled
  // tha — shopper samajhta tha save kaam hi nahi kar raha.
  if(!dirty){showMsg('Profile mein koi tabdeeli nahi hui — jo maloomat save hai wahi hai, kuch save karne ko nahi hai. Naam, number ya address badlein to phir Profile save karein dabayein. Paisay nahi katay.');return}
  if(isBlankText(form.name)){showMsg('Naam khaali hai — apna pura naam likh kar save karein, purani maloomat waisi hi hai. Paisay nahi katay.');focusShopperField('acct-profile-name');return}
  const overProfile=overLongProfile(form); // dec31-next141: lamba paste generic error mein phansta tha
  if(overProfile){showMsg(`Profile save nahi hua — ${overProfile.label} ${overProfile.max} harf se zyada hai (${overProfile.len} harf likhe hain). ${overProfile.hint[0].toUpperCase()+overProfile.hint.slice(1)}, phir dobara save karein. Purani maloomat waisi hi hai, paisay nahi katay.`);focusShopperField(overProfile.id);return}
  setBusy(true);setMsg('');
  try{const r=await shopperFetch(api,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,name:cleanText(form.name),address:cleanText(form.address),city:cleanText(form.city)})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok||d?.ok===false)showMsg(shopperError(d.error,'Save nahi ho saka — dobara try karein. Likhi hui details yahin hain.'));
   else if(d.customer&&typeof d.customer.name==='string'&&typeof d.customer.email==='string'&&d.customer.email){const cust={name:d.customer.name,email:d.customer.email,phone:saneStr(d.customer.phone),address:saneStr(d.customer.address),city:saneStr(d.customer.city),points:saneAmt(d.customer.points)?Math.floor(d.customer.points):(customer?.points||0)};setCustomer(cust);setForm({name:cust.name,phone:cust.phone,address:cust.address,city:cust.city});showMsg('Profile save ho gaya hai.');}
   else showMsg('Profile save tay nahi hua — purani maloomat hi dikha rahe hain, likha hua yahin hai. Page dobara khol kar check karein, phir dobara save karein. Paisay nahi katay.'); // dec30-next78 corrupt echo sign-out jhoot tha
  }catch{showMsg('Connection toot gaya — profile save ho bhi sakta hai aur nahi bhi. Page dobara khol kar check karein; likha hua yahin hai, dobara save karne se nuqsan nahi.');}finally{setBusy(false);}}

 if(loading)return <div className={`${styles.card} ${styles.loading} sv-account`} role="status" aria-label="Account load ho raha hai"><div className={styles.skeleton}><div className={styles.bar}/><div className={`${styles.bar} ${styles.barShort}`}/></div><p className="muted">Account load ho raha hai…</p></div>;

 if(!customer)return <div translate="no" className={`${styles.card} ${styles.auth} sv-account notranslate`}>
  <h1 style={{marginTop:0}}>Mera account <span className="muted" style={{fontSize:16,fontWeight:600,whiteSpace:'nowrap'}}>(My account)</span></h1>
  <p className="muted">{storeName} mein email par aaye code se sign in karein — password nahi hai. Pehli baar hai? Isi se account ban jayega.</p>
  {loadErr&&<div className="error" role="alert" style={{marginBottom:12}}>{loadErr}{' '}
   <button type="button" className="btn secondary small" style={{minHeight:52}} onClick={loadAccount}>Dobara check karein</button></div>}
  {step==='email'
   ? <form onSubmit={requestOtp} noValidate style={{display:'grid',gap:12}}>
      <label htmlFor="acct-email" style={{fontWeight:700}}>Email</label>
      <input id="acct-email" name="email" className="input" type="email" required placeholder="you@example.com" value={email} onChange={e=>setEmail(cleanEmailPaste(e.target.value))} autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go"/>
      {emailTypoFix(email)&&<p role="status" style={{margin:0,fontSize:14}}>Kya aapka matlab <button type="button" style={{background:'none',border:0,padding:'10px 2px',minHeight:52,color:'#4d7c0f',fontWeight:800,cursor:'pointer',textDecoration:'underline'}} onClick={()=>setEmail(emailTypoFix(email))}>{emailTypoFix(email)}</button> tha?</p>}
      <button className="btn" style={{minHeight:56,fontSize:16}} disabled={busy}>{busy?'Code bhej rahe hain…':'Email par code bhejein'}</button>
      <p className="muted" style={{margin:0,fontSize:14}}>{codEnabled===false?'Account sirf email se banta hai. Is store par COD nahi hai — payment bank / online hogi aur order ke liye email chahiye hoga. Tracking order number + mobile number se hogi.':'Account sirf email se banta hai. Email nahi hai? Aam cheezon ka COD order email ke baghair ho sakta hai (download / membership / subscription ke liye email chahiye hoga), aur tracking order number + mobile number se hogi — account zaroori nahi.'}</p>
      <p className="muted" style={{margin:0,fontSize:14}}>WhatsApp par account code abhi nahi aata — email wala code hi chalega, WhatsApp par code ka intezar na karein.</p>
      <div style={{borderTop:'1px solid #f0eef7',paddingTop:12,display:'grid',gap:10}}>
       <b>Email nahi hai? Account ke baghair bhi ho jayega:</b>
       <Link className="btn secondary" style={{minHeight:52,justifyContent:'center'}} href={`/s/${enc}/track`}>Order track karein — order number + mobile number</Link>
       <Link className="btn secondary" style={{minHeight:52,justifyContent:'center'}} href={`/s/${enc}/shop`}>{codEnabled===false?'Shopping karein — is store par COD nahi hai, payment bank / online hogi aur email chahiye hoga':'Shopping karein — aam cheezon par COD email ke baghair (download / membership / subscription ke liye email chahiye hoga)'}</Link>
      </div>
     </form>
   : <form onSubmit={verify} noValidate style={{display:'grid',gap:12}}>
      <p className="muted" style={{margin:0}}>Code is email par bheja hai: <b style={{overflowWrap:'anywhere'}}>{email}</b></p>
      <label htmlFor="acct-code" style={{fontWeight:700}}>Email par aaya 6-digit code</label>
      <input id="acct-code" className="input otp-input" inputMode="numeric" enterKeyHint="done" maxLength={6} pattern="[0-9]{6}" title="Email par aaya 6-digit code likhein" aria-label="Email par aaya 6-digit code" autoFocus required placeholder="6-digit code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} autoComplete="one-time-code"/>
      <label htmlFor="acct-name" style={{fontWeight:700}}>Naam <span className="muted" style={{fontWeight:400}}>(sirf naye customer ke liye)</span></label>
      <input dir="auto" id="acct-name" name="name" className="input" placeholder="Apna naam" value={name} onChange={e=>setName(e.target.value)} autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done"/>
      <button className="btn" style={{minHeight:56,fontSize:16}} disabled={busy}>{busy?'Check ho raha hai…':'Sign in karein'}</button>
      <button type="button" className={`btn ${styles.ghost}`} onClick={()=>{setStep('email');setCode('');setCooldown(0);}}>Doosra email use karein</button>
      <button type="button" className={`btn ${styles.ghost}`} disabled={busy||cooldown>0} onClick={requestOtp}>{cooldown>0?`Wohi code dobara: ${cooldown>60?`${Math.floor(cooldown/60)}:${String(cooldown%60).padStart(2,'0')}`:`${cooldown}s`} baad`:'Code dobara bhejein (wahi code aayega)'}</button>
      <p className="muted" style={{margin:0,fontSize:14}}>Code nahi aaya? Email ki spelling check karein, spam / promotions dekhein, phir resend karein — 10 minute tak wahi code chalta hai. Code kisi ko na batayein, store bhi kabhi nahi maangega.
      {whatsappChatLink(whatsappNumber,`Assalamualaikum, account ka code email par nahi aa raha. Mera email: ${email||'-'}`)&&<> Phir bhi na aaye to <a href={whatsappChatLink(whatsappNumber,`Assalamualaikum, account ka code email par nahi aa raha. Mera email: ${email||'-'}`)!} target="_blank" rel="noreferrer" style={{fontWeight:800,color:'#15803d',display:'inline-flex',alignItems:'center',minHeight:52}}>WhatsApp par store se pooch lein</a> (code wahan bhi na bhejein).</>}
      {' '}Order dekhna hai aur account nahi khul raha? <Link href={`/s/${enc}/track`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Order number + mobile se track kar lein</Link> — account zaroori nahi.</p>
     </form>}
  {msg&&<p id="acct-msg" tabIndex={-1} role="status" aria-live="polite" style={{marginBottom:0}}>{msg}</p>}
  <p className="muted" style={{marginBottom:0}}>Sirf ek order dekhna hai? <Link href={`/s/${enc}/track`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Yahan track karein</Link>.</p>
 </div>;

 const overAddr=addrForm?overLongAccountAddress(addrForm):null; // dec31-next139 live naam-wali warning
 const dirty=form.name!==(customer.name||'')||form.phone!==(customer.phone||'')||form.address!==(customer.address||'')||form.city!==(customer.city||'');
 return <div translate="no" className={`${styles.wrap} sv-account notranslate`}>
  <div className={styles.card} style={{display:'flex',justifyContent:'space-between',gap:16,flexWrap:'wrap',alignItems:'center'}}>
   <div style={{display:'flex',gap:14,alignItems:'center',minWidth:0}}>
    <div className={styles.avatar} aria-hidden="true">{(customer.name||customer.email||'?').trim().charAt(0).toUpperCase()}</div>
    <div style={{minWidth:0}}><h1 style={{margin:'0 0 4px',overflowWrap:'break-word',fontSize:'clamp(22px,6vw,32px)'}}>{customer.name?`Assalamualaikum, ${customer.name}`:'Mera account'}</h1>
    <p className="muted" style={{margin:0,overflowWrap:'anywhere'}}>{customer.email}</p></div></div>
   <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
    <Link className="btn" style={{minHeight:52}} href={`/s/${enc}/shop`}>Shopping jaari rakhein</Link>
    <button className={`btn ${styles.ghost}`} style={{minHeight:52}} onClick={logout}>Sign out karein</button>
   </div>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(160px,100%),1fr))',gap:16}}>
   {[['Orders',String(stats.orders)],['Kul kharcha (total spent)',Array.isArray(stats.spentByCurrency)&&stats.spentByCurrency.length?stats.spentByCurrency.map((x:any)=>money(x.amount,x.currency)).join(' + '):money(stats.spent)],...(loyaltyEnabled?[['Loyalty points',String(stats.points)]]:[])].map(([k,v],i)=>
    <div key={k} className={`${styles.card} ${styles.stat}`} style={{'--i':i+1} as React.CSSProperties}><div className="muted">{k}</div><div className={styles.statValue}>{v}</div></div>)}
  </div>
  {msg&&<p id="acct-msg" tabIndex={-1} role="status" aria-live="polite" style={{margin:0,overflowWrap:'anywhere'}}>{msg} <Link href={`/s/${enc}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Cart dekhein</Link></p>}
  <section className={styles.card} style={{'--i':4} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Purane orders (order history)</h2>
   {ordersErr&&<div className="error" role="alert" style={{marginBottom:12}}>{ordersErr}{' '}
    <button type="button" className="btn secondary small" style={{minHeight:52}} onClick={()=>fetchOrders(1)}>Dobara try karein</button></div>}
   {!orders.length&&<p className="muted">Abhi koi order nahi hai. <Link href={`/s/${enc}/shop`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Shop dekhein</Link> — {customer.email} se kiye gaye orders yahan dikhenge. COD order email ke baghair kiya tha to neeche mobile number se jod lein.</p>}
   <div style={{border:'1px dashed rgba(100,116,139,.45)',borderRadius:14,padding:orders.length?'8px 14px':'12px 14px',marginBottom:14}}>
    <b>Mobile number se order kiya tha (email nahi diya tha)?</b>
    {!orders.length&&<p className="muted" style={{margin:'6px 0 0',fontSize:14}}>Wo order yahan khud nahi aata, kyunke us par email nahi hai. Order number aur wahi mobile number likh kar usay apne account mein jod lein — phir wo yahin dikhega.</p>}
    {!linkOpen
     ?<button type="button" className="btn secondary small" style={{minHeight:52,marginTop:10}} onClick={()=>setLinkOpen(true)}>Phone wala order account mein jodein</button>
     :<form noValidate style={{display:'grid',gap:10,marginTop:12}} onSubmit={async e=>{e.preventDefault();
        if(isBlankText(linkForm.number)){showMsg('Order number khaali hai — confirmation wala order number (SV-…) likhein, phir order jodein. Paisay nahi katay.');focusShopperField('link-number');return}
        const overLinkNum=overLongOrderNumber(linkForm.number,64); // dec31-next145
        if(overLinkNum){showMsg(overLongOrderNumberMsg(linkForm.number,overLinkNum,64,'Order account mein nahi juda.'));focusShopperField('link-number');return}
        if(isBlankText(linkForm.phone)){showMsg('Mobile number khaali hai — wahi mobile number likhein jo checkout par diya tha. Paisay nahi katay.');focusShopperField('link-phone');return}
        if(!shopperPhoneOk(linkForm.phone)){showMsg('Mobile number theek nahi lag raha — Pakistan ka mobile 03 se shuru, kul 11 digits hota hai (masalan 0300 1234567). Wahi number likhein jo checkout par diya tha. Paisay nahi katay.');focusShopperField('link-phone');return}
        const d=await post({action:'link-order',number:linkForm.number.trim(),phone:linkForm.phone.trim()});
        if(d){apply(d);setLinkOpen(false);setLinkForm({number:'',phone:''});
         showMsg(`Order ${typeof d.linkedOrder==='string'?d.linkedOrder:''} aapke account mein jud gaya hai — ab wo order history mein dikhega.`);}}}>
       <div className="form-grid">
        <div><label htmlFor="link-number">Order number</label>
         <input id="link-number" name="order-number" className="input" required placeholder="SV-…" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="next"
          value={linkForm.number} onChange={e=>setLinkForm({...linkForm,number:cleanOrderNumberPaste(e.target.value)})}/></div>
        <div style={{minWidth:0}}><label htmlFor="link-phone">Checkout wala mobile number</label>
         <PhoneInput id="link-phone" name="tel" enterKeyHint="go" strictMobile required value={linkForm.phone} onChange={v=>setLinkForm({...linkForm,phone:v})}/>
         {linkForm.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(linkForm.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(linkForm.phone).display}</b></>}</p>}</div>
       </div>
       <div className="row" style={{gap:8,flexWrap:'wrap'}}>
        <button className="btn small" style={{minHeight:52}} disabled={busy}>{busy?'Jod rahe hain…':'Order jodein'}</button>
        <button type="button" className="btn secondary small" style={{minHeight:52}} onClick={()=>setLinkOpen(false)}>Wapas</button>
       </div>
      </form>}
   </div>
   {stats.orders>1&&<div className={styles.orderTools}>
    <input dir="auto" name="order-search" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" className={`input ${styles.orderSearch}`} type="search" placeholder="Order number ya product dhoondein…" aria-label="Apne orders dhoondein"
     aria-invalid={overOrderSearch?true:undefined} aria-describedby={overOrderSearch?'acct-order-search-warn':undefined}
     value={orderQuery} onChange={e=>setOrderQuery(e.target.value)}/>
    <div className={styles.chips} role="group" aria-label="Order ki halat se filter karein">
     {['all',...Object.keys(STATUS).filter(s=>statusCounts[s])].map(s=>
      <button key={s} type="button" aria-pressed={orderStatus===s}
       className={`${styles.chip}${orderStatus===s?` ${styles.chipOn}`:''}`} onClick={()=>setOrderStatus(s)}>
       {s==='all'?'Sab':STATUS[s]} <span className={styles.chipCount}>{s==='all'?stats.orders:statusCounts[s]}</span>
      </button>)}
    </div>
   </div>}
   {overOrderSearch&&<p id="acct-order-search-warn" role="alert" style={{color:'#92400e',fontWeight:600,overflowWrap:'anywhere',margin:'8px 0'}}>{overLongSearchMsg(overOrderSearch.len,ORDER_SEARCH_MAX,'Sirf order number (masalan SV-1001) ya product ka naam rakhein, saath ki tafseel hata dein. Neeche purani list hai, ye is talash ka natija nahi hai.')}</p>}
   {stats.orders>0&&!visibleOrders.length&&!loading&&!overOrderSearch&&<p className="muted" role="status">Is search/filter par koi order nahi mila{orderQuery.trim()?` — “${orderQuery.trim()}”`:''}{orderStatus!=='all'?` · halat: ${STATUS[orderStatus]||orderStatus}`:''}. <button type="button" className={styles.clearBtn} onClick={()=>{setOrderQuery('');setOrderStatus('all');}}>Filter saaf karein</button></p>}
   <div style={{display:'grid',gap:14}}>
    {visibleOrders.map((o,i)=><article key={o.id} className={styles.order} style={{'--i':i} as React.CSSProperties}>
     <div className="row between" style={{flexWrap:'wrap',gap:8}}>
      <b>#{o.number}</b><span className={`pill ${styles.pill}`} data-status={orderState(o)}>{statusLabel(o)}</span>
      <span className="muted">{saneDate(o.createdAt)}</span> {/* dec29-next68: 1/2/2026 din/mahina uljhan thi */}
      <b>{money(o.total,o.currency)}</b>
     </div>
     <ul style={{margin:'10px 0',paddingLeft:18}}>
      {o.items.map(i=><li key={i.id} style={{overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity} — {money(i.price*i.quantity,o.currency)}</li>)}
     </ul>
     <p className="muted" style={{margin:0}}>
      Payment: {payLabel(o)}{o.noShip?' · Delivery nahi hai (download / membership)':o.shippingMethod==='pickup'?' · Khud le jayein (pickup) — delivery charges nahi':o.shipping?` · Delivery ${money(o.shipping,o.currency)}${o.shippingDiscount?` (code se ${money(o.shippingDiscount,o.currency)} kam)`:''}`:o.shippingDiscount?` · Shipping charges nahi lage (code se ${money(o.shippingDiscount,o.currency)} bach gaye)`:' · Shipping charges nahi lage'}{o.tax?` · ${o.taxLabel||'Tax'}${o.taxRate?` (${o.taxRate}%)`:''} ${money(o.tax,o.currency)}${o.taxInclusive?' (qeemat mein shamil)':''}`:''}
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
      {o.preorderBalance&&o.preorderBalance>0&&!['cancelled','refunded','returned','failed','draft'].includes(orderState(o))?` · Pre-order ke baaki ${money(o.preorderBalance,o.currency)} release par dene honge${o.preorderReleaseAt?` (${saneDate(o.preorderReleaseAt)})`:''} — ye baaki rakam upar walay total mein shamil nahi hai`:''}
      {' · '}<Link href={`/s/${enc}/track?order=${encodeURIComponent(o.number)}`} aria-label={`Order ${o.number} track karein`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Order track karein</Link>
     </p>
     {orderState(o)==='awaiting_payment'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Payment abhi confirm nahi hui — order tabhi pakka hoga jab payment clear hogi. Paisay kat chuke hain to dobara pay na karein; kuch minute baad track karein, pending payment wahi se mukammal ho sakti hai.</p>}
     {orderState(o)==='failed'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Payment nahi hui, is liye ye order confirm nahi hai aur {o.noShip?'download / membership nahi milegi':o.shippingMethod==='pickup'?'pickup nahi hoga':'parcel nahi aayega'}. Paisay kat gaye hon to dobara pay na karein — pehle store ko payment screenshot dikhayein (card number kabhi na bhejein).</p>}
     {orderState(o)==='draft'&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Ye order abhi confirm nahi hua — {o.noShip?'download / membership ki':o.shippingMethod==='pickup'?'pickup ki':'parcel ki'} umeed na rakhein. Confirmation chahiye thi to store se rabta karein.</p>}
     {((o as any).refundedMinor>0)&&<p role="status" style={{margin:'8px 0 0',fontWeight:600}}>Is order ke {money(minorToMajor((o as any).refundedMinor,o.currency||'PKR'),o.currency)} wapas hue hain{orderState(o)==='partially_refunded'||String((o as any).paymentStatus||'')==='partially_refunded'?' — baaki order waisa hi hai':''}.</p>}
     {/* dec29-next62: account par COD cash / bank transfer due rakam kahin nahi thi */}
     {o.paymentMethod==='cod'&&!['cancelled','refunded','returned','failed','draft','delivered','awaiting_payment'].includes(orderState(o))&&String(o.paymentStatus||'')!=='paid'&&o.total>0&&(()=>{const due=Math.max(0,o.total-minorToMajor((o as any).refundedMinor||0,o.currency||'PKR'));return <p role="status" style={{margin:'8px 0 0',fontWeight:600}}>{due>0?<>{o.noShip?'Store ko':o.shippingMethod==='pickup'?'Pickup par store ko':'Parcel milne par rider ko'} {money(due,o.currency)} cash dein — is se zyada nahi.</>:'Is order par cash nahi dena — refund ke baad baaki kuch nahi bacha.'}</p>})()} {/* dec29-next63: Rs 0 cash dein jhoot tha */}
     {(o.paymentMethod==='bank_transfer'||o.paymentMethod==='bank')&&!['cancelled','refunded','returned','failed','draft','awaiting_payment'].includes(orderState(o)) /* dec29-next69 delivered bank-unpaid due */&&String(o.paymentStatus||'pending')!=='paid'&&o.total>0&&(()=>{const due=Math.max(0,o.total-minorToMajor((o as any).refundedMinor||0,o.currency||'PKR'));return <p role="status" style={{margin:'8px 0 0',fontWeight:600}}>{due>0?<>Bank transfer baaki hai to kul {money(due,o.currency)} transfer karein, reference mein order number {o.number} likhein. Transfer kar diya hai to dobara na karein.</>:'Is order par transfer nahi karna — refund ke baad baaki kuch nahi bacha.'}</p>})()}
     <div className="row" style={{gap:8,marginTop:10,flexWrap:'wrap'}}>
      <button type="button" className="btn small" style={{minHeight:52}} disabled={reordering===o.id||orderState(o)==='awaiting_payment'} onClick={()=>reorder(o)}>
       {orderState(o)==='awaiting_payment'?'Payment pending hai — dobara order na karein':reordering===o.id?'Cart mein dal rahe hain…':'Dobara khareedein (Buy again)'}</button> {/* dec29-next63: pending payment par buy-again double order/payment risk tha */}
      <Link className={`btn small ${styles.ghost}`} style={{minHeight:52}} href={`/s/${enc}/cart`}>Cart dekhein</Link>
     </div>
     <CustomerReturn slug={slug} number={o.number} email={customer.email} status={orderState(o)} rawStatus={o.status}
      items={o.items.map(i=>({...i,productId:i.productId||undefined}))} options={returnOptions}
      initialCases={returns.filter((c:any)=>c.orderId===o.id)} noShip={o.noShip} paymentMethod={o.paymentMethod}/>
    </article>)}
   {ordersPage.hasMore&&<button type="button" className={`btn ${styles.ghost}`} disabled={busy}
     onClick={()=>fetchOrders(ordersPage.page+1,true)}>
     Aur orders dekhein ({orders.length} / {ordersPage.total})</button>}
   </div>
  </section>
  {wishlistEnabled&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Wishlist</h2>
   {!wishlist.length&&<p className="muted">Abhi kuch save nahi hai. Kisi product par dil (heart) dabayein — save ki hui cheezein account mein har phone par dikhengi. <Link href={`/s/${enc}/wishlist`} style={{display:'inline-flex',alignItems:'center',minHeight:52,fontWeight:700}}>Wishlist kholein</Link></p>}
   <div style={{display:'grid',gap:10}}>
    {wishlist.map(w=><div key={w.productId+':'+(w.variantId||'')} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{w.title}</b>{w.variantTitle&&<span className="muted"> · {w.variantTitle}</span>}{w.stock<=0&&<span className="pill" style={{marginLeft:8}}>Stock khatam (sold out)</span>}<br/>
      <span className="muted">{money(w.price)}{w.priceRange?' se shuru':''}{w.preorderReleaseAt&&new Date(w.preorderReleaseAt)>new Date()&&w.preorderDepositPercent!=null&&w.preorderDepositPercent>=0&&w.preorderDepositPercent<100?(Math.round(w.price*Math.min(100,Math.max(0,w.preorderDepositPercent)))/100>0?` · pre-order advance ${money(Math.round(w.price*w.preorderDepositPercent)/100)}${w.priceRange?' se shuru':''}, baaki release par`:` · pre-order: abhi advance nahi hai — kul ${money(w.price)}${w.priceRange?' se shuru':''} release par`):''}{w.stock>0&&w.savedPrice>w.price?` · qeemat kam hui hai, pehle ${money(w.savedPrice)} thi`:''}</span></span>
     <span className="row" style={{gap:6}}>
      <Link className={`btn small ${styles.ghost}`} style={{minHeight:52}} href={`/s/${encodeURIComponent(slug)}/product/${encodeURIComponent(w.productId)}`}>Dekhein</Link>
      <button className="btn small" style={{minHeight:52,...(w.stock<=0?{opacity:.55}:{})}} aria-disabled={w.stock<=0} onClick={()=>wishMove(w)}>Cart mein dalein</button>
      <button className={`btn small ${styles.ghost}`} style={{minHeight:52}} onClick={()=>wishRemove(w)}>Hata dein</button>
     </span></div>)}
   </div>
  </section>}
  {downloads.length>0&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Downloads (aapki files)</h2>
   <div style={{display:'grid',gap:10}}>
    {downloads.map(d=><div key={d.orderItemId} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span style={{minWidth:0,overflowWrap:'anywhere'}}><b>{d.fileName}</b><br/><span className="muted">{d.title} · order #{d.orderNumber}
      {d.canDownload&&d.remaining!==null?` · ${d.downloadLimit} mein se ${d.remaining} download baqi hain`:d.canDownload?' · jitni baar chaahein download karein':''} {/* dec29-next62: band download par unlimited jhoot tha */}
      {d.expiresAt?` · ${d.expired?'khatam ho gaya':'aakhri tareekh'} ${saneDate(d.expiresAt)}`:''}</span></span>
     {d.canDownload
      ?<a className="btn small" style={{minHeight:52}} href={`/api/s/${enc}/account/download?item=${encodeURIComponent(d.orderItemId)}`}>Download karein</a>
      :<span className="pill" style={{whiteSpace:'normal',textAlign:'center',maxWidth:'100%'}}>{d.revoked?'Download band hai — store se pooch lein':d.expired?'Waqt khatam ho gaya':'Download limit poori ho gayi'}</span>}
    </div>)}
   </div>
  </section>}
  {returns.length>0&&<section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Wapsi aur refund (returns &amp; refunds)</h2>
   <div style={{display:'grid',gap:8}}>
    {returns.map((c:any)=><p key={c.number} style={{margin:0}}>
     <b>{c.number}</b> · order #{c.orderNumber} · {c.noShip?'Refund request (parcel nahi hai)':RETURN_KIND[c.kind]||'Wapsi ki request'} · <b>{c.noShip&&c.status==='in_transit'?'Wapas ja raha hai':c.noShip&&c.status==='received'?'Store ko mil gaya':RETURN_STATUS[c.status]||'Halat store se pooch lein'}</b> {/* dec29-next63: digital return par parcel wording (customer-return next62 ka account residual) */}
     {c.instructions&&c.status==='approved'?<><br/><span className="muted">{c.instructions}</span></>:null} {/* dec29-next62: declined/completed par purani hidayat (parcel bhejein) jhoot thi */}
     {c.declineReason?<><br/><span className="muted">{c.declineReason}</span></>:null}
     {(c.refunds||[]).map((r:any,i:number)=><span key={i}><br/><span className="muted">
      Refund {money(minorToMajor(r.amountMinor||0,r.currency||'PKR'),r.currency)} · {REFUND_METHOD[r.method]||'Refund'} · {REFUND_STATUS[r.status]||'halat store se pooch lein'}
      {r.storeCreditCode?` · code ${r.storeCreditCode} (checkout ke ek hi code box mein likhein)`:''}</span></span>)}
    </p>)}
   </div>
  </section>}
  <section className={styles.card} style={{'--i':5} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Save kiye hue address</h2>
   {!addresses.length&&<p className="muted">Abhi koi address save nahi hai. Ek save kar lein — checkout par khud likha aa jayega, dobara type nahi karna parega.</p>}
   <div style={{display:'grid',gap:10}}>
    {addresses.map(a=><div key={a.id} className="row between" style={{gap:10,flexWrap:'wrap'}}>
     <span className="sv140-saved-addr" style={{minWidth:0,overflowWrap:'anywhere'}}><b>{a.label}</b>{a.isDefault&&<span className="pill" style={{marginLeft:8}}>Default</span>}<br/>
      <span className="muted">{[a.name,a.line,a.city,a.country,a.phone].filter(Boolean).join(' · ')}</span></span>
     <span className="row" style={{gap:6}}>
      {!a.isDefault&&<button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>addressAction({action:'address-default',addressId:a.id})}>Default banayein</button>}
      <button className={`btn ${styles.ghost}`} onClick={()=>{const m=String(a.line||'').split(' — Landmark: ');setAddrForm({...a,line:m[0],landmark:m.slice(1).join(' — Landmark: ')});}}>Badlein</button>
      {confirmAddr===a.id
       ?<><span role="alert" style={{fontWeight:700}}>Pakka hata dein? Ye address checkout par nahi aayega.</span>
         <button className="btn danger" style={{minHeight:52}} disabled={busy} onClick={()=>{setConfirmAddr('');addressAction({action:'address-delete',addressId:a.id});}}>Haan, hata dein</button>
         <button className={`btn ${styles.ghost}`} style={{minHeight:52}} onClick={()=>setConfirmAddr('')}>Rehne dein</button></>
       :<button className={`btn ${styles.ghost}`} disabled={busy} onClick={()=>setConfirmAddr(a.id)}>Hata dein</button>}
     </span>
    </div>)}
   </div>
   {!addrForm&&<button className="btn" style={{marginTop:14}} onClick={()=>setAddrForm({label:'Home',name:customer.name,phone:customer.phone,line:'',city:'',country:'',isDefault:addresses.length===0})}>+ Naya address jodein</button>}
   {addrForm&&<form noValidate style={{display:'grid',gap:12,marginTop:14}} onSubmit={e=>{e.preventDefault();
     const {id,landmark,...rest}=addrForm;
     if(isBlankText(rest.line)){showMsg('Address khaali hai — ghar/gali/area likh kar save karein, kuch save nahi hua. Paisay nahi katay.');focusShopperField('acct-addr-line');return}
     const overA=overLongAccountAddress(rest); // dec31-next139 label/naam/city generic error mein phansa tha
     if(overA){showMsg(`${overA.label} bohat lamba hai — ${overA.len} harf likhe hain, had ${overA.max} hai, ${overA.len-overA.max} harf zyada. Itna lamba save nahi hoga — ${overA.hint}. Kuch save nahi hua, paisay nahi katay.`);focusShopperField(overA.id);return}
     const addrJoin=joinAddressLandmark(rest.line,landmark); // dec31-next133 khamoshi se 500 par kat kar landmark ghayab tha
     if(addrJoin.overBy>0){showMsg(`Address + landmark mil kar ${addrJoin.joined.length} harf hain — had ${ADDRESS_MAX} hai, ${addrJoin.overBy} harf zyada. Itna lamba save kiya to aakhir wala hissa (landmark) kat jayega. Address chhota karein — ghar/gali/area rakhein, baaki tafseel kam kar dein — phir save karein. Kuch save nahi hua, paisay nahi katay.`);focusShopperField('acct-addr-line');return}
     const address={...rest,label:cleanText(rest.label),name:cleanText(rest.name),city:cleanText(rest.city),line:addrJoin.joined};
     addressAction(id?{action:'address-update',addressId:id,address}:{action:'address-add',address});}}>
    <div className="form-grid">
     {(['label','name','city'] as const).map(k=><label key={k}>{{label:'Naam (masalan: Ghar)',name:'Poora naam',city:'City (shehar)'}[k]}
      <input dir="auto" id={`acct-addr-${k}`} name={k==='city'?'city':k} autoComplete={k==='name'?'shipping name':k==='city'?'shipping address-level2':'off'} autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" className="input sv139-long-input" value={addrForm[k]||''} onChange={e=>setAddrForm({...addrForm,[k]:e.target.value})}/>{overAddr&&overAddr.id===`acct-addr-${k}`&&<span role="alert" className="sv139-long-warn" style={{display:'block',marginTop:6,fontSize:14,color:'#b45309',fontWeight:600}}>{overAddr.label} bohat lamba hai — {overAddr.len} harf likhe hain, had {overAddr.max} hai, {overAddr.len-overAddr.max} harf zyada. Itna lamba save nahi hoga — {overAddr.hint}. Paisay nahi katay.</span>}</label>)}
     <div style={{minWidth:0}}><label>Phone (store / rider isi par call karega)</label><PhoneInput id="acct-profile-phone" name="tel" autoComplete="shipping tel-national" enterKeyHint="next" value={addrForm.phone||''} onChange={v=>setAddrForm({...addrForm,phone:v})}/>
      {addrForm.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(addrForm.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(addrForm.phone).display}</b></>}</p>}{overAddr&&overAddr.id==='acct-profile-phone'&&<span role="alert" className="sv139-long-warn" style={{display:'block',marginTop:6,fontSize:14,color:'#b45309',fontWeight:600}}>{overAddr.label} bohat lamba hai — {overAddr.len} harf likhe hain, had {overAddr.max} hai, {overAddr.len-overAddr.max} harf zyada. Itna lamba save nahi hoga — {overAddr.hint}. Paisay nahi katay.</span>}</div>
     <div><label>Mulk (country)</label><CountrySelect valueMode="name" value={addrForm.country||'Pakistan'} onChange={v=>setAddrForm({...addrForm,country:v})}/></div>
    </div>
    <label>Address (ghar, gali, area)<input dir="auto" id="acct-addr-line" name="street-address" className="input" required placeholder="Ghar / flat no., gali, mohalla, area" value={addrForm.line||''} onChange={e=>setAddrForm({...addrForm,line:e.target.value})} autoComplete="shipping street-address" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next"/></label>
    <label>Qareebi mashhoor jagah / landmark (optional)<input dir="auto" id="acct-addr-landmark" name="landmark" autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" className="input sv139-long-input" placeholder="Masalan: masjid, school ya bazaar ke paas" value={addrForm.landmark||''} onChange={e=>setAddrForm({...addrForm,landmark:e.target.value})}/></label>
    {(()=>{const j=joinAddressLandmark(addrForm.line,addrForm.landmark);return j.overBy>0?<p role="alert" className="sv133-addr-note" style={{margin:0,fontSize:14,color:'#b45309',fontWeight:600}}>Address + landmark mil kar {j.joined.length} harf hain — had {ADDRESS_MAX} hai, {j.overBy} harf zyada. Itna lamba save kiya to aakhir wala hissa (landmark) kat jayega. Address chhota karein. Paisay nahi katay.</p>:null})()}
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
   <form noValidate onSubmit={saveProfile} className="form-grid" style={{display:'grid',gap:12}}>
    <label>Poora naam<input dir="auto" id="acct-profile-name" name="name" className="input" required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} autoComplete="name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next"/></label>
    <div style={{minWidth:0}}><label>Phone (store / rider isi par call karega)</label><PhoneInput name="tel" enterKeyHint="next" value={form.phone} onChange={v=>setForm({...form,phone:v})}/>
     {form.phone&&<p role="status" style={{margin:'6px 0 0',fontSize:14}}>{phoneReadback(form.phone).warn||<>Number check kar lein: <b dir="ltr">{phoneReadback(form.phone).display}</b></>}</p>}</div>
    <label className="sv141-profile-field">Address (ghar, gali, area)<input dir="auto" id="acct-profile-address" name="street-address" className="input" value={form.address} onChange={e=>setForm({...form,address:e.target.value})} autoComplete="street-address" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next"/></label>
    <label className="sv141-profile-field">City (shehar)<input dir="auto" id="acct-profile-city" name="city" className="input" value={form.city} onChange={e=>setForm({...form,city:e.target.value})} autoComplete="address-level2" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done"/></label>
    <div><button className="btn" disabled={busy} aria-disabled={!dirty} style={!dirty&&!busy?{opacity:.55}:undefined}>{busy?'Save ho raha hai…':'Profile save karein'}</button>{dirty&&<span className={styles.dirty}><span className={styles.dot}/>Tabdeeli save nahi hui</span>}</div>
   </form>
  </section>
  <section className={styles.card} style={{'--i':7} as React.CSSProperties}>
   <h2 style={{marginTop:0}}>Aapka data</h2>
   <p className="muted">Store ke paas aapki jo maloomat hai wo download kar lein, ya account delete kar dein.
    Delete karne se personal details mit jayengi aur purane orders se naam/pata hat jayega (kul rakam store ke record ke liye rahegi). Ye wapas nahi hoga.</p>
   <div className="row" style={{gap:8,flexWrap:'wrap',marginBottom:14}}>
    <a className={`btn ${styles.ghost}`} href={`/api/s/${enc}/account?export=1`}>Mera data download karein</a>
   </div>
   <form onSubmit={deleteAccount} style={{display:'grid',gap:10,maxWidth:420}}>
    <label>Account delete karne ke liye DELETE likhein
     <input className="input" id="acct-delete-confirm" name="delete-confirm" value={deleteText} onChange={e=>setDeleteText(e.target.value)}
      placeholder="DELETE" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" aria-label="Account delete confirm karne ke liye DELETE likhein"/></label>
    <div><button className="btn danger" disabled={busy} aria-disabled={deleteText.trim().toUpperCase()!=='DELETE'} style={!busy&&deleteText.trim().toUpperCase()!=='DELETE'?{opacity:.55}:undefined}>
     {busy?'Delete ho raha hai…':'Mera account delete karein'}</button></div>
   </form>
  </section>
 </div>;
}
