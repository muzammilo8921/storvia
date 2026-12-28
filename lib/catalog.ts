import {parseTags} from '@/lib/products';
import {isPurchasable} from '@/lib/product-options';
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
 const n=Number(v);return [1,2,3,4].includes(n)?n:undefined;}
export const PAGE_SIZES=[12,24,48] as const;
export const DEFAULT_PAGE_SIZE=24;
export function parsePagination(sp:any):{page:number;perPage:number}{
 const per=Number(sp?.per);
 const perPage=(PAGE_SIZES as readonly number[]).includes(per)?per:DEFAULT_PAGE_SIZE;
 const raw=Math.floor(Number(sp?.page));
 return {page:Number.isFinite(raw)&&raw>0?Math.min(raw,10000):1,perPage};}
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
export const isVirtualProduct=(p:any)=>['digital','membership'].includes(p?.kind)
 ||(!!p?.preorderReleaseAt&&new Date(p.preorderReleaseAt)>new Date());
export const purchasableVariants=(p:any)=>(Array.isArray(p?.variants)?p.variants:[])
 .filter((v:any)=>v&&typeof v.price==='number'&&v.active!==false
  &&(isVirtualProduct(p)||isPurchasable(v)));
export const isBuyable=(p:any)=>isVirtualProduct(p)
 ||(Array.isArray(p?.variants)&&p.variants.length?purchasableVariants(p).length>0
  :isPurchasable({stock:p?.stock??0,trackStock:p?.trackStock,backorder:p?.backorder} as any));
/** Cheapest price a shopper can actually pay. Nothing purchasable:
 *  cheapest variant (the card headline), never the base price nobody
 *  pays; base only when there are no variants at all. */
export const minPurchasablePrice=(p:any)=>{const vs=purchasableVariants(p);
 if(vs.length)return Math.min(...vs.map((v:any)=>v.price));
 const all=(Array.isArray(p?.variants)?p.variants:[])
  .filter((v:any)=>v&&typeof v.price==='number'&&v.active!==false);
 return all.length?Math.min(...all.map((v:any)=>v.price)):(p?.price??0)};
export const priceRangeOf=(p:any)=>{const vs=purchasableVariants(p).map((v:any)=>v.price);
 return vs.length>1&&Math.max(...vs)>Math.min(...vs)};
export const isOnSale=(p:any)=>{const vs=purchasableVariants(p);
 return vs.length?vs.some((v:any)=>!!v.compareAt&&v.compareAt>v.price)
  :!!p?.compareAt&&p.compareAt>p.price};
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
