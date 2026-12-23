import {parseTags} from '@/lib/products';
/** Shared storefront catalog filtering/pagination (shop, collection, search).
 * Pure helpers so every listing surface applies price-adjacent facets
 * (rating/tag/vendor/type), sale/stock and paging identically. Price itself
 * stays in lib/search parsePriceFilter + queryProducts. */
export const RATING_FILTERS=[
 {value:'',label:'Any rating'},{value:'4',label:'4★ & up'},
 {value:'3',label:'3★ & up'},{value:'2',label:'2★ & up'},{value:'1',label:'1★ & up'}] as const;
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
export const isOnSale=(p:any)=>!!p?.compareAt&&p.compareAt>p.price;
export function filterCatalog<T extends Record<string,any>>(products:T[],f:CatalogFacetFilters):T[]{
 const tag=(f.tag||'').trim().toLowerCase(),vendor=(f.vendor||'').trim().toLowerCase(),
  type=(f.type||'').trim().toLowerCase();
 return products.filter(p=>
  (!f.sale||isOnSale(p))&&(!f.stockOnly||p.stock>0)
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
  inStock:products.filter(p=>p.stock>0).length,
 };}
