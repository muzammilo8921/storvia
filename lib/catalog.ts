import {parseTags} from '@/lib/products';
import {isPurchasable} from '@/lib/product-options';
import {isOffValue,parseStrictDate} from '@/lib/validation'; // next52 off-variant + preorder-date fail-closed
import {latinDigits} from '@/lib/shopper-digits'; // dec31-next126 Urdu-digit rating/per
/** Shared storefront catalog filtering/pagination (shop, collection, search).
 * Pure helpers so every listing surface applies price-adjacent facets
 * (rating/tag/vendor/type), sale/stock and paging identically. Price itself
 * stays in lib/search parsePriceFilter + queryProducts. */
// Shopper-facing labels are Roman Urdu (catalog + search render these
// directly); English here was a dead-end on the search page (next23).
export const RATING_FILTERS=[
 {value:'',label:'Koi bhi rating'},{value:'4',label:'4★ ya zyada'},
 {value:'3',label:'3★ ya zyada'},{value:'2',label:'2★ ya zyada'},{value:'1',label:'1★ ya zyada'}] as const;
export function parseRatingFilter(v:unknown):number|undefined{
 // dec31-next126: rating=۴ (Urdu digit, WhatsApp-shared link) Number()
 // se NaN ban kar chup chaap gir jata tha — sab rating dikh jati theen.
 const n=Number(latinDigits(v??'').trim());return [1,2,3,4].includes(n)?n:undefined;}
export const PAGE_SIZES=[12,24,48] as const;
export const DEFAULT_PAGE_SIZE=24;
export function parsePagination(sp:any):{page:number;perPage:number}{
 const per=Number(latinDigits(sp?.per??'').trim());
 const perPage=(PAGE_SIZES as readonly number[]).includes(per)?per:DEFAULT_PAGE_SIZE;
 const raw=Math.floor(Number(latinDigits(sp?.page??'').trim()));
 return {page:Number.isFinite(raw)&&raw>0?Math.min(raw,10000):1,perPage};}
/** dec31-next126: qeemat ke ilawa har chhant (collection/sort/rating/
 * tag/brand/qisam/sale/stock/per) link mein ghalat/purani ho to chup
 * chaap gir jati thi — select "Sab/Koi bhi" dikhata, chip koi nahi,
 * shopper samajhta chhant lagi hai (masalan rating=5 par 1-star wali
 * cheezein bhi, tag=garmi renamed ho to sab cheezein). Roman wajah,
 * item ke naam ke saath; warna null. Price ki wajah priceFilterNotice
 * (next125) alag deta hai. */
export type CatalogResolved={collection:string;fixedCollection?:boolean;
 sort:string;sortLabel:string;rating?:number;tag:string;vendor:string;
 type:string;perPage:number;reviewsOn:boolean};
export function catalogFilterNotice(sp:any,r:CatalogResolved):string|null{
 const raw=(k:string)=>String((Array.isArray(sp?.[k])?sp[k][0]:sp?.[k])??'').trim().slice(0,100);
 const shown=(v:string)=>v.length>40?v.slice(0,40)+'…':v;
 const parts:string[]=[];
 const col=raw('collection');
 if(col&&!r.collection&&!r.fixedCollection)
  parts.push(`"${shown(col)}" collection is store mein nahi mili — sab collections ki cheezein dikha rahe hain`);
 const sort=raw('sort');
 if(sort&&sort!==r.sort)
  parts.push(sort==='rating'&&!r.reviewsOn
   ?`star wali tarteeb is store par band hai — "${r.sortLabel}" tarteeb dikha rahe hain`
   :`"${shown(sort)}" tarteeb nahi lagi — "${r.sortLabel}" tarteeb dikha rahe hain`);
 const rating=raw('rating');
 if(rating&&r.rating===undefined)
  parts.push(!r.reviewsOn
   ?`"${shown(rating)}" star wali chhant is store par band hai — koi bhi rating wali cheezein dikha rahe hain`
   :`"${shown(rating)}" star wali chhant nahi lagi — 1 se 4 star tak chunta hai, is liye koi bhi rating wali cheezein dikha rahe hain`);
 const facet=(k:string,resolved:string,label:string)=>{const v=raw(k);
  if(v&&!resolved)parts.push(`"${shown(v)}" ${label} wali chhant is list ke saath nahi lagi — sab ${label} dikha rahe hain`);};
 facet('tag',r.tag,'tag');facet('vendor',r.vendor,'brand');facet('type',r.type,'qisam');
 const truthy=(k:string,label:string)=>{const v=raw(k).toLowerCase();
  if(['true','yes','on','2'].includes(v))
   parts.push(`"${label}" wali chhant link mein "${shown(raw(k))}" likhi thi, is liye nahi lagi — upar wale button se laga lein`);};
 truthy('sale','Sale par hai');truthy('stock','Stock mein hai');
 const per=raw('per');
 if(per&&Number(latinDigits(per))!==r.perPage)
  parts.push(`"${shown(per)} fi page" nahi hua — 12, 24 ya 48 chunta hai, is liye ${r.perPage} fi page dikha rahe hain`);
 if(!parts.length)return null;
 const s=parts.join('; ');return s.charAt(0).toUpperCase()+s.slice(1)+'. Paisay nahi katay.'}
