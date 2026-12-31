'use client';
import {useEffect,useState} from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import {useLocale} from './language-toggle';
import Link from 'next/link';
import {getCart,setCart} from './storefront';
import {EmptyState} from './empty-state';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import CustomSelect from './custom-select';
import {SafeImage} from './safe-image'; // dec30-next106 tooti wishlist photo broken icon thi
import {addLimitFor} from '@/lib/cart-pool';
import {parseWishlist,toggleWishItem,wishItemKey,encodeWishShare,decodeWishShare,sortWishlist,type WishSort} from '@/lib/wishlist';
import {isOffValue} from '@/lib/validation'; // dec29-next74 band variant
import {LiquidHeart} from './shopper-micro'; // dec31-next142 liquid heart
export type WishItem={id:string;title:string;price:number;image:string;variantId?:string;variantTitle?:string;addedAt?:number};
export const wishKey=(slug:string)=>`storvia-wishlist-${slug}`;
export function getWishlist(slug:string):WishItem[]{try{return parseWishlist(localStorage.getItem(wishKey(slug)))}catch{return[]}}
export const wishSyncedKey=(slug:string)=>`storvia-wishlist-synced-${slug}`;
export function setWishlist(slug:string,items:WishItem[]){const storageFail=()=>{try{localStorage.setItem(wishKey(slug),JSON.stringify(items));return false}catch{return true}};if(storageFail()){toast.error('Is browser mein wishlist save nahi ho rahi — private/incognito setting band karke dobara try karein. Paisay nahi katay.');return false}window.dispatchEvent(new Event('storvia-wishlist'));
 // Signed-in (flag set at account merge): keep the account copy in step so
 // the wishlist follows the customer across devices (C13). 401 = signed
 // out elsewhere: drop the flag, guest list keeps working locally.
 let synced=false;try{synced=localStorage.getItem(wishSyncedKey(slug))==='1'}catch{}
 if(synced)
  shopperFetch(`/api/s/${encodeURIComponent(slug)}/account`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'wishlist-set',items:items.map(i=>({id:i.id,variantId:i.variantId,price:i.price}))})})
   // dec29-next66: account sync fail khamosh tha — doosray phone par
   // purani list, aur re-login merge usi purani ko wapas la sakta tha.
   .then(async r=>{const d=r.ok?await r.json().catch(()=>null):null; // dec30-next86 ok:'false'/disabled echo par sync kamyab samjha jata tha
    if(r.status===401)try{localStorage.removeItem(wishSyncedKey(slug))}catch{}
    else if(!r.ok||d?.ok===false||d?.disabled===true)toast.error(d?.disabled===true?'Is store par wishlist ab band hai — is phone wali list waisi hi rakhi hai, account mein sync nahi hui. Paisay nahi katay.':'Wishlist is phone par save hai, lekin account mein sync nahi hua — doosray phone par purani list dikh sakti hai. Kuch dair baad wishlist mein koi tabdeeli karke dobara try karein. Paisay nahi katay.')})
   .catch(()=>toast.error('Wishlist is phone par save hai, lekin account mein sync nahi hua — doosray phone par purani list dikh sakti hai. Internet check karke wishlist mein koi tabdeeli karke dobara try karein. Paisay nahi katay.'));return true}
/** On account load/sign-in: merge guest list into the account, replace the
 * local list with the server-resolved one, mark synced. Returns server list. */
