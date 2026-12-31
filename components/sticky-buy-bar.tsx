'use client';
import CustomSelect from './custom-select';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import {isPurchasable,purchasableCap,defaultVariant,featuredImage} from '@/lib/product-options';
import {bundleCap} from '@/lib/catalog';
import {romanIntervalLabel} from '@/lib/product-types';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {getCart,setCart} from './storefront';
import {poolCapFor} from '@/lib/cart-pool';
import {isOffValue} from '@/lib/validation'; // dec29-next72
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard'; // dec30-next85 /\evil image tracking pixel thi
import {onProductPage,variantFromUrl} from '@/lib/shopper-variant-url'; // dec30-next96 share link wala variant bar par bhi
const safeAccent=(v:unknown)=>typeof v==='string'&&(/^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim())||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(v.trim()))?v.trim():undefined; // dec30-next85 accent url(evil) tracking pixel tha
const safeCurrency=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim().slice(0,12):'Rs'; // dec30-next85 object/be-had currency qeemat bigaadti thi

/**
 * Sticky Buy Bar app (catalog key: quickbuy).
 * Fixed bottom bar on the product page that slides in once the shopper
 * scrolls past the main buy box, so Add-to-cart / Buy-now stay reachable
 * on long pages (reviews, related products). Uses the exact same cart
 * storage as AddToCart (getCart/setCart -> localStorage + 'storvia-cart'
 * event), so the header cart count, cart page revalidation and checkout
 * all see items added from here. Variant, price and stock mirror the
 * main buy box: first in-stock variant by default, sold-out variants
 * disabled, quantity capped at real stock and at what is already in cart.
 * The .sticky-buy class keeps each theme's distinct bar styling.
 */