export function paginate<T>(items:T[],page:number,perPage:number){
 const total=items.length;
 const totalPages=Math.max(1,Math.ceil(total/perPage));
 const current=Math.min(Math.max(1,page),totalPages);
 const start=(current-1)*perPage;
 return {items:items.slice(start,start+perPage),total,totalPages,page:current,
  perPage,from:total?start+1:0,to:Math.min(total,start+perPage)};}
/** Approved-review average; products without reviews have avg 0 and are
 * excluded by any rating filter (Shopify/Woo behaviour). */
export function productRating(p:any):{avg:number;count:number}{
 const revs=Array.isArray(p?.reviews)?p.reviews.filter((r:any)=>!r.status||r.status==='approved'):[];
 if(typeof p?.ratingAverage==='number'&&typeof p?.reviewCount==='number')
  return {avg:p.ratingAverage,count:p.reviewCount};
 return {avg:revs.length?revs.reduce((a:number,r:any)=>a+(Number(r.rating)||0),0)/revs.length:0,
  count:revs.length};}
export type CatalogFacetFilters={tag?:string;vendor?:string;type?:string;
 minRating?:number;sale?:boolean;stockOnly?:boolean};
// dec27-next23: stock/price truth must match ProductCard/QuickView —
// variant-only products have product.stock 0 and a base price nobody
// pays. Buyable = digital/membership, live preorder, any purchasable
// variant (stock/untracked/backorder), else the product itself.
// dec28-next26: virtual products (digital/membership/live preorder) sell
// every active variant at stock 0 — AddToCart/sticky bar already do.
// Counting only stock-purchasable variants made search/wishlist/catalog
// price filters fall back to the base price nobody pays, with no
// "se shuru" range and sale/price filters missing the item entirely.
export const isVirtualProduct=(p:any)=>{if(['digital','membership'].includes(p?.kind))return true;
 // [futureIso] coerced to a live preorder (virtual = sells at stock 0);
 // only a strict-parsed future date counts.
 const at=p?.preorderReleaseAt?parseStrictDate(p.preorderReleaseAt):null;
 return !!at&&at>new Date()};
// dec28-next34: bundle stock is DERIVED from components (cart/checkout
// ignore the bundle's own stock/variant stock entirely), but discovery
// read that own stock — a bundle with components in stock showed
// "Sold out" everywhere (own stock 0), and one whose components ran
// out kept selling until cart revalidation removed it. bundleAvailable
// (attached server-side, rides publicProduct) is the truth: number =
// sellable bundles, null = untracked components (unlimited),
// undefined = not fetched (legacy fallback to own stock).
export const bundleCap=(p:any):number|undefined=>
 p?.kind!=='bundle'||p?.bundleAvailable===undefined?undefined
 :p.bundleAvailable===null?99:Math.min(99,Math.max(0,Number(p.bundleAvailable)||0));
export const purchasableVariants=(p:any)=>{const bc=bundleCap(p);
 return (Array.isArray(p?.variants)?p.variants:[])
 .filter((v:any)=>v&&typeof v.price==='number'&&!isOffValue(v.active)
  &&(isVirtualProduct(p)||(bc!==undefined?bc>0:isPurchasable(v))))};
// dec29-next49: variants hain lekin sab inactive = checkout reject karta
// hai; virtual/bundle bypass se search/catalog/featured/JSON-LD buyable +
// compare-at strike + sale filter jhoot bolte thay (card next48 theek tha).
export const deadVariants=(p:any)=>Array.isArray(p?.variants)&&p.variants.length>0
 &&!p.variants.some((v:any)=>v&&!isOffValue(v.active));
export const isBuyable=(p:any)=>{if(deadVariants(p))return false;
 if(isVirtualProduct(p))return true;
 const bc=bundleCap(p);if(bc!==undefined)return bc>0;
 return Array.isArray(p?.variants)&&p.variants.length?purchasableVariants(p).length>0
  :isPurchasable({stock:p?.stock??0,trackStock:p?.trackStock,backorder:p?.backorder} as any)};
/** Cheapest price a shopper can actually pay. Nothing purchasable:
 *  cheapest variant (the card headline), never the base price nobody
 *  pays; base only when there are no variants at all. */
export const minPurchasablePrice=(p:any)=>{const vs=purchasableVariants(p);
 if(vs.length)return Math.min(...vs.map((v:any)=>v.price));
 const all=(Array.isArray(p?.variants)?p.variants:[])
  .filter((v:any)=>v&&typeof v.price==='number'&&!isOffValue(v.active));
 return all.length?Math.min(...all.map((v:any)=>v.price)):(p?.price??0)};
