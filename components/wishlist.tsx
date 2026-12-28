'use client';
import {useEffect,useState} from 'react';
import {useLocale} from './language-toggle';
import Link from 'next/link';
import {getCart,setCart} from './storefront';
import {EmptyState} from './empty-state';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import CustomSelect from './custom-select';
import {addLimitFor} from '@/lib/cart-pool';
import {parseWishlist,toggleWishItem,wishItemKey,encodeWishShare,decodeWishShare,sortWishlist,type WishSort} from '@/lib/wishlist';
export type WishItem={id:string;title:string;price:number;image:string;variantId?:string;variantTitle?:string;addedAt?:number};
export const wishKey=(slug:string)=>`storvia-wishlist-${slug}`;
export function getWishlist(slug:string):WishItem[]{try{return parseWishlist(localStorage.getItem(wishKey(slug)))}catch{return[]}}
export const wishSyncedKey=(slug:string)=>`storvia-wishlist-synced-${slug}`;
export function setWishlist(slug:string,items:WishItem[]){localStorage.setItem(wishKey(slug),JSON.stringify(items));window.dispatchEvent(new Event('storvia-wishlist'));
 // Signed-in (flag set at account merge): keep the account copy in step so
 // the wishlist follows the customer across devices (C13). 401 = signed
 // out elsewhere: drop the flag, guest list keeps working locally.
 if(localStorage.getItem(wishSyncedKey(slug))==='1')
  fetch(`/api/s/${slug}/account`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'wishlist-set',items:items.map(i=>({id:i.id,variantId:i.variantId,price:i.price}))})})
   .then(r=>{if(r.status===401)localStorage.removeItem(wishSyncedKey(slug))}).catch(()=>{});}
/** On account load/sign-in: merge guest list into the account, replace the
 * local list with the server-resolved one, mark synced. Returns server list. */
