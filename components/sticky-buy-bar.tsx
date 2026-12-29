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
export function StickyBuyBar({slug,product,currency='Rs',accent}:{slug:string;product:any;currency?:string;accent?:string}){
 const router=useRouter();
 const variants:any[]=(product.variants||[]).filter((v:any)=>v.active!==false);
 const realVariants=variants.length>1;
 const [variantId,setVariantId]=useState(defaultVariant(variants)?.id||'');
 const [qty,setQty]=useState(1);
 const [msg,setMsg]=useState('');const addLock=useRef(0);
 const [typeInfo,setTypeInfo]=useState<any>(null);const [planId,setPlanId]=useState('');
 // dec28-next25: mirror AddToCart kind/preorder-deposit/plans — sticky
 // said "Stock khatam" + disabled for digital/membership/preorder at
 // stock 0, showed full price for deposit preorders, dropped plan/kind.
 useEffect(()=>{let live=true;
  fetch(`/api/s/${slug}/product-types?productId=${product.id}`).then(r=>r.ok?r.json():null)
   .then(d=>{if(live&&d)setTypeInfo(d)}).catch(()=>{});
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

 // Measure the real bar height for the spacer: on phones the bar wraps to
 // 2-3 rows (variant + qty + two CTAs), far taller than a fixed 96px, so
 // the old spacer let it cover footer/related content at page end.
 useEffect(()=>{
  const el=barRef.current;if(!el||typeof ResizeObserver==='undefined')return;
  const ro=new ResizeObserver(()=>{const h=el.offsetHeight+24;
   setBarH(prev=>prev===h?prev:h);});
  ro.observe(el);return()=>ro.disconnect();
 },[dismissed]);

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
 const variant=variants.find((v:any)=>v.id===variantId);
 const kind=typeInfo?.kind||product.kind||'physical';
 const preorderAt=typeInfo?.preorderReleaseAt||product.preorderReleaseAt;
 const isPreorder=!!preorderAt&&new Date(preorderAt)>new Date();
 const virtual=['digital','membership'].includes(kind)||isPreorder;
 const plan=(typeInfo?.plans||[]).find((pl:any)=>pl.id===planId&&(!pl.variantId||pl.variantId===variantId))||null;
 const basePrice=variant?variant.price:product.price;
 const depositPct=typeInfo?.preorderDepositPercent??product.preorderDepositPercent??null; // dec28-next33: server prop, not fetch-only
 const price=plan?(plan.trialDays>0?0:Math.round(basePrice*(1-Math.min(90,plan.discountPercent||0)/100)*100)/100)
  :isPreorder&&depositPct!=null?Math.round(basePrice*depositPct)/100
  :basePrice;
 const stock=variant?variant.stock:product.stock;
 const bc=bundleCap({...product,kind}); // dec28-next34: component stock
 // dec29-next48: sab variants inactive = checkout reject (base price par
 // buyable jhoot tha); no-variant backorder/untracked buyable hai.
 const deadVariants=(product.variants||[]).length>0&&variants.length===0;
 const buyable=!deadVariants&&(virtual?true:bc!==undefined?bc>0:(variant?isPurchasable(variant):isPurchasable({stock,trackStock:product.trackStock,backorder:product.backorder} as any)));
 const capQty=deadVariants?0:virtual?99:bc!==undefined?bc:(variant?purchasableCap(variant):purchasableCap({stock,trackStock:product.trackStock,backorder:product.backorder} as any));
 // dec28-next30: deposit advance, not full price (see AddToCart) —
 // label the balance, suppress the invented compare-at sale.
 const preorderBalance=isPreorder&&depositPct!=null
  ?Math.max(0,Math.round((basePrice-Math.round(basePrice*depositPct)/100)*100)/100):0;
 const compareAtRaw=variant?(variant.compareAt??(variants.length>1?null:product.compareAt)):product.compareAt;const compareAt=buyable&&!preorderBalance&&!plan&&compareAtRaw&&compareAtRaw>price?compareAtRaw:null; // dec29-next47: plan/trial sale invention
 const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`;

 function add(goCheckout=false){
  if(!buyable)return;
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
  if(cap<=0||already>=cap){setMsg(cap<=0?'Is cheez ka sara stock pehle hi cart mein hai — bundle aur subscription wali cheez bhi ek hi stock se aati hai.':'Available sab cheezein pehle hi cart mein hain.');return}
  const added=Math.min(qty,cap-already);
  if(found){found.quantity=already+added;found.maxQuantity=capQty;found.price=price;found.planLabel=plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined;found.preorderBalance=preorderBalance||undefined;found.preorderReleaseAt=isPreorder?String(preorderAt):undefined}
  else items.push({productId:product.id,variantId:variantId||undefined,
   sellingPlanId:plan?.id||undefined,
   planLabel:plan?`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`:undefined,
   kind,title:product.title,
   variant:realVariants?(variant?.title||''):'',price,image:variant?.image||featuredImage(product),quantity:added,maxQuantity:capQty,preorderBalance:preorderBalance||undefined,preorderReleaseAt:isPreorder?String(preorderAt):undefined,
   weightKg:['digital','membership'].includes(kind)?0:(variant?.weightKg>0?variant.weightKg:(product.weightKg||0)),
   requiresShipping:!['digital','membership'].includes(kind)&&variant?.requiresShipping!==false&&product.requiresShipping!==false});
  setCart(slug,items);
  setMsg(added<qty?`Sirf ${added} aur dal sakay — stock itna hi hai, cart mein kul ${already+added} ho gaye.`:'Cart mein dal diya.');
  if(goCheckout){const others=items.some(i=>!(i.productId===product.id&&(i.variantId||'')===variantId&&(i.sellingPlanId||'')===(plan?.id||'')));
   router.push(`/s/${slug}/${others?'cart':'checkout'}`)}
 }

 if(dismissed)return null;
 return <>
  {/* Spacer so the fixed bar never covers footer content. */}
  {visible&&<div aria-hidden style={{height:barH}}/>}
  {/* inert+visibility while hidden: opacity/translate alone left the
      variant select and CTA buttons keyboard-focusable off-screen. */}
  <div ref={barRef} className="sticky-buy" role="region" aria-label={`Buy ${product.title}`}
   inert={!visible} aria-hidden={!visible}
   style={{position:'fixed',left:12,right:12,bottom:'calc(12px + env(safe-area-inset-bottom))',zIndex:60,
    maxWidth:920,margin:'0 auto',display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',
    transform:visible?'translateY(0)':'translateY(140%)',opacity:visible?1:0,
    visibility:visible?'visible':'hidden',
    pointerEvents:visible?'auto':'none',
    transition:visible?'transform .35s ease,opacity .35s ease,visibility 0s'
      :'transform .35s ease,opacity .35s ease,visibility 0s linear .35s'}}>
   {product.image&&<img src={product.image} alt="" style={{width:48,height:48,objectFit:'cover',borderRadius:10,flexShrink:0}}/>}
   <div style={{minWidth:120,flex:'1 1 160px'}}>
    <b style={{display:'block',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{product.title}</b>
    <span className="row" style={{gap:8,flexWrap:'wrap'}}>
     <b style={accent?{color:accent}:undefined}>{fmt(price)}</b>
     {compareAt&&<s className="muted">{fmt(compareAt)}</s>}
     <span className="muted">{!buyable?'Stock khatam hai':preorderBalance>0?(plan?`pre-order ke baaki ${fmt(preorderBalance)} release par alag`:price>0?`advance hai — baaki ${fmt(preorderBalance)} release par`:`abhi advance nahi — kul ${fmt(preorderBalance)} release par`):isPreorder?'Pre-order hai':kind==='digital'?'Download payment/confirm ke baad — email lazmi':kind==='membership'?'Membership payment/confirm ke baad — email lazmi':'Stock mein hai'}{plan?(plan.trialDays?` · subscription, pehle ${plan.trialDays} din muft trial — aaj paisay nahi`:' · subscription'):''}</span>
    </span>
    {msg&&<span role="status" style={{display:'block',fontSize:13}}>{msg} <Link href={`/s/${slug}/cart`} style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:52}}>Cart dekhein</Link></span>}
   </div>
   {realVariants&&<CustomSelect className="input" aria-label="Variant" value={variantId}
     style={{width:'auto',maxWidth:'min(180px,100%)',minHeight:52,fontSize:16}}
     onChange={e=>{setVariantId(e.target.value);setQty(1);setMsg('');
      window.dispatchEvent(new CustomEvent('storvia-variant-select',{detail:{productId:product.id,variantId:e.target.value}}));
      const v=variants.find((x:any)=>x.id===e.target.value);
      window.dispatchEvent(new CustomEvent('storvia-variant-image',{detail:{image:v?.image||'',variantTitle:v?.title||''}}));}}>
    {variants.map((v:any)=><option key={v.id} value={v.id} disabled={!(virtual||(bc!==undefined?bc>0:isPurchasable(v)))}>
     {v.title} — {fmt(v.price)}{isPreorder&&depositPct!=null&&depositPct<100?' kul qeemat':''}{!(virtual||(bc!==undefined?bc>0:isPurchasable(v)))?' (stock khatam)':''}</option>)}
   </CustomSelect>}
   <div className="row" style={{gap:6,alignItems:'center'}}>
    <button type="button" className="btn secondary" style={{minWidth:52,minHeight:52,justifyContent:'center',padding:'8px 0'}} aria-label="Quantity kam karein"
     disabled={!buyable||qty<=1} onClick={()=>setQty(Math.max(1,qty-1))}>−</button>
    <span aria-label="Quantity (kitne)" style={{minWidth:24,textAlign:'center',fontWeight:700}}>{qty}</span>
    <button type="button" className="btn secondary" style={{minWidth:52,minHeight:52,justifyContent:'center',padding:'8px 0'}} aria-label="Quantity barhayein"
     disabled={!buyable||qty>=Math.max(1,capQty)} onClick={()=>setQty(Math.min(Math.max(1,capQty),qty+1))}>+</button>
   </div>
   <button type="button" className="btn" style={{minHeight:52,flex:'1 1 130px',justifyContent:'center'}} disabled={!buyable} onClick={()=>add(false)}>
    {!buyable?'Stock khatam':'Cart mein dalein'}</button>
   <button type="button" className="btn secondary" style={{minHeight:52,flex:'1 1 130px',justifyContent:'center'}} disabled={!buyable} onClick={()=>add(true)}>Abhi khareedein</button>
   <button type="button" aria-label="Yeh bar band karein" onClick={()=>setDismissed(true)}
    style={{background:'none',border:'none',cursor:'pointer',fontSize:18,lineHeight:1,color:'inherit',
     padding:4,minWidth:52,minHeight:52,flexShrink:0}}>×</button>
  </div>
 </>;
}