export const priceRangeOf=(p:any)=>{const vs=purchasableVariants(p).map((v:any)=>v.price);
 return vs.length>1&&Math.max(...vs)>Math.min(...vs)};
// dec28-next35: headline strike must belong to the price beside it.
// Card/quick-view/product/search/wishlist printed product.compareAt
// beside the cheapest purchasable VARIANT price whenever the range
// collapsed (one size left / equal prices): a base compare-at invented
// a sale that variant never had, and a real variant sale was hidden
// when the base compare-at was empty — while the buy box (variant
// compareAt, base only for a single variant) told the truth. Rule:
// range or nothing buyable = no strike; purchasable variants all at
// one price = strike only if EVERY one carries a compare-at above
// it, at the smallest (saving every option really gives); a single
// variant falls back to the base compare-at like the buy box; no
// variants = base compare-at beside the base price.
export const headlineCompareAt=(p:any):number|null=>{
 if(!isBuyable(p)||priceRangeOf(p))return null;
 const vs=purchasableVariants(p);
 const price=minPurchasablePrice(p);
 if(vs.length){
  const all=Array.isArray(p?.variants)?p.variants.filter((v:any)=>v&&!isOffValue(v.active)):[];
  const cas=vs.map((v:any)=>v.compareAt??(all.length<=1?p?.compareAt:null));
  if(cas.some((c:any)=>!(Number(c)>price)))return null;
  return Math.min(...cas.map((c:any)=>Number(c)));}
 return Number(p?.compareAt)>price?Number(p.compareAt):null};
// dec28-next36: sale pairs follow the buy-box rule — a SINGLE variant
// falls back to the base compare-at (headline/buy box show that strike),
// but isOnSale/discount-sort read only variant.compareAt, so the sale
// filter + count hid a product whose card promised a sale, and discount
// sort ranked it 0%. Multi-variant: own compare-at only (base would
// invent a sale). Sold out: no purchasable variant = no sale.
export const salePairs=(p:any):[number,number][]=>{if(deadVariants(p)||!isBuyable(p))return []; // dec29-next50: sold-out no-variant/bundle bhi sale nahi (card strike band tha, sale filter/count/discount-sort jhoot)
 const vs=purchasableVariants(p);
 const all=Array.isArray(p?.variants)?p.variants.filter((v:any)=>v&&!isOffValue(v.active)):[];
 if(vs.length)return vs.map((v:any)=>[v.price,v.compareAt??(all.length<=1?p?.compareAt:null)]);
 if(bundleCap(p)!==undefined&&bundleCap(p)!>0&&!all.length)return [[p?.price,p?.compareAt]];
 if(all.length)return [];
 return [[p?.price,p?.compareAt]]};
export const isOnSale=(p:any)=>salePairs(p).some(([pr,ca])=>!!ca&&ca>pr);
export const saleDiscountRatio=(p:any)=>Math.max(0,...salePairs(p).map(([pr,ca])=>ca&&ca>pr?(ca-pr)/ca:0));
export function filterCatalog<T extends Record<string,any>>(products:T[],f:CatalogFacetFilters):T[]{
 const tag=(f.tag||'').trim().toLowerCase(),vendor=(f.vendor||'').trim().toLowerCase(),
  type=(f.type||'').trim().toLowerCase();
 return products.filter(p=>
  (!f.sale||isOnSale(p))&&(!f.stockOnly||isBuyable(p))
  &&(!tag||parseTags(p.tags).includes(tag))
  &&(!vendor||String(p.vendor||'').trim().toLowerCase()===vendor)
  &&(!type||String(p.productType||'').trim().toLowerCase()===type)
  &&(f.minRating===undefined||(productRating(p).count>0&&productRating(p).avg>=f.minRating)));}
export const facetValues=(vals:string[])=>{const m=new Map<string,string>();
 for(const raw of vals){const v=String(raw||'').trim();
  if(v&&!m.has(v.toLowerCase()))m.set(v.toLowerCase(),v);}
 return [...m.values()].sort((a,b)=>a.localeCompare(b));};
/** Only accept a facet param that exactly matches a real value (any case),
 * so junk params don't silently empty the grid. */
export const pickFacet=(raw:unknown,list:string[])=>{
 const v=String(raw||'').trim().slice(0,100).toLowerCase();
 return list.find(x=>x.toLowerCase()===v)||'';};
export function catalogFacets(products:any[]){
 return {
  tags:facetValues(products.flatMap(p=>parseTags(p.tags))),
  vendors:facetValues(products.map(p=>p.vendor||'')),
  types:facetValues(products.map(p=>p.productType||'')),
  rated:products.filter(p=>productRating(p).count>0).length,
  sale:products.filter(isOnSale).length,
  inStock:products.filter(isBuyable).length,
 };}