export async function mergeWishlistWithAccount(slug:string):Promise<any[]|null>{
 try{
  const r=await shopperFetch(`/api/s/${encodeURIComponent(slug)}/account`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'wishlist-merge',items:localStorage.getItem(wishSyncedKey(slug))==='1'?[]:getWishlist(slug).map(i=>({id:i.id,variantId:i.variantId,price:i.price}))})});
  if(!r.ok)return null;
  const d=await r.json();
  // dec29-next69: wishlist band honay par khaali echo guest list mita deta tha
  if(d.ok===false){toast.error('Account wali wishlist check tay nahi hui — is phone wali list waisi hi rakhi hai. Page dobara kholein, paisay nahi katay.',{duration:9000});return null} // dec30-next86 ok:'false' echo guest list badal deta tha
  if(d.disabled===true){toast.error('Is store par wishlist ab band hai — is phone wali list waisi hi rakhi hai, account mein sync nahi hui. Paisay nahi katay.',{duration:9000});return null}
  if(!Array.isArray(d.wishlist)){toast.error('Account wali wishlist check tay nahi hui — is phone wali list waisi hi rakhi hai. Page dobara kholein, paisay nahi katay.',{duration:9000});return null}
  // dec29-next76: corrupt merge echo guest list par garbage
  // (object naam, negative qeemat, bina id) likh deta tha.
  const saneAmtW=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  if(d.wishlist.some((i:any)=>!i||typeof i.productId!=='string'||!i.productId||typeof i.title!=='string'||!i.title||!saneAmtW(i.price)||(i.savedPrice!=null&&!saneAmtW(i.savedPrice)))){
   toast.error('Account wali wishlist check tay nahi hui — is phone wali list waisi hi rakhi hai. Page dobara kholein, paisay nahi katay.',{duration:9000});return null}
  const list=d.wishlist.map((i:any)=>({...i,image:typeof i.image==='string'?i.image:'',variantId:typeof i.variantId==='string'&&i.variantId?i.variantId:undefined,variantTitle:typeof i.variantTitle==='string'?i.variantTitle:undefined})); // dec30-next78 object image/variantTitle stored crash tha
  // dec29-next67: merge save fail khamosh null tha — account wali list
  // gayab, shopper samajhta wishlist khaali / sync ho gayi.
  // dec28-next35: keep the chosen variant — dropping it made the
  // local wishlist forget which size was saved after sign-in.
  // dec29-next69: pehle list save verify, phir synced flag — flag pehle
  // lag jaye aur list save fail ho to agli tabdeeli account ko purani
  // list se overwrite kar sakti thi.
  try{const lv=JSON.stringify(list.map((i:any)=>({id:i.productId,title:i.title,price:i.savedPrice||i.price,image:i.image||'',variantId:i.variantId||undefined,variantTitle:i.variantTitle||undefined})));
   localStorage.setItem(wishKey(slug),lv);
   if(localStorage.getItem(wishKey(slug))!==lv)throw new Error('save')}catch{
   toast.error('Account wali wishlist is phone par save nahi ho saki — is browser mein wishlist save nahi ho rahi, private/incognito setting band karke page dobara kholein. Account mein list mehfooz hai. Paisay nahi katay.',{duration:9000});
   return list}
  try{localStorage.setItem(wishSyncedKey(slug),'1');
   if(localStorage.getItem(wishSyncedKey(slug))!=='1')throw new Error('save')}catch{
   toast.error('Account wali wishlist is phone par save nahi ho saki — is browser mein wishlist save nahi ho rahi, private/incognito setting band karke page dobara kholein. Account mein list mehfooz hai. Paisay nahi katay.',{duration:9000});
   return list}
  window.dispatchEvent(new Event('storvia-wishlist'));
  return list;
 }catch{return null}
}
export function toggleWishlist(slug:string,product:any):boolean{const r=toggleWishItem(getWishlist(slug),product);setWishlist(slug,r.list);return r.on}
function useWishlist(slug:string){const [items,setItems]=useState<WishItem[]>([]);useEffect(()=>{const f=()=>setItems(getWishlist(slug));const g=(e:StorageEvent)=>{if(e.key===wishKey(slug))f()};f();window.addEventListener('storvia-wishlist',f);window.addEventListener('storage',g);return()=>{window.removeEventListener('storvia-wishlist',f);window.removeEventListener('storage',g)}},[slug]);return items}
export function WishlistCount({slug}:{slug:string}){const items=useWishlist(slug);const {t}=useLocale();return <span>{t('wishlist')}{items.length?` (${items.length})`:''}</span>}
export function WishlistHeart({slug,product,preview}:{slug:string;product:any;preview?:boolean}){const items=useWishlist(slug);const on=items.some(i=>wishItemKey(i)===wishItemKey({id:product.id,variantId:product.variantId}));
 const heartStyle:React.CSSProperties={background:'rgba(255,255,255,.72)',backdropFilter:'blur(10px) saturate(1.4)',WebkitBackdropFilter:'blur(10px) saturate(1.4)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 4px 14px rgba(0,0,0,.12)',borderRadius:999,width:52,height:52,padding:0,display:'grid',placeItems:'center',color:on?'#e11d48':'#64748b'};
 const glyph=<LiquidHeart on={on}/>; // dec31-next142 neeche se bharta dil + soft bounce
 /* Customize preview: the heart is a picture of the shopper
    control, not the control — a live toggle here silently
    added/removed the seller's own wishlist item and its
    stopPropagation kept the tap from selecting the section
    (next138 probe). Inert + pointer-events none, so the tap
    falls through to the card and selects the section; saved
    state still shows filled, exactly as shoppers see it. */
 if(preview)return <span data-preview-heart aria-hidden="true" style={{...heartStyle,pointerEvents:'none'}}>{glyph}</span>;
 return <><style>{`.sv-wish-heart{transition:transform .18s ease,color .18s ease,background .18s ease}.sv-wish-heart:hover{transform:scale(1.12)}.sv-wish-heart:active{transform:scale(.92)}.sv-wish-heart:focus-visible{outline:2px solid #65a30d;outline-offset:2px}@keyframes sv-wish-pop{0%{transform:scale(.6)}55%{transform:scale(1.35)}100%{transform:scale(1)}}.sv-wish-pop{display:inline-block;animation:sv-wish-pop .32s ease}@media (prefers-reduced-motion:reduce){.sv-wish-heart,.sv-wish-pop{transition:none;animation:none}}`}</style>
 <button type="button" className="sv-wish-heart" aria-label={on?'Pasandeeda se hataein':'Pasandeeda mein save karein'} aria-pressed={on} title={on?'Save hai':'Baad ke liye save karein'}
  onClick={e=>{e.preventDefault();e.stopPropagation();toggleWishlist(slug,product)}}
  style={{...heartStyle,cursor:'pointer'}}><span key={String(on)} className={on?'sv-wish-pop':undefined} style={{display:'grid',placeItems:'center'}}>{glyph}</span></button></>}