export function StickyBuyBar({slug,product,currency:rawCurrency='Rs',accent:rawAccent}:{slug:string;product:any;currency?:string;accent?:string}){
 const router=useRouter();const currency=safeCurrency(rawCurrency);const accent=safeAccent(rawAccent);
 const title=typeof product.title==='string'&&product.title.trim()?product.title.trim().slice(0,160):'Cheez'; // dec30-next85 object title poora page 500 karta tha
 const slugPath=encodeURIComponent(String(slug||''));
 const safeImg=typeof product.image==='string'&&(isPublicHttpUrl(product.image)||isSafeInternalPath(product.image))?product.image:'';
 const variants:any[]=(product.variants||[]).filter((v:any)=>!isOffValue(v.active));
 const realVariants=variants.length>1;
 const [variantId,setVariantId]=useState(defaultVariant(variants)?.id||'');
 const [qty,setQty]=useState(1);
 const [msg,setMsg]=useState('');const [msgOk,setMsgOk]=useState(false);const addLock=useRef(0);
 const [typeInfo,setTypeInfo]=useState<any>(null);const [planId,setPlanId]=useState('');
 // dec28-next25: mirror AddToCart kind/preorder-deposit/plans — sticky
 // said "Stock khatam" + disabled for digital/membership/preorder at
 // stock 0, showed full price for deposit preorders, dropped plan/kind.
 useEffect(()=>{let live=true;
  fetch(`/api/s/${slugPath}/product-types?productId=${encodeURIComponent(String(product.id||''))}`).then(r=>r.ok?r.json():null)
   .then(d=>{if(live&&d&&typeof d==='object'&&d.ok!==false&&d.ok!=='false')setTypeInfo(d)}).catch(()=>{}); // dec30-next85 ok:'false' echo digital/trial jhoot ban jata tha
  return()=>{live=false}},[slug,product.id]);
 useEffect(()=>{const onPlan=(e:Event)=>{const d=(e as CustomEvent).detail;
   if(d&&d.productId===product.id)setPlanId(d.planId||'')};
  window.addEventListener('storvia-plan-select',onPlan);
  return()=>window.removeEventListener('storvia-plan-select',onPlan)},[product.id]);
 const [visible,setVisible]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const [barH,setBarH]=useState(96);
 const barRef=useRef<HTMLDivElement>(null);

 // Appear only after scrolling past the main buy area; hide near the top
 // so it never duplicates the visible AddToCart controls. Hysteresis
 // (show >420, hide <380) stops flicker when hovering at the threshold.
 useEffect(()=>{
  // rAF-throttled + change-only: the old handler called setVisible on every
  // scroll event (dozens/sec on long product pages), scheduling a React
  // render pass each time even when visibility never flipped. Now scroll
  // events coalesce into one check per frame, and state only updates when
  // the hysteresis threshold is actually crossed.
  let raf=0,shown=false;
  const update=()=>{raf=0;const next=window.scrollY>(shown?380:420);
   if(next!==shown){shown=next;setVisible(next);}};
  const onScroll=()=>{if(!raf)raf=requestAnimationFrame(update);};
  update();
  window.addEventListener('scroll',onScroll,{passive:true});
  return()=>{cancelAnimationFrame(raf);window.removeEventListener('scroll',onScroll);};
 },[]);

 // Measure the real bar height: on phones the bar wraps to 2-3 rows
 // (variant + qty + two CTAs), far taller than a fixed 96px.
 useEffect(()=>{
  const el=barRef.current;if(!el||typeof ResizeObserver==='undefined')return;
  const ro=new ResizeObserver(()=>{const h=el.offsetHeight+24;
   setBarH(prev=>prev===h?prev:h);});
  ro.observe(el);return()=>ro.disconnect();
 },[dismissed]);

 // dec30-next94: the old spacer sat inside the buy column, so at page
 // end the fixed bar still covered the footer/review submit (mobile
 // bar ~204px: last link behind it, tap landed on the bar's button),
 // and keyboard/validation focus scrolled fields under it
 // (scroll-padding-bottom was 24px). Reserve real room at the page
 // end + in focus scrolling while the bar shows; restore on
 // hide/dismiss/unmount so no blank strip stays behind.
 const padRef=useRef<{body:string;scroll:string}|null>(null);
 const wasVisibleRef=useRef(false);
 useEffect(()=>{
  const root=document.documentElement;
  if(visible&&!dismissed){
   if(!padRef.current)padRef.current={body:document.body.style.paddingBottom,scroll:root.style.scrollPaddingBottom};
   document.body.style.paddingBottom=`${barH}px`;
   root.style.scrollPaddingBottom=`${barH+12}px`;
   // Focus jump (validation/anchor) from the top: the bar appears
   // mid-scroll over the field being typed in. Rescue only that
   // field, only on the appear transition — never yank manual scroll.
   if(!wasVisibleRef.current){
    const ae=document.activeElement as HTMLElement|null;
    const bar=barRef.current;
    if(ae&&bar&&!bar.contains(ae)&&ae.matches('input,textarea,select,[contenteditable="true"]')){
     const r=ae.getBoundingClientRect();
     if(r.bottom>bar.getBoundingClientRect().top+2)
      ae.scrollIntoView({block:'nearest',behavior:'instant' as ScrollBehavior});
    }
   }
  }else if(padRef.current){
   document.body.style.paddingBottom=padRef.current.body;
   root.style.scrollPaddingBottom=padRef.current.scroll;
   padRef.current=null;
  }
  wasVisibleRef.current=visible&&!dismissed;
 },[visible,dismissed,barH]);
 useEffect(()=>()=>{if(padRef.current){
  document.body.style.paddingBottom=padRef.current.body;
  document.documentElement.style.scrollPaddingBottom=padRef.current.scroll;
  padRef.current=null;}},[]);

 // Mirror the main buy box: choosing a variant up there (or here) moves
 // both. Without this the sticky bar silently sold the default variant
 // after the shopper had picked another size/colour above.
 useEffect(()=>{
  const onSync=(e:Event)=>{const d=(e as CustomEvent).detail;
   if(!d||d.productId!==product.id||!d.variantId||d.variantId===variantId)return;
   if(variants.some((v:any)=>v.id===d.variantId)){setVariantId(d.variantId);setQty(1);setMsg('');}};
  window.addEventListener('storvia-variant-select',onSync);
  return()=>window.removeEventListener('storvia-variant-select',onSync);
 });
 // dec30-next96: share/reload link ka ?variant= bar par bhi wahi khule —
 // buy box ka mount event is listener ke lagne se pehle ja sakta hai,
 // is liye bar khud URL parhta hai (sold-out bhi waisa hi dikhta hai).
 const urlVariantDone=useRef(false);
 useEffect(()=>{
  if(urlVariantDone.current)return;urlVariantDone.current=true;
  if(!onProductPage(slug,product))return;
  const wanted=variantFromUrl();
  if(wanted&&variants.some((v:any)=>v.id===wanted))setVariantId(wanted);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const variant=variants.find((v:any)=>v.id===variantId);
 const kind=['digital','membership','bundle','physical'].includes(typeInfo?.kind)?typeInfo.kind:(typeof product.kind==='string'&&product.kind?product.kind:'physical'); // dec29-next77 corrupt echo
 const preorderAt=typeInfo?.preorderReleaseAt||product.preorderReleaseAt;
 const isPreorder=!!preorderAt&&new Date(preorderAt)>new Date();
 const virtual=['digital','membership'].includes(kind)||isPreorder;
 const planRaw=(Array.isArray(typeInfo?.plans)?typeInfo.plans:[]).find((pl:any)=>pl&&pl.id===planId&&(!pl.variantId||pl.variantId===variantId))||null; // dec29-next77 plans:'nope' crash
 const plan=planRaw?{...planRaw,trialDays:Number.isInteger(planRaw.trialDays)&&planRaw.trialDays>0?Math.min(365,planRaw.trialDays):0,discountPercent:Number.isFinite(planRaw.discountPercent)?Math.min(90,Math.max(0,planRaw.discountPercent)):0}:null; // dec30-next85 object trial/discount muft/NaN qeemat tha
 const basePrice=variant?variant.price:product.price;
 const depositPctRaw=typeInfo?.preorderDepositPercent??product.preorderDepositPercent??null; // dec28-next33: server prop, not fetch-only
 const depositPct=depositPctRaw==null?null:(!Number.isFinite(Number(depositPctRaw))||Number(depositPctRaw)<0?100:Math.min(100,Number(depositPctRaw))); // dec29-next59: server clamp 0-100
 const price=plan?(plan.trialDays>0?0:Math.round(basePrice*(1-Math.min(90,Math.max(0,plan.discountPercent||0))/100)*100)/100)
  :isPreorder&&depositPct!=null?Math.round(basePrice*depositPct)/100
  :basePrice;
 const stock=variant?variant.stock:product.stock;
 const bc=bundleCap({...product,kind}); // dec28-next34: component stock
 // dec29-next48: sab variants inactive = checkout reject (base price par
 // buyable jhoot tha); no-variant backorder/untracked buyable hai.
 const deadVariants=(product.variants||[]).length>0&&variants.length===0;
 const priceSane=Number.isFinite(basePrice)&&basePrice>=0; // dec31-next122 qeemat kharab ho to bar 'Stock khatam' jhoot bolta tha
 const buyable=priceSane&&!deadVariants&&(virtual?true:bc!==undefined?bc>0:(variant?isPurchasable(variant):isPurchasable({stock,trackStock:product.trackStock,backorder:product.backorder} as any))); // dec29-next77
 const capQty=Math.min(99,deadVariants?0:virtual?99:bc!==undefined?bc:(variant?purchasableCap(variant):purchasableCap({stock,trackStock:product.trackStock,backorder:product.backorder} as any))); // dec30-next85 bundle cap be-had tha
 // dec28-next30: deposit advance, not full price (see AddToCart) —
 // label the balance, suppress the invented compare-at sale.
 const preorderBalance=isPreorder&&depositPct!=null
  ?Math.max(0,Math.round((basePrice-Math.round(basePrice*depositPct)/100)*100)/100):0;
 const compareAtRaw=variant?(variant.compareAt??(variants.length>1?null:product.compareAt)):product.compareAt;const compareAt=buyable&&!preorderBalance&&!plan&&compareAtRaw&&compareAtRaw>price?compareAtRaw:null; // dec29-next47: plan/trial sale invention
 const fmt=(n:number)=>!(Number.isFinite(n)&&n>=0)?'qeemat tay nahi':/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec29-next77 // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration

 function add(goCheckout=false){
  // dec31-next122: sold-out/qeemat-tay-nahi par dono button khamosh
  // disabled thay (Buy par label 'Abhi khareedein' waada karta tha) —
  // next120 ne main buy box theek kiya, sticky bar reh gaya tha.
  if(!buyable){setMsgOk(false);setMsg(!priceSane
   ?`"${title}" ki qeemat tay nahi hai — ${goCheckout?'abhi khareedna nahi hoga':'cart mein nahi dala gaya'}, store se qeemat pooch lein. Paisay nahi katay.`
   :`"${title}" sold out hai (stock khatam) — ${goCheckout?'abhi khareedna nahi hoga':'cart mein nahi dala gaya'}, doosra option ya doosri cheez chunein. Paisay nahi katay.`);return}
  const now=Date.now();if(now-addLock.current<700)return;addLock.current=now; // double-tap dedupe, same as AddToCart
  const items=getCart(slug);
  const found=items.find(i=>i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(plan?.id||''));
  // dec28-next37: shared stock pool across plan lines (see AddToCart).
  const otherQty=virtual?0:items.filter(i=>i!==found&&i.productId===product.id&&(i.variantId||'')===variantId).reduce((a,i)=>a+i.quantity,0);
  let cap=Math.max(0,capQty-otherQty);
  // dec28-next39: bundle in cart eats this component's pool (and a
  // revalidated bundle line knows its pools) — same as AddToCart.
  if(!virtual){
   const probe:any=found||{productId:product.id,variantId:variantId||undefined,quantity:0,maxQuantity:capQty,
    poolUse:kind==='bundle'?undefined:items.flatMap(i=>i.poolUse||[]).filter(u=>u.key===product.id+':'+variantId).slice(0,1).map(u=>({key:u.key,per:1,cap:u.cap}))};
   if(found||probe.poolUse?.length)cap=Math.min(cap,poolCapFor(found?items:[...items,probe],probe));
  }
  const already=found?found.quantity:0;
  if(cap<=0||already>=cap){setMsgOk(false);setMsg(cap<=0?'Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai.':'Available sab cheezein pehle hi cart mein hain.');return}
  const added=Math.min(qty,cap-already);
  if(found){found.quantity=already+added;found.maxQuantity=capQty;found.price=price;found.planLabel=plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined;found.preorderBalance=preorderBalance||undefined;found.preorderReleaseAt=isPreorder?String(preorderAt):undefined}
  else items.push({productId:product.id,variantId:variantId||undefined,
   sellingPlanId:plan?.id||undefined,
   planLabel:plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined,
   kind,title,
   variant:realVariants?(typeof variant?.title==='string'?variant.title.slice(0,80):''):'',price,image:variant?.image||featuredImage(product),quantity:added,maxQuantity:capQty,preorderBalance:preorderBalance||undefined,preorderReleaseAt:isPreorder?String(preorderAt):undefined,
   weightKg:['digital','membership'].includes(kind)?0:(variant?.weightKg>0?variant.weightKg:(product.weightKg||0)),
   requiresShipping:!['digital','membership'].includes(kind)&&variant?.requiresShipping!==false&&product.requiresShipping!==false});
  if(!setCart(slug,items)){setMsgOk(false);setMsg(`"${title}" cart mein save nahi ho saka — is browser mein cart save nahi ho rahi, private/incognito setting band karke dobara try karein. Paisay nahi katay.`);return} // dec29-next65
  setMsgOk(true);setMsg(added<qty?`Sirf ${added} aur dal sakay — stock itna hi hai, cart mein kul ${already+added} ho gaye.`:'Cart mein dal diya.');
  if(goCheckout){const others=items.some(i=>!(i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(plan?.id||'')));
   // dec29-next69: AddToCart wala buynow sabab sticky par bhi — warna
   // purani cheezon samait cart baghair wajah khulta tha.
   let noteSaved=!others;
   if(others){try{sessionStorage.setItem(`storvia-buynow-note-${slug}`,String(Date.now()));
     noteSaved=!!sessionStorage.getItem(`storvia-buynow-note-${slug}`)}catch{}}
   router.push(`/s/${slugPath}/${others?'cart':'checkout'}${others&&!noteSaved?'?buynow=others':''}`)}
 }

 if(dismissed)return null;
 return <>
  {/* inert+visibility while hidden: opacity/translate alone left the
      variant select and CTA buttons keyboard-focusable off-screen. */}
  <div ref={barRef} className="sticky-buy" role="region" aria-label={`Buy ${title}`}
   inert={!visible} aria-hidden={!visible}
   style={{position:'fixed',left:12,right:12,bottom:'calc(12px + env(safe-area-inset-bottom))',zIndex:60,
    maxWidth:920,margin:'0 auto',display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',
    transform:visible?'translateY(0)':'translateY(140%)',opacity:visible?1:0,
    visibility:visible?'visible':'hidden',
    pointerEvents:visible?'auto':'none',
    transition:visible?'transform .35s ease,opacity .35s ease,visibility 0s'
      :'transform .35s ease,opacity .35s ease,visibility 0s linear .35s'}}>
   {safeImg&&<img src={safeImg} alt="" style={{width:48,height:48,objectFit:'cover',borderRadius:10,flexShrink:0}}/>}
   <div style={{minWidth:120,flex:'1 1 160px'}}>
    <b style={{display:'block',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{title}</b>
    <span className="row" style={{gap:8,flexWrap:'wrap'}}>
     <b style={accent?{color:accent}:undefined}>{fmt(price)}</b>
     {compareAt&&<s className="muted">{fmt(compareAt)}</s>}
     <span className="muted">{!buyable?(!priceSane?'Qeemat tay nahi hai — store se pooch lein':'Stock khatam hai'):preorderBalance>0?(plan?`pre-order ke baaki ${fmt(preorderBalance)} release par alag`:price>0?`advance hai — baaki ${fmt(preorderBalance)} release par`:`abhi advance nahi — kul ${fmt(preorderBalance)} release par`):isPreorder?'Pre-order hai':kind==='digital'?'Download payment/confirm ke baad — email lazmi':kind==='membership'?'Membership payment/confirm ke baad — email lazmi':'Stock mein hai'}{plan?(plan.trialDays?` · subscription, pehle ${plan.trialDays} din muft trial — aaj paisay nahi`:' · subscription'):''}</span>
    </span>
    {msg&&<span role="status" style={{display:'block',fontSize:13,overflowWrap:'anywhere'}}>{msg} {msgOk&&<Link href={`/s/${slugPath}/cart`} style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:52}} >Cart dekhein</Link>}</span>}
   </div>
   {realVariants&&<CustomSelect className="input" aria-label="Variant" value={variantId}
     style={{width:'auto',maxWidth:'min(180px,100%)',minHeight:52,fontSize:16}}
     onChange={e=>{setVariantId(e.target.value);setQty(1);setMsg('');
      window.dispatchEvent(new CustomEvent('storvia-variant-select',{detail:{productId:product.id,variantId:e.target.value}}));
      const v=variants.find((x:any)=>x.id===e.target.value);
      window.dispatchEvent(new CustomEvent('storvia-variant-image',{detail:{image:v?.image||'',variantTitle:v?.title||''}}));}}>
    {variants.map((v:any)=><option key={v.id} value={v.id} disabled={!(virtual||(bc!==undefined?bc>0:isPurchasable(v)))}>
     {typeof v.title==='string'?v.title.slice(0,80):'Option'} — {fmt(v.price)}{isPreorder&&depositPct!=null&&depositPct<100?' kul qeemat':plan?' kul qeemat (subscription wali qeemat alag hai)':''}{!(virtual||(bc!==undefined?bc>0:isPurchasable(v)))?' (stock khatam)':''}</option>)}
   </CustomSelect>}
   <div className="row" style={{gap:6,alignItems:'center'}}>
    <button type="button" className="btn secondary" style={{minWidth:52,minHeight:52,justifyContent:'center',padding:'8px 0',...(!buyable||qty<=1?{opacity:.55}:{})}} aria-label="Quantity kam karein" aria-disabled={!buyable||qty<=1}
     onClick={()=>{if(!buyable){add(false);return}if(qty<=1){setMsgOk(false);setMsg('Quantity 1 se kam nahi hoti — cheez nahi chahiye to cart mein daale baghair wapas chale jayein. Paisay nahi katay.');return}setQty(Math.max(1,qty-1))}}>−</button>
    <span aria-label="Quantity (kitne)" style={{minWidth:24,textAlign:'center',fontWeight:700}}>{qty}</span>
    <button type="button" className="btn secondary" style={{minWidth:52,minHeight:52,justifyContent:'center',padding:'8px 0',...(!buyable||qty>=Math.max(1,capQty)?{opacity:.55}:{})}} aria-label="Quantity barhayein" aria-disabled={!buyable||qty>=Math.max(1,capQty)}
     onClick={()=>{if(!buyable){add(false);return}if(qty>=Math.max(1,capQty)){setMsgOk(false);setMsg(`"${title}" sirf ${Math.max(1,capQty)} mil sakte hain — is se zyada quantity nahi hogi, quantity ${qty} hi hai. Paisay nahi katay.`);return}setQty(Math.min(Math.max(1,capQty),qty+1))}}>+</button>
   </div>
   <button type="button" className="btn" style={{minHeight:52,flex:'1 1 130px',justifyContent:'center',...(!buyable?{opacity:.55}:{})}} aria-disabled={!buyable} onClick={()=>add(false)}>
    {!buyable?(!priceSane?'Qeemat tay nahi':'Stock khatam'):'Cart mein dalein'}</button>
   <button type="button" className="btn secondary" style={{minHeight:52,flex:'1 1 130px',justifyContent:'center',...(!buyable?{opacity:.55}:{})}} aria-disabled={!buyable} onClick={()=>add(true)}>Abhi khareedein</button>
   <button type="button" aria-label="Yeh bar band karein" onClick={()=>setDismissed(true)}
    style={{background:'none',border:'none',cursor:'pointer',fontSize:18,lineHeight:1,color:'inherit',
     padding:4,minWidth:52,minHeight:52,flexShrink:0}}>×</button>
  </div>
 </>;
}