export async function mergeWishlistWithAccount(slug:string):Promise<any[]|null>{
 try{
  const r=await fetch(`/api/s/${slug}/account`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'wishlist-merge',items:localStorage.getItem(wishSyncedKey(slug))==='1'?[]:getWishlist(slug).map(i=>({id:i.id,variantId:i.variantId,price:i.price}))})});
  if(!r.ok)return null;
  const d=await r.json();const list=Array.isArray(d.wishlist)?d.wishlist:[];
  localStorage.setItem(wishSyncedKey(slug),'1');
  // dec28-next35: keep the chosen variant — dropping it made the
  // local wishlist forget which size was saved after sign-in.
  localStorage.setItem(wishKey(slug),JSON.stringify(list.map((i:any)=>({id:i.productId,title:i.title,price:i.savedPrice||i.price,image:i.image||'',variantId:i.variantId||undefined,variantTitle:i.variantTitle||undefined}))));
  window.dispatchEvent(new Event('storvia-wishlist'));
  return list;
 }catch{return null}
}
export function toggleWishlist(slug:string,product:any):boolean{const r=toggleWishItem(getWishlist(slug),product);setWishlist(slug,r.list);return r.on}
function useWishlist(slug:string){const [items,setItems]=useState<WishItem[]>([]);useEffect(()=>{const f=()=>setItems(getWishlist(slug));const g=(e:StorageEvent)=>{if(e.key===wishKey(slug))f()};f();window.addEventListener('storvia-wishlist',f);window.addEventListener('storage',g);return()=>{window.removeEventListener('storvia-wishlist',f);window.removeEventListener('storage',g)}},[slug]);return items}
export function WishlistCount({slug}:{slug:string}){const items=useWishlist(slug);const {t}=useLocale();return <span>{t('wishlist')}{items.length?` (${items.length})`:''}</span>}
export function WishlistHeart({slug,product}:{slug:string;product:any}){const items=useWishlist(slug);const on=items.some(i=>wishItemKey(i)===wishItemKey({id:product.id,variantId:product.variantId}));
 return <><style>{`.sv-wish-heart{transition:transform .18s ease,color .18s ease,background .18s ease}.sv-wish-heart:hover{transform:scale(1.12)}.sv-wish-heart:active{transform:scale(.92)}.sv-wish-heart:focus-visible{outline:2px solid #65a30d;outline-offset:2px}@keyframes sv-wish-pop{0%{transform:scale(.6)}55%{transform:scale(1.35)}100%{transform:scale(1)}}.sv-wish-pop{display:inline-block;animation:sv-wish-pop .32s ease}@media (prefers-reduced-motion:reduce){.sv-wish-heart,.sv-wish-pop{transition:none;animation:none}}`}</style>
 <button type="button" className="sv-wish-heart" aria-label={on?'Pasandeeda se hataein':'Pasandeeda mein save karein'} aria-pressed={on} title={on?'Save hai':'Baad ke liye save karein'}
  onClick={e=>{e.preventDefault();e.stopPropagation();toggleWishlist(slug,product)}}
  style={{background:'rgba(255,255,255,.72)',backdropFilter:'blur(10px) saturate(1.4)',WebkitBackdropFilter:'blur(10px) saturate(1.4)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 4px 14px rgba(0,0,0,.12)',borderRadius:999,width:52,height:52,padding:0,display:'grid',placeItems:'center',cursor:'pointer',color:on?'#e11d48':'#64748b'}}><span key={String(on)} className={on?'sv-wish-pop':undefined} style={{display:'grid',placeItems:'center'}}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill={on?'currentColor':'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 000-7.8z"/></svg></span></button></>}
export type CatalogItem={id:string;title:string;price:number;priceRange?:boolean;image:string;stock:number;variants?:any[];ratingAverage?:number;reviewCount?:number;kind?:string;requiresShipping?:boolean;weightKg?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null};
type LiveItem=WishItem&{stock:number;savedPrice:number;variants:any[];ratingAverage:number;reviewCount:number;priceRange?:boolean;kind?:string;requiresShipping?:boolean;weightKg?:number;minPrice?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null};
export function WishlistViewFull({slug,currency,catalog}:{slug:string;currency:string;catalog?:CatalogItem[]}){
 // Rs/PKR whole rupees only — wishlist was the last place showing paisa decimals.
 const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
 const saved=useWishlist(slug);const [msg,setMsg]=useState('');const confirmDialog=useConfirm();
 const [resolved,setResolved]=useState<CatalogItem[]|null>(catalog||null);
 const [sort,setSort]=useState<WishSort>('saved');
 const [variantPick,setVariantPick]=useState<Record<string,string>>({});const [shareUrl,setShareUrl]=useState('');
 // Share-link import: ?share=id~variant,id — merge into this browser's list.
 useEffect(()=>{try{const share=new URLSearchParams(window.location.search).get('share');
   const incoming=decodeWishShare(share);if(!incoming.length)return;
   const cur=getWishlist(slug);const have=new Set(cur.map(wishItemKey));
   const add=incoming.filter(i=>!have.has(wishItemKey(i)))
     .map(i=>({id:i.id,title:'',price:0,image:'',variantId:i.variantId,addedAt:Date.now()}));
   if(add.length){setWishlist(slug,[...cur,...add]);setMsg(`${add.length} shared item aapki wishlist mein daal diye hain.`)}
   window.history.replaceState(null,'',window.location.pathname);
  }catch{}},[slug]);
 // Resolve saved ids against the live catalog (bounded resolver endpoint —
 // the page no longer ships the whole catalog). Offline: snapshot fallback.
 const savedIds=saved.map(i=>i.id).join(',');
 useEffect(()=>{if(catalog||!saved.length)return;let live=true;
  fetch(`/api/s/${slug}/wishlist`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({ids:[...new Set(saved.map(i=>i.id))]})})
  .then(r=>r.ok?r.json():null).then(d=>{if(live&&d&&!d.disabled)setResolved(d.products||[])})
  .catch(()=>{});
  return()=>{live=false}},[slug,savedIds]); // eslint-disable-line
 const liveMap=resolved?new Map(resolved.map(c=>[c.id,c])):null;
 const items: LiveItem[]=saved.flatMap((i):LiveItem[]=>{
  if(!liveMap)return[{...i,stock:1,savedPrice:i.price,variants:[],ratingAverage:0,reviewCount:0}];
  const c=liveMap.get(i.id);if(!c)return[];
  const v=i.variantId?(c.variants||[]).find((x:any)=>x.id===i.variantId):undefined;
  return[{...i,title:c.title,price:v?v.price:c.price,priceRange:!!c.priceRange,image:(v&&v.image)||c.image,
   stock:v?(v.trackStock===false||String(v.backorder||'').startsWith('allow')?Math.max(1,v.stock):v.stock):c.stock,
   savedPrice:i.price||c.price,variants:c.variants||[],kind:c.kind,requiresShipping:c.requiresShipping,weightKg:c.weightKg,minPrice:c.price,preorderReleaseAt:c.preorderReleaseAt,preorderDepositPercent:c.preorderDepositPercent,
   ratingAverage:c.ratingAverage||0,reviewCount:c.reviewCount||0}]});
 useEffect(()=>{if(liveMap&&items.length!==saved.length)
  setWishlist(slug,saved.filter(i=>liveMap.has(i.id)))},[slug,saved.length,items.length]); // eslint-disable-line
 const keep=(list:LiveItem[])=>list.map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image,variantId:x.variantId,variantTitle:x.variantTitle,addedAt:x.addedAt}));
 // Real purchasable cap for the chosen variant (backorder/untracked = 99).
 const capOf=(i:LiveItem,v:any)=>v?(v.trackStock===false||String(v.backorder||'').startsWith('allow')?99:Math.max(0,v.stock)):Math.max(0,i.stock);
 // dec28-next29: the variant the shopper actually picked (picker wins over
 // the saved one) drives price/total/button truth. Before, picking an
 // in-stock size after the saved size sold out left "Cart mein daalein"
 // disabled, the card/total kept the cheapest price, and move-all told
 // the shopper to choose a variant they had already chosen.
 const effVariant=(i:LiveItem)=>{const pickId=variantPick[wishItemKey(i)]||i.variantId||'';
  return (i.variants||[]).find((x:any)=>x.id===pickId)};
 const anyBuyable=(i:LiveItem)=>i.variants.length?i.variants.some((v:any)=>capOf(i,v)>0):i.stock>0;
 // dec28-next35: a sold-out chosen variant keeps ITS price beside its
 // name — falling back to the cheapest other variant priced the named
 // size with a size the shopper did not pick.
 const effPrice=(i:LiveItem)=>{const v=effVariant(i);
  return v?v.price:(i.minPrice??i.price)};
 const effRange=(i:LiveItem)=>{const v=effVariant(i);
  return !v&&!!i.priceRange}; // chosen variant = its own fixed price
 // Cart line with kind/shipping/weight truth: a digital wishlist item
 // entered the cart as a delivery item (free-shipping goal + delivery
 // rows) until cart revalidation happened to fix it.
 // dec28-next30: deposit preorder moves at the advance (balance on the
 // line) — full price here made cart revalidation claim "qeemat badal
 // gayi" and hid the release balance. Card still shows full price.
 const depPct=(i:LiveItem)=>i.preorderReleaseAt&&new Date(i.preorderReleaseAt)>new Date()&&i.preorderDepositPercent!=null?Math.min(100,Math.max(0,i.preorderDepositPercent)):null;
 const cartLine=(i:LiveItem,v:any,cap:number)=>{const full=v?v.price:i.price;const pct=depPct(i);
  const adv=pct==null?full:Math.round(full*pct)/100;
  return {productId:i.id,variantId:v?.id,title:i.title,
  variant:v?.title||'',price:adv,preorderBalance:pct!=null&&full>adv?Math.round((full-adv)*100)/100:undefined,preorderReleaseAt:pct!=null?String(i.preorderReleaseAt):undefined,image:(v&&v.image)||i.image,quantity:1,maxQuantity:cap,
  kind:i.kind,weightKg:['digital','membership'].includes(i.kind||'')?0:(v&&v.weightKg>0?v.weightKg:(i.weightKg||0)),
  requiresShipping:!['digital','membership'].includes(i.kind||'')&&(!v||v.requiresShipping!==false)&&i.requiresShipping!==false}};
 const move=(i:LiveItem)=>{
  const v=effVariant(i);
  if(i.variants.length>1&&!v){setMsg(`Pehle "${i.title}" ka variant chunein, phir cart mein daalein.`);return}
  const cap=capOf(i,v);
  if(cap<=0){setMsg(anyBuyable(i)
   ?`"${i.title}"${v?` (${v.title})`:''} ka stock khatam hai — upar se doosra variant chunein, phir cart mein daalein.`
   :`"${i.title}"${v?` (${v.title})`:''} sold out hai — wishlist mein hi rakha hai, stock aaye to yahin se cart mein daal lein.`);return}
  const cart=getCart(slug);
  // dec28-next38: merge only into the ONE-TIME line — finding any line
  // merged into a subscription line and repriced it to the one-time
  // price while keeping its plan. Subscription qty also draws the
  // same stock pool (next37), so it shrinks what can move.
  const f=cart.find(c=>c.productId===i.id&&(c.variantId||'')===(v?.id||'')&&!c.sellingPlanId);
  const otherQty=cart.filter(c=>c!==f&&c.productId===i.id&&(c.variantId||'')===(v?.id||'')).reduce((a,c)=>a+c.quantity,0);
  const limit=addLimitFor(cart,f,cap,i.kind==='bundle'?null:i.id+':'+(v?.id||''),otherQty); // dec28-next39 bundle pool
  // Cart already holds every available piece: do not claim a move, and
  // do not drop it from the wishlist for nothing.
  if(limit<=0||(f&&f.quantity>=limit)){setMsg(`Cart mein pehle se hi "${i.title}" ka sara stock (${cap}) hai${otherQty?' — bundle/subscription wali cheez bhi ek hi stock se aati hai':''} — aur nahi daala gaya. Wishlist mein rakha hai.`);return}
  if(f){f.quantity=Math.min(limit,f.quantity+1);Object.assign(f,cartLine(i,v,cap),{quantity:f.quantity})}
  else cart.push(cartLine(i,v,cap));
  setCart(slug,cart);
  setWishlist(slug,keep(items.filter(x=>wishItemKey(x)!==wishItemKey(i))));
  setMsg(`"${i.title}" cart mein daal diya hai.`);
  toast.success(`"${i.title}" cart mein daal diya hai.`,{action:{label:'Cart dekhein',href:`/s/${slug}/cart`}})};
 if(!items.length)return <EmptyState kind="wishlist" headingLevel={2} title="Pasandeeda khaali hai" description="Kisi product par dil (♡) dabayein — woh yahan save ho jayega, baad mein araam se order kar lein." action={{label:'Shopping karein',href:`/s/${slug}/shop`}}>{msg&&<div className="success" role="status" aria-live="polite" style={{overflowWrap:'anywhere'}}>{msg} <Link href={`/s/${slug}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px',fontWeight:800}}>Cart dekhein</Link></div>}</EmptyState>;
 const shown=sortWishlist(items,sort).map(i=>({...i,_price:effPrice(i),_range:effRange(i),_buyable:anyBuyable(i),_eff:effVariant(i)}));
 // Kul = only what "Sab cart mein daalein" can actually move now
 // (chosen variant buyable / no choice needed), at the advance for
 // deposit preorders — full-price kul beside an advance-only cart
 // read as money due today.
 const readyItems=items.filter(i=>{const v=effVariant(i);
  return anyBuyable(i)&&(i.variants.length<=1||(!!v&&capOf(i,v)>0))});
 const advOf=(i:LiveItem)=>{const pct=depPct(i);return pct==null?effPrice(i):Math.round(effPrice(i)*pct)/100};
 const total=readyItems.reduce((a,i)=>a+advOf(i),0);
 const totalBalance=readyItems.reduce((a,i)=>a+(effPrice(i)-advOf(i)),0);
 const soldOut=items.some(i=>!anyBuyable(i));
 const drops=items.filter(i=>!effVariant(i)&&i.savedPrice>effPrice(i)).length;
 const share=async()=>{const url=`${window.location.origin}/s/${slug}/wishlist?share=${encodeWishShare(saved)}`;
  try{if(navigator.share){await navigator.share({title:'Meri pasandeeda',url});return}}catch{}
  try{await navigator.clipboard.writeText(url);setShareUrl('');setMsg('Wishlist ka link copy ho gaya — jo bhi kholega, ye items apni wishlist mein daal sakega.')}
  catch{setShareUrl(url);setMsg('Link copy nahi ho saka — neeche wale box se long-press karke copy kar lein.')}};
 return <div>{msg&&<div className="success" role="status" aria-live="polite" style={{marginBottom:14,overflowWrap:'anywhere'}}>{msg} <Link href={`/s/${slug}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px',fontWeight:800}}>Cart dekhein</Link>
  {shareUrl&&<input readOnly value={shareUrl} aria-label="Wishlist link — long-press karke copy karein" onFocus={e=>e.currentTarget.select()}
   style={{display:'block',width:'100%',minHeight:52,fontSize:16,marginTop:10,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(17,24,39,.18)',background:'rgba(255,255,255,.9)',color:'#111827'}}/>}</div>}
  <div className="row between" style={{marginBottom:14,flexWrap:'wrap',gap:10}}><span className="muted">{items.length} save ki hui cheez{items.length>1?'ein':''} · {readyItems.length<items.length?'cart mein ja sakne wali cheezon ka kul':'kul'} {fmt(total)}{totalBalance>0?` (is mein pre-order ki aaj wali rakam shamil hai — baaki ${fmt(totalBalance)} release par alag)`:''}{readyItems.some(i=>effRange(i))?' se shuru (option ke hisaab se zyada ho sakta hai)':''}{drops?` · ♥ ${drops} ki qeemat kam ho gayi hai`:''}</span>
  <span className="row" style={{gap:8,flexWrap:'wrap'}}>
  <CustomSelect className="input" style={{width:'auto',minHeight:52}} value={sort} aria-label="Pasandeeda ki tarteeb"
   onChange={(e:any)=>setSort(e.target.value)}>
   <option value="saved">Haal mein save ki hui</option><option value="drops">Sab se zyada qeemat kam</option>
   <option value="price-asc">Qeemat: kam se zyada</option><option value="price-desc">Qeemat: zyada se kam</option>
   <option value="title">Naam A–Z</option></CustomSelect>
  <button className="btn secondary small" style={{minHeight:52}} onClick={share}>Pasandeeda share karein</button>
  <button className="btn small" style={{minHeight:52}} disabled={!items.some(i=>anyBuyable(i))} onClick={()=>{
   const ready=items.filter(i=>{const v=effVariant(i);
    return anyBuyable(i)&&(i.variants.length<=1||(!!v&&capOf(i,v)>0))});
   const needVariant=items.filter(i=>anyBuyable(i)&&!ready.includes(i));
   const moved:LiveItem[]=[];let capped=0;
   ready.forEach(i=>{const v=effVariant(i)||i.variants[0];const cap=capOf(i,v);const cart=getCart(slug);
    const f=cart.find(c=>c.productId===i.id&&(c.variantId||'')===(v?.id||'')&&!c.sellingPlanId);
    const otherQty=cart.filter(c=>c!==f&&c.productId===i.id&&(c.variantId||'')===(v?.id||'')).reduce((a,c)=>a+c.quantity,0);
    const limit=addLimitFor(cart,f,cap,i.kind==='bundle'?null:i.id+':'+(v?.id||''),otherQty); // dec28-next39 bundle pool
    if(limit<=0||(f&&f.quantity>=limit)){capped++;return}
    if(f){f.quantity=Math.min(limit,f.quantity+1);Object.assign(f,cartLine(i,v,cap),{quantity:f.quantity})}
    else cart.push(cartLine(i,v,cap));
    setCart(slug,cart);moved.push(i)});
   setWishlist(slug,keep(items.filter(i=>!moved.includes(i))));
   const m=`${moved.length} item cart mein daal diye.${capped?` ${capped} ka stock cart mein pehle se poora hai — woh wishlist mein rakhe hain.`:''}${needVariant.length?` ${needVariant.length} ke liye pehle available variant chunein.`:''}${soldOut?' Sold-out items wishlist mein saved rahenge.':''}`;
   setMsg(m);toast.success(m,{action:{label:'Cart dekhein',href:`/s/${slug}/cart`}})}}>Sab cart mein daalein</button>
  <button className="btn secondary small" style={{minHeight:52}} onClick={async()=>{if(!(await confirmDialog({title:'Pasandeeda khaali kar dein?',danger:true,description:`Save ki hui ${items.length} cheez${items.length>1?'ein':''} hat jayengi. Foran wapas bhi le sakte hain.`,confirmLabel:'Haan, khaali karein',cancelLabel:'Rehne dein'})))return;const snapshot=keep(items);setWishlist(slug,[]);setMsg('Pasandeeda khaali kar di hai.');toast.info('Pasandeeda khaali kar di hai.',{action:{label:'Wapas lein',onClick:()=>setWishlist(slug,snapshot)}})}}>Sab hataein</button></span></div>
  <div className="grid grid4">{shown.map(i=><div className="product-card" key={wishItemKey(i)}>
   {i.image?<img src={i.image} alt={i.title} loading="lazy"/>:<img src="/product-placeholder.webp" alt="" aria-hidden="true" width={800} height={600} loading="lazy" decoding="async"/>}
   <div className="product-body"><b style={{overflowWrap:'anywhere'}}>{i.title}</b>{(i._eff?.title||i.variantTitle)&&<span className="muted"> · {i._eff?.title||i.variantTitle}</span>}{!i._buyable?<span className="pill" style={{marginLeft:8}}>Stock khatam</span>
    :i._eff&&capOf(i,i._eff)<=0?<span className="pill" style={{marginLeft:8}}>Ye variant khatam — doosra chunein</span>:null}
   {i.reviewCount>0&&<div className="muted" style={{marginTop:4}}><span className="stars">{'★'.repeat(Math.round(i.ratingAverage))}{'☆'.repeat(5-Math.round(i.ratingAverage))}</span> {i.ratingAverage.toFixed(1)} ({i.reviewCount})</div>}
   <div className="muted">{fmt(i._price)}{i._range?' se shuru — size / option par qeemat badal sakti hai':''}{depPct(i)!=null&&depPct(i)!<100?<span style={{display:'block',color:'#b45309',fontWeight:600}}>{Math.round(i._price*depPct(i)!)/100>0?`Pre-order: advance ${fmt(Math.round(i._price*depPct(i)!)/100)}${i._range?' se shuru':''}, baaki ${i._range?'option ke hisaab se ':''}${fmt(i._price-Math.round(i._price*depPct(i)!)/100)}${i._range?' se shuru':''} release par`:`Pre-order: abhi advance nahi hai — kul ${fmt(i._price)}${i._range?' se shuru':''} release par dene honge`}</span>:null}</div>{!i._eff&&i.savedPrice>i._price?<div style={{marginTop:4}}><span className="pill" style={{background:'linear-gradient(135deg,#ecfccb,#d9f99d)',border:'1px solid rgba(132,204,22,.45)',color:'#3f6212',fontWeight:700}}>Qeemat kam ho gayi · pehle {fmt(i.savedPrice)}</span></div>:!i._eff&&i.savedPrice<i._price?<div className="muted" style={{marginTop:4,fontSize:13}}>Save karne ke baad qeemat barh gayi — pehle {fmt(i.savedPrice)} thi</div>:null}
   {i.variants.length>1&&<CustomSelect className="input" style={{marginTop:10,minHeight:52}} aria-label={`${i.title} ka variant chunein`}
     value={variantPick[wishItemKey(i)]||i.variantId||''}
     onChange={(e:any)=>setVariantPick({...variantPick,[wishItemKey(i)]:e.target.value})}>
     <option value="">Variant chunein…</option>
     {i.variants.map((v:any)=><option key={v.id} value={v.id} disabled={capOf(i,v)<=0}>
      {v.title} — {fmt(Number(v.price))}{capOf(i,v)<=0?' (stock khatam)':''}</option>)}
    </CustomSelect>}
   <div className="row" style={{marginTop:10,flexWrap:'wrap',gap:8}}><Link className="btn small" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/product/${i.id}`}>Dekhein</Link>
   <button className="btn small" style={{minHeight:52}} disabled={!i._buyable} onClick={()=>move(i)}>Cart mein daalein</button>
   <button className="btn danger small" style={{minHeight:52}} onClick={()=>{setWishlist(slug,keep(items.filter(x=>wishItemKey(x)!==wishItemKey(i))));toast.info(`${i.title} pasandeeda se hata diya.`,{action:{label:'Wapas lein',onClick:()=>{const cur=getWishlist(slug);if(!cur.some(x=>wishItemKey(x)===wishItemKey(i)))setWishlist(slug,[...cur,...keep([i])])}}})}}>Hataein</button></div>
   </div></div>)}</div></div>}