export type CatalogItem={id:string;title:string;price:number;priceRange?:boolean;compareAt?:number|null;image:string;stock:number;variants?:any[];ratingAverage?:number;reviewCount?:number;kind?:string;requiresShipping?:boolean;weightKg?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null};
type LiveItem=WishItem&{compareAt?:number|null;stock:number;savedPrice:number;variants:any[];ratingAverage:number;reviewCount:number;priceRange?:boolean;kind?:string;requiresShipping?:boolean;weightKg?:number;minPrice?:number;preorderReleaseAt?:string|null;preorderDepositPercent?:number|null;stale?:boolean;savedVariantMissing?:boolean};
// dec29-next74: corrupt resolver echo page girata tha, aur products
// ghayab honay par prune saved list mita deta tha. Sane list hi lage;
// warna null = taaza check tay nahi, purani list waisi hi.
const saneAmt=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const safeImg=(v:any)=>typeof v==='string'&&(/^(https?:)?\/\//i.test(v)||/^\/(?!\/)/.test(v)||/^data:image\//i.test(v))?v:''; // dec30-next78 javascript:/data:text img
function sanitizeCatalog(raw:any):CatalogItem[]|null{
 if(!Array.isArray(raw))return null;
 const out:CatalogItem[]=[];
 for(const c of raw){
  if(!c||typeof c.id!=='string'||!c.id||!saneAmt(c.price))return null;
  const rawVars=Array.isArray(c.variants)?c.variants:[];
  const variants=rawVars.filter((v:any)=>v&&typeof v.id==='string'&&v.id&&!isOffValue(v.active)&&saneAmt(v.price))
   .map((v:any)=>({...v,title:typeof v.title==='string'&&v.title?v.title:'Option',image:safeImg(v.image),stock:saneAmt(v.stock)?v.stock:0,compareAt:saneAmt(v.compareAt)?v.compareAt:null}));
  out.push({...c,title:typeof c.title==='string'&&c.title?c.title:'Save ki hui cheez',
   image:safeImg(c.image),compareAt:saneAmt(c.compareAt)?c.compareAt:null,
   stock:rawVars.length&&!variants.length?0:(saneAmt(c.stock)?c.stock:0),variants,
   ratingAverage:saneAmt(c.ratingAverage)?Math.min(5,c.ratingAverage):0,
   reviewCount:saneAmt(c.reviewCount)?Math.floor(c.reviewCount):0});
 }
 return out;
}
export function WishlistViewFull({slug,currency,catalog}:{slug:string;currency:string;catalog?:CatalogItem[]}){
 // Rs/PKR whole rupees only — wishlist was the last place showing paisa decimals.
 const cur=typeof currency==='string'&&currency.trim()?currency.trim():'Rs';const fmt=(n:number)=>/^(rs|pkr)$/i.test(cur)?`Rs ${Math.round(Math.max(0,Number(n)||0)).toLocaleString('en-PK')}`:`${cur} ${Math.max(0,Number(n)||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(cur)})}`; // dec30-next78 // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
 const saved=useWishlist(slug);const [msg,setMsg]=useState('');const confirmDialog=useConfirm();
 const [resolved,setResolved]=useState<CatalogItem[]|null>(catalog?sanitizeCatalog(catalog):null);
 const [sort,setSort]=useState<WishSort>('saved');
 const [variantPick,setVariantPick]=useState<Record<string,string>>({});const [shareUrl,setShareUrl]=useState('');const [pruneMsg,setPruneMsg]=useState(''); // dec30-next78
 const [resolveErr,setResolveErr]=useState(''); // dec29-next63: band/429/5xx internet jhoot tha
 // Share-link import: ?share=id~variant,id — merge into this browser's list.
 useEffect(()=>{try{const share=new URLSearchParams(window.location.search).get('share');
   const incoming=decodeWishShare(share);if(!incoming.length)return;
   const cur=getWishlist(slug);const have=new Set(cur.map(wishItemKey));
   const add=incoming.filter(i=>!have.has(wishItemKey(i)))
     .map(i=>({id:i.id,title:'',price:0,image:'',variantId:i.variantId,addedAt:Date.now()}));
   if(add.length){if(!setWishlist(slug,[...cur,...add])){
     // dec29-next69: save fail par link saaf kar dena items hamesha ke liye gum tha
     setMsg('Share wali cheezein save nahi ho sakin — is browser mein wishlist save nahi ho rahi, private/incognito setting band karke yehi link dobara kholein. Paisay nahi katay.');return}
    setMsg(`${add.length} shared item aapki wishlist mein daal diye hain — jo cheez ab store par nahi milti, woh taaza check par hat jayegi.`)}
   window.history.replaceState(null,'',window.location.pathname);
  }catch{}},[slug]);
 // Resolve saved ids against the live catalog (bounded resolver endpoint —
 // the page no longer ships the whole catalog). Offline: snapshot fallback.
 const savedIds=saved.map(i=>i.id).join(',');
 useEffect(()=>{if(catalog||!saved.length)return;let live=true;
  shopperFetch(`/api/s/${encodeURIComponent(slug)}/wishlist`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({ids:[...new Set(saved.map(i=>i.id))]})})
  .then(async r=>{if(!live)return;const d=r.ok?await r.json().catch(()=>null):null;
   if(d&&d.ok!==undefined&&d.ok!==true){setResolveErr('Taaza qeemat check tay nahi hua — save ki hui cheezein purani qeemat par hain, list miti nahi hai. Page dobara kholein, paisay nahi katay.');return} // dec30-next86 ok:'false'+disabled:'false' band-hai jhoot tha (resolve par ok hamesha nahi hota)
   if(d&&d.disabled===true){setResolveErr('Is store par wishlist ab band hai — save ki hui cheezein yahan purani qeemat par hain, ye taaza nahi hain aur cart mein nahi jayengi. Product page se seedha order karein, paisay nahi katay.');return}
   const clean=d?sanitizeCatalog(d.products):null;
   if(clean){setResolveErr('');setResolved(clean);return}
   if(d){setResolveErr('Taaza qeemat check tay nahi hua — save ki hui cheezein purani qeemat par hain, list miti nahi hai. Page dobara kholein, paisay nahi katay.');return}
   setResolveErr(r.status===404?'Ye store link ab kaam nahi kar raha — save ki hui cheezein purani qeemat par hain, taaza check nahi hua. Link bhejne walay se sahi link maang lein, paisay nahi katay.'
    :r.status===429?'Bohat zyada koshish ho gayi hai — taaza qeemat abhi check nahi hui, neeche purani save ki hui qeemat hai. Kuch minute ruk kar page dobara kholein, paisay nahi katay.'
    :'Store ki taraf se masla hai — taaza qeemat check nahi hui, neeche purani save ki hui qeemat hai. Thodi dair baad page dobara kholein, paisay nahi katay.')})
  .catch(()=>{if(live)setResolveErr('Internet ka masla hai — taaza qeemat check nahi hui, neeche purani save ki hui qeemat hai, badal sakti hai. Taaza check honay par hi cart mein jayegi, page dobara kholein, paisay nahi katay.')});
  return()=>{live=false}},[slug,savedIds]); // eslint-disable-line
 const liveMap=resolved?new Map(resolved.map(c=>[c.id,c])):null;
 const items: LiveItem[]=saved.flatMap((i):LiveItem[]=>{
  if(!liveMap)return[{...i,stock:0,stale:true,savedPrice:i.price,variants:[],ratingAverage:0,reviewCount:0}]; // dec29-next57: taaza check baghair stock:1 buyable jhoot tha
  const c=liveMap.get(i.id);if(!c)return[];
  const v=i.variantId?(c.variants||[]).find((x:any)=>x.id===i.variantId):undefined;
  return[{...i,title:c.title,compareAt:c.compareAt,price:v?v.price:c.price,priceRange:!!c.priceRange,image:(v&&v.image)||c.image,
   stock:v?(v.trackStock===false||String(v.backorder||'').startsWith('allow')?Math.max(1,v.stock):v.stock):c.stock,
   savedPrice:i.price||c.price,variants:c.variants||[],kind:c.kind,requiresShipping:c.requiresShipping,weightKg:c.weightKg,minPrice:c.price,preorderReleaseAt:c.preorderReleaseAt,preorderDepositPercent:c.preorderDepositPercent,savedVariantMissing:!!i.variantId&&!v, // dec29-next57: save wala option band/delete — cheapest doosray size ki qeemat us ke naam par nahi
   ratingAverage:c.ratingAverage||0,reviewCount:c.reviewCount||0}]});
 useEffect(()=>{if(liveMap&&items.length!==saved.length){const gone=saved.filter(i=>!liveMap.has(i.id));
  setPruneMsg(`${gone.map(i=>`"${i.title||'Save ki hui cheez'}"`).join(', ')} ab store par nahi milti — wishlist se hata di hai. Paisay nahi katay.`);
  setWishlist(slug,saved.filter(i=>liveMap.has(i.id)))}},[slug,saved.length,items.length]); // eslint-disable-line
 const keep=(list:LiveItem[])=>list.map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image,variantId:x.variantId,variantTitle:x.variantTitle,addedAt:x.addedAt}));
 // Real purchasable cap for the chosen variant (backorder/untracked = 99).
 const capOf=(i:LiveItem,v:any)=>v?(isOffValue(v.active)?0:isOffValue(v.trackStock)||String(v.backorder||'').startsWith('allow')?99:Math.max(0,Number(v.stock)||0)):Math.max(0,Number(i.stock)||0);
 // dec28-next29: the variant the shopper actually picked (picker wins over
 // the saved one) drives price/total/button truth. Before, picking an
 // in-stock size after the saved size sold out left "Cart mein daalein"
 // disabled, the card/total kept the cheapest price, and move-all told
 // the shopper to choose a variant they had already chosen.
 const effVariant=(i:LiveItem)=>{const pickId=variantPick[wishItemKey(i)]||i.variantId||'';
  return (i.variants||[]).find((x:any)=>x.id===pickId)};
 const anyBuyable=(i:LiveItem)=>!i.stale&&(i.variants.length?i.variants.some((v:any)=>capOf(i,v)>0):i.stock>0);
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
 const depPct=(i:LiveItem)=>i.preorderReleaseAt&&new Date(i.preorderReleaseAt)>new Date()&&i.preorderDepositPercent!=null&&i.preorderDepositPercent>=0?Math.min(100,i.preorderDepositPercent):null; // dec29-next59: negative = server full-now
 const cartLine=(i:LiveItem,v:any,cap:number)=>{const full=v?v.price:i.price;const pct=depPct(i);
  const adv=pct==null?full:Math.round(full*pct)/100;
  return {productId:i.id,variantId:v?.id,title:i.title,
  variant:v?.title||'',price:adv,preorderBalance:pct!=null&&full>adv?Math.round((full-adv)*100)/100:undefined,preorderReleaseAt:pct!=null?String(i.preorderReleaseAt):undefined,image:(v&&v.image)||i.image,quantity:1,maxQuantity:cap,
  kind:i.kind,weightKg:['digital','membership'].includes(i.kind||'')?0:(v&&v.weightKg>0?v.weightKg:(i.weightKg||0)),
  requiresShipping:!['digital','membership'].includes(i.kind||'')&&(!v||v.requiresShipping!==false)&&i.requiresShipping!==false}};
 const move=(i:LiveItem)=>{
  if(!liveMap){setMsg(resolveErr||`"${i.title||'Ye cheez'}" ki taaza qeemat aur stock check nahi hua — check honay par hi cart mein jayegi. Page dobara kholein, paisay nahi katay.`);return} // dec29-next57: purani qeemat par cart jhoot tha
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
  if(!setCart(slug,cart)){setMsg(`"${i.title}" cart mein save nahi ho saka — is browser mein cart save nahi ho rahi, private/incognito setting band karke dobara try karein. Wishlist mein rakha hai, paisay nahi katay.`);return} // dec29-next65: pehle throw = murda click
  setWishlist(slug,keep(items.filter(x=>wishItemKey(x)!==wishItemKey(i))));
  setMsg(`"${i.title}" cart mein daal diya hai.`);
  toast.success(`"${i.title}" cart mein daal diya hai.`,{action:{label:'Cart dekhein',href:`/s/${encodeURIComponent(slug)}/cart`}})};
 if(!items.length)return <EmptyState kind="wishlist" headingLevel={2} title="Pasandeeda khaali hai" description="Kisi product par dil (♡) dabayein — woh yahan save ho jayega, baad mein araam se order kar lein." action={{label:'Shopping karein',href:`/s/${encodeURIComponent(slug)}/shop`}}>{pruneMsg&&<div className="error" role="status" style={{overflowWrap:'anywhere',background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>{pruneMsg}</div>}{msg&&<div className="success" role="status" aria-live="polite" style={{overflowWrap:'anywhere'}}>{msg} <Link href={`/s/${encodeURIComponent(slug)}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px',fontWeight:800}}>Cart dekhein</Link></div>}</EmptyState>;
 const savedMatch=(i:LiveItem)=>{const v=effVariant(i);return !v?!i.variantId:v.id===i.variantId}; // dec29-next63: save wala variant hi compare ho — picker doosra size chune to purani qeemat us par jhoot thi, aur save wala size sasta ho to pill gayab tha
 const shown=sortWishlist(items.map(i=>({...i,price:effPrice(i),savedPrice:savedMatch(i)?i.savedPrice:effPrice(i)})),sort) /* dec29-next63: drops sort picker-variant par purani qeemat se jhoot tha */.map(i=>{const v=effVariant(i),pr=effPrice(i),rg=effRange(i),buy=anyBuyable(i);const caRaw=v?(v.compareAt??(i.variants.length<=1?i.compareAt:null)):i.compareAt;const ca=buy&&!i.savedVariantMissing&&(!v||capOf(i,v)>0)&&!rg&&!(depPct(i)!=null&&depPct(i)!<100)&&Number(caRaw)>pr?Number(caRaw):null;return {...i,_price:pr,_range:rg,_buyable:buy,_eff:v,_ca:ca}}); // dec29-next47 strike real price par; dec29-next57 chuna variant khatam/band ho to strike nahi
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
 const drops=items.filter(i=>!i.stale&&!i.savedVariantMissing&&savedMatch(i)&&anyBuyable(i)&&i.savedPrice>effPrice(i)).length; // dec29-next57: band option/sold-out par qeemat-kam jhoot nahi
 const share=async()=>{const url=`${window.location.origin}/s/${encodeURIComponent(slug)}/wishlist?share=${encodeWishShare(saved)}`; // dec30-next78
  try{if(navigator.share){await navigator.share({title:'Meri pasandeeda',url});return}}catch(e){if((e as Error)?.name==='AbortError')return} // dec29-next65: share cancel par clipboard copy + kamyabi jhoot tha
  try{await navigator.clipboard.writeText(url);setShareUrl('');setMsg('Wishlist ka link copy ho gaya — jo bhi kholega, ye items apni wishlist mein daal sakega.')}
  catch{setShareUrl(url);setMsg('Link copy nahi ho saka — neeche wale box se long-press karke copy kar lein.')}};
 return <div translate="no" className="notranslate">{pruneMsg&&<div className="error" role="status" style={{marginBottom:14,overflowWrap:'anywhere',background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}}>{pruneMsg}</div>}{!liveMap&&<p className="muted" role="status" style={{marginBottom:14,fontWeight:600}}>{resolveErr||'Taaza qeemat check nahi hui — neeche purani save ki hui qeemat hai, badal sakti hai. Taaza check honay par hi cart mein jayegi, page dobara kholein.'}</p>}{msg&&<div className="success" role="status" aria-live="polite" style={{marginBottom:14,overflowWrap:'anywhere',...(/stock khatam|sold out|check nahi hua|save nahi ho/.test(msg)?{background:'#fffbeb',borderColor:'#f59e0b',color:'#92400e'}:{})}}>{msg} <Link href={`/s/${encodeURIComponent(slug)}/cart`} style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px',fontWeight:800}}>Cart dekhein</Link>
  {shareUrl&&<input readOnly value={shareUrl} aria-label="Wishlist link — long-press karke copy karein" onFocus={e=>e.currentTarget.select()}
   style={{display:'block',width:'100%',minHeight:52,fontSize:16,marginTop:10,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(17,24,39,.18)',background:'rgba(255,255,255,.9)',color:'#111827'}}/>}</div>}
  <div className="row between" style={{marginBottom:14,flexWrap:'wrap',gap:10}}><span className="muted">{items.length} save ki hui cheez{items.length>1?'ein':''} · {!liveMap?'taaza qeemat check nahi hui — kul abhi tay nahi':<>{readyItems.length<items.length?'cart mein ja sakne wali cheezon ka kul':'kul'} {fmt(total)}</>}{liveMap&&totalBalance>0?` (is mein pre-order ki aaj wali rakam shamil hai — baaki ${fmt(totalBalance)} release par alag)`:''}{liveMap&&readyItems.some(i=>effRange(i))?' se shuru (option ke hisaab se zyada ho sakta hai)':''}{drops?` · ♥ ${drops} ki qeemat kam ho gayi hai`:''}</span>
  <span className="row" style={{gap:8,flexWrap:'wrap'}}>
  <CustomSelect className="input" style={{width:'auto',minHeight:52}} value={sort} aria-label="Pasandeeda ki tarteeb"
   onChange={(e:any)=>setSort(e.target.value)}>
   <option value="saved">Haal mein save ki hui</option><option value="drops">Sab se zyada qeemat kam</option>
   <option value="price-asc">Qeemat: kam se zyada</option><option value="price-desc">Qeemat: zyada se kam</option>
   <option value="title">Naam A–Z</option></CustomSelect>
  <button className="btn secondary small" style={{minHeight:52}} onClick={share}>Pasandeeda share karein</button>
  <button className="btn small" style={{minHeight:52}} onClick={()=>{ // dec31-next119 band button khamosh tha
   if(!items.some(i=>anyBuyable(i))){setMsg(!liveMap?'Taaza qeemat / stock check nahi hua — check honay par hi cheezein cart mein jayengi. Page dobara kholein, paisay nahi katay.':'Save ki hui cheezon ka stock khatam hai — wishlist mein hi rakhi hain, stock aaye to yahin se cart mein daal lein. Paisay nahi katay.');return}
   const ready=items.filter(i=>{const v=effVariant(i);
    return anyBuyable(i)&&(i.variants.length<=1||(!!v&&capOf(i,v)>0))});
   const needVariant=items.filter(i=>anyBuyable(i)&&!ready.includes(i));
   const moved:LiveItem[]=[];let capped=0;let saveFail=0; // dec29-next69
   ready.forEach(i=>{const v=effVariant(i)||i.variants[0];const cap=capOf(i,v);const cart=getCart(slug);
    const f=cart.find(c=>c.productId===i.id&&(c.variantId||'')===(v?.id||'')&&!c.sellingPlanId);
    const otherQty=cart.filter(c=>c!==f&&c.productId===i.id&&(c.variantId||'')===(v?.id||'')).reduce((a,c)=>a+c.quantity,0);
    const limit=addLimitFor(cart,f,cap,i.kind==='bundle'?null:i.id+':'+(v?.id||''),otherQty); // dec28-next39 bundle pool
    if(limit<=0||(f&&f.quantity>=limit)){capped++;return}
    if(f){f.quantity=Math.min(limit,f.quantity+1);Object.assign(f,cartLine(i,v,cap),{quantity:f.quantity})}
    else cart.push(cartLine(i,v,cap));
    if(setCart(slug,cart))moved.push(i);else saveFail++}); // dec29-next65/69: save fail stock-poora jhoot tha
   setWishlist(slug,keep(items.filter(i=>!moved.includes(i))));
   const m=`${moved.length} item cart mein daal diye.${saveFail?` ${saveFail} item cart mein save nahi ho saka — is browser mein cart save nahi ho rahi, woh wishlist mein rakhe hain, paisay nahi katay.`:''}${capped?` ${capped} ka stock cart mein pehle se poora hai — woh wishlist mein rakhe hain.`:''}${needVariant.length?` ${needVariant.length} ke liye pehle available variant chunein.`:''}${soldOut?' Sold-out items wishlist mein saved rahenge.':''}`;
   setMsg(m);(moved.length?toast.success:toast.info)(m,{action:{label:'Cart dekhein',href:`/s/${encodeURIComponent(slug)}/cart`}})}}>Sab cart mein daalein</button>
  <button className="btn secondary small" style={{minHeight:52}} onClick={async()=>{if(!(await confirmDialog({title:'Pasandeeda khaali kar dein?',danger:true,description:`Save ki hui ${items.length} cheez${items.length>1?'ein':''} hat jayengi. Foran wapas bhi le sakte hain.`,confirmLabel:'Haan, khaali karein',cancelLabel:'Rehne dein'})))return;const snapshot=keep(items);if(setWishlist(slug,[])){setMsg('Pasandeeda khaali kar di hai.');toast.info('Pasandeeda khaali kar di hai.',{action:{label:'Wapas lein',onClick:()=>setWishlist(slug,snapshot)}})}}}>Sab hataein</button></span></div>
  <div className="grid grid4">{shown.map(i=><div className="product-card" key={wishItemKey(i)}>
   <SafeImage src={safeImg(i.image)||undefined} alt={i.title} width={800} height={600} loading="lazy" decoding="async"/>
   <div className="product-body"><b style={{overflowWrap:'anywhere'}}>{i.title||'Save ki hui cheez'}</b>{(i._eff?.title||(!i.savedVariantMissing&&i.variantTitle))&&<span className="muted"> · {i._eff?.title||(!i.savedVariantMissing&&i.variantTitle)}</span>}{i.stale?<span className="pill" style={{marginLeft:8}}>Taaza stock check nahi hua</span>:i.savedVariantMissing?<span className="pill" style={{marginLeft:8}}>Save wala option ab nahi milta — doosra chunein</span>:!i._buyable?<span className="pill" style={{marginLeft:8}}>Stock khatam</span>
    :i._eff&&capOf(i,i._eff)<=0?<span className="pill" style={{marginLeft:8}}>Ye variant khatam — doosra chunein</span>:null}
   {i.reviewCount>0&&<div className="muted" style={{marginTop:4}}><span className="stars">{'★'.repeat(Math.round(Math.min(5,Math.max(0,Number(i.ratingAverage)||0))))}{'☆'.repeat(5-Math.round(Math.min(5,Math.max(0,Number(i.ratingAverage)||0))))}</span> {Math.min(5,Math.max(0,Number(i.ratingAverage)||0)).toFixed(1)} ({i.reviewCount})</div>}
   <div className="muted">{fmt(i._price)}{i._ca?<>{' '}<s className="muted" aria-label={`purani qeemat ${fmt(i._ca)}`}>{fmt(i._ca)}</s></>:null}{i._range?' se shuru — size / option par qeemat badal sakti hai':''}{depPct(i)!=null&&depPct(i)!<100?<span style={{display:'block',color:'#b45309',fontWeight:600}}>{Math.round(i._price*depPct(i)!)/100>0?`Pre-order: advance ${fmt(Math.round(i._price*depPct(i)!)/100)}${i._range?' se shuru':''}, baaki ${i._range?'option ke hisaab se ':''}${fmt(i._price-Math.round(i._price*depPct(i)!)/100)}${i._range?' se shuru':''} release par`:`Pre-order: abhi advance nahi hai — kul ${fmt(i._price)}${i._range?' se shuru':''} release par dene honge`}</span>:null}</div>{!i.stale&&!i.savedVariantMissing&&i._buyable&&savedMatch(i)&&i.savedPrice>i._price?<div style={{marginTop:4}}><span className="pill" style={{background:'linear-gradient(135deg,#ecfccb,#d9f99d)',border:'1px solid rgba(132,204,22,.45)',color:'#3f6212',fontWeight:700}}>Qeemat kam ho gayi · pehle {fmt(i.savedPrice)}</span></div>:!i.stale&&!i.savedVariantMissing&&savedMatch(i)&&i.savedPrice<i._price?<div className="muted" style={{marginTop:4,fontSize:13}}>Save karne ke baad qeemat barh gayi — pehle {fmt(i.savedPrice)} thi</div>:null}
   {i.variants.length>1&&<CustomSelect className="input" style={{marginTop:10,minHeight:52}} aria-label={`${i.title} ka variant chunein`}
     value={i.variants.some((v:any)=>v.id===(variantPick[wishItemKey(i)]||i.variantId))?(variantPick[wishItemKey(i)]||i.variantId||''):''} /* dec29-next57: band option ki raw id picker mein dikhti thi */
     onChange={(e:any)=>setVariantPick({...variantPick,[wishItemKey(i)]:e.target.value})}>
     <option value="">Variant chunein…</option>
     {i.variants.map((v:any)=><option key={v.id} value={v.id} disabled={capOf(i,v)<=0}>
      {v.title} — {fmt(Number(v.price))}{capOf(i,v)<=0?' (stock khatam)':''}</option>)}
    </CustomSelect>}
   <div className="row" style={{marginTop:10,flexWrap:'wrap',gap:8}}><Link className="btn small" style={{minHeight:52,alignItems:'center'}} href={`/s/${encodeURIComponent(slug)}/product/${encodeURIComponent(i.id)}`}>Dekhein</Link>
   <button className="btn small" style={{minHeight:52}} onClick={()=>move(i)}>Cart mein daalein</button>
   <button className="btn danger small" style={{minHeight:52}} onClick={()=>{if(setWishlist(slug,keep(items.filter(x=>wishItemKey(x)!==wishItemKey(i)))))toast.info(`${i.title} pasandeeda se hata diya.`,{action:{label:'Wapas lein',onClick:()=>{const cur=getWishlist(slug);if(!cur.some(x=>wishItemKey(x)===wishItemKey(i)))setWishlist(slug,[...cur,...keep([i])])}}})}}>Hataein</button></div>
   </div></div>)}</div></div>}
