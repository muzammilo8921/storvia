import {prisma} from '@/lib/prisma';
import {liveWhere} from './content';import {listedProductWhere} from '@/lib/products';
import {publicProducts} from './public-product';
import {isBuyable,isOnSale,minPurchasablePrice,purchasableVariants,saleDiscountRatio} from './catalog';
import {attachBundleAvailability} from './product-types-server';
import {latinDigits} from './shopper-digits'; // dec30-next87 Urdu digits
/** Storefront search (complete100/085): tokenized multi-term matching across
 * title, description, SKU, slug, collection and variant title/SKU, ranked by
 * relevance (exact title > title prefix > title term > sku > collection >
 * description), featured/stock/rating tie-breaks, plural variants,
 * stopwords and one typo-corrected retry on zero results. */
export const SEARCH_MAX_Q=100;
/** Every storefront sort (D3-D7): shop + search selects render from this
 * list so the two pages can never drift apart again. */
// Labels render directly to shoppers (shop + search): Roman Urdu, same
// wording catalog-page already mapped to (next23 — search showed English).
export const CATALOG_SORTS=[
 {value:'relevance',label:'Sab se milti julti pehle'},{value:'new',label:'Nayi pehle'},
 {value:'best-selling',label:'Zyada bikne wali pehle'},{value:'rating',label:'Zyada star wali pehle'},
 {value:'price-low',label:'Qeemat: kam se zyada'},{value:'price-high',label:'Qeemat: zyada se kam'},
 {value:'title',label:'Naam A-Z'},{value:'title-desc',label:'Naam Z-A'},
 {value:'discount',label:'Sab se bari sale pehle'},{value:'featured',label:'Khaas cheezein pehle'},
 {value:'oldest',label:'Purani pehle'}] as const;
export const isCatalogSort=(v:string)=>CATALOG_SORTS.some(x=>x.value===v);
const STOP=new Set(['the','a','an','for','with','and','of','in','on','to','by']);
export function searchTerms(q:string){
 const raw=q.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .slice(0,SEARCH_MAX_Q).split(/[^a-z0-9-]+/)
  .map(t=>t.replace(/^-+|-+$/g,'')).filter(Boolean).slice(0,8);
 const kept=raw.filter(t=>!STOP.has(t));
 return kept.length?kept:raw;
}
/** Singular/plural variants so "shoes" finds "Shoe" and vice versa (E7-lite;
 * no stemming library, no seller synonyms yet). Short terms stay exact. */
export function termVariants(t:string):string[]{
 const out=new Set([t]);
 if(t.length>=4){
  if(t.endsWith('ies'))out.add(t.slice(0,-3)+'y');
  else if(/(ses|xes|zes|ches|shes)$/.test(t))out.add(t.slice(0,-2));
  else if(t.endsWith('s')&&!t.endsWith('ss'))out.add(t.slice(0,-1));
  out.add(t+'s'); if(/(s|x|z|ch|sh)$/.test(t))out.add(t+'es');
  if(t.endsWith('y'))out.add(t.slice(0,-1)+'ies');
 }
 if(t.includes('-')){out.add(t.replace(/-/g,''));out.add(t.replace(/-/g,' '));}
 return [...out].filter(v=>v.length>=2);
}
/* Postgres `contains` is case-SENSITIVE unless mode:'insensitive' (the old
 * SQLite comment was wrong for the live DB): terms are lowercased while
 * catalog titles are not, so "shirt" missed "Shirt" without this. */
const ci=(v:string)=>({contains:v,mode:'insensitive' as const});
function termWhere(t:string){
 const vs=termVariants(t);
 const any=(f:string)=>({OR:vs.map(v=>({[f]:ci(v)}))});
 return {OR:[any('title'),any('description'),any('shortDescription'),any('tags'),
  any('vendor'),any('productType'),any('sku'),any('slug'),
  {collection:{OR:vs.map(v=>({title:ci(v)}))}},
  {variants:{some:{OR:vs.flatMap(v=>[{title:ci(v)},{sku:ci(v)}])}}}]};
}
export function ratingOf(p:any){
 // Aggregate fields (queryProducts groupBy) win; the reviews array is
 // only a fallback for rows a caller loaded some other way.
 if(typeof p?.ratingAverage==='number'&&typeof p?.reviewCount==='number')
  return {avg:p.ratingAverage,count:p.reviewCount};
 const r=p.reviews||[];
 return {avg:r.length?r.reduce((a:number,x:any)=>a+x.rating,0)/r.length:0,count:r.length};}
export function scoreProduct(p:any,terms:string[],q:string){
 const title=(p.title||'').toLowerCase(),desc=(p.description||'').toLowerCase(),sku=(p.sku||'').toLowerCase(),
  coll=(p.collection?.title||'').toLowerCase(),words=title.split(/[^a-z0-9]+/),
  meta=[p.tags,p.vendor,p.productType,p.shortDescription].filter(Boolean).join(' ').toLowerCase();let s=0;
 if(q&&title===q)s+=100; else if(q&&title.startsWith(q))s+=60; else if(q&&title.includes(q))s+=40;
 for(const t of terms){const vs=termVariants(t);
  if(vs.some(v=>words.includes(v)))s+=15; else if(vs.some(v=>title.includes(v)))s+=10;
  if(sku===t)s+=25; else if(sku&&sku.includes(t))s+=8;
  if(vs.some(v=>meta.split(/[^a-z0-9]+/).includes(v)))s+=7; else if(vs.some(v=>meta.includes(v)))s+=4;
  if(vs.some(v=>coll.includes(v)))s+=6; if(vs.some(v=>desc.includes(v)))s+=3;
  if((p.variants||[]).some((v:any)=>vs.some(x=>(v.title||'').toLowerCase().includes(x)||(v.sku||'').toLowerCase()===x)))s+=5; }
 if(p.featured)s+=2; if(isBuyable(p))s+=1;
 const r=ratingOf(p); if(r.count)s+=Math.max(-2,Math.min(3,(r.avg-3)*r.count/10));
 return s;
}
/** Price bounds from ?min=&max= (shared by shop + search): invalid/negative
 * values ignored, swapped bounds corrected, capped to sane money values.
 * dec31-next125: "Rs 500" / "500/-" / WhatsApp paste `"500".` bhi chalta
 * hai — pehle ye chup chaap ignore ho kar khaana khaali kar deta tha aur
 * shopper samajhta tha chhant lag gayi. Jo phir bhi na chale, us ki wajah
 * priceFilterNotice Roman mein naam le kar batata hai. */
function priceBound(v:any):{raw:string;value?:number;kind:'empty'|'ok'|'bad'|'nonpositive'}{
 const raw=String((Array.isArray(v)?v[0]:v)??'').trim();
 if(!raw)return{raw,kind:'empty'};
 let t=latinDigits(raw).trim()
  .replace(/^["'“”‘’]+|["'“”‘’.,;:]+$/g,'').trim()
  .replace(/^(rs|pkr|₨)\.?\s*/i,'').replace(/\s*(\/-|rs|pkr|₨)\.?$/i,'')
  .replace(/[\s,]/g,'');
 if(/^-?\d+(\.\d+)?$/.test(t)){const n=Number(t);
  if(Number.isFinite(n)&&n>0)return{raw,value:Math.min(n,1e9),kind:'ok'}; // dec29-next77: min=-500 chup chaap min=500 ban jata tha
  return{raw,kind:'nonpositive'}}
 return{raw,kind:'bad'}}
export function parsePriceFilter(sp:any):{min?:number;max?:number}{
 let min=priceBound(sp?.min).value,max=priceBound(sp?.max).value;
 if(min!==undefined&&max!==undefined&&min>max)[min,max]=[max,min];
 return {min,max};}
/** Roman wajah jab qeemat wali chhant shopper ki likhi hui shakal mein nahi
 * lagi (ghalat text / 0-minus / ulta min-max) — warna null. Typed text
 * khaane mein rehta hai (PriceFilterFields) taake theek kar sakein. */
export function priceFilterNotice(sp:any,currency='Rs'):string|null{
 const lo=priceBound(sp?.min),hi=priceBound(sp?.max);const parts:string[]=[];
 const fmt=(n:number)=>`${currency} ${n.toLocaleString('en-US')}`;
 const bad=(b:typeof lo,label:string)=>{
  const shown=b.raw.length>24?b.raw.slice(0,24)+'…':b.raw;
  if(b.kind==='bad')parts.push(`${label} wali jagah "${shown}" likha hai — wahan sirf number chalta hai, masalan 500, is liye ye chhant nahi lagi`);
  else if(b.kind==='nonpositive')parts.push(`${label} wali jagah "${shown}" likha hai — qeemat 0 ya minus nahi hoti, is liye ye chhant nahi lagi`)};
 bad(lo,'Kam se kam');bad(hi,'Zyada se zyada');
 if(lo.kind==='ok'&&hi.kind==='ok'&&lo.value!>hi.value!)
  parts.push(`aap ne kam se kam ${fmt(lo.value!)} aur zyada se zyada ${fmt(hi.value!)} likha tha — ye ulta tha, is liye ${fmt(hi.value!)} se ${fmt(lo.value!)} wali cheezein dikha rahe hain`);
 if(!parts.length)return null;
 const s=parts.join('; ');return s.charAt(0).toUpperCase()+s.slice(1)+'. Paisay nahi katay.'}
export type SearchFilters={collectionSlug?:string;sort?:string;take?:number;
 minPrice?:number;maxPrice?:number;sale?:boolean;stockOnly?:boolean;
 tag?:string;vendor?:string;type?:string;minRating?:number};
async function queryProducts(storeId:string,q:string,opts:SearchFilters={}){
 // Hard cap whatever a caller passes: opts.take flowed straight into
 // the DB take (take*4 rows + variants), so one future caller passing
 // a user-controlled take would unbound a public query.
 const takeCap=opts.take?Math.min(500,Math.max(1,Math.floor(opts.take))):undefined;
 const terms=searchTerms(q);
 const rows=await prisma.product.findMany({where:{storeId,...listedProductWhere(),
   ...(terms.length?{AND:terms.map(termWhere)}:{}),
   ...(opts.collectionSlug?{collection:{slug:opts.collectionSlug}}:{})},
  include:{collection:{select:{title:true,slug:true}},variants:{orderBy:{position:'asc'},take:200, // dec29-next50: inactive bhi — active-only mein sab-inactive product no-variant ban kar buyable dikhta tha (shop/search/collection/predictive/facets)
   select:{id:true,title:true,price:true,compareAt:true,stock:true,sku:true,image:true,optionValues:true,weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}},
  orderBy:{createdAt:'desc'},take:takeCap?Math.max(takeCap*4,takeCap):500});
 // Rating via DB aggregate, never an unbounded reviews include: one
 // popular product with 100k approved reviews made every public
 // search/catalog request load all of them just to average (same fix
 // wishlist/recently-viewed already carry). publicProduct forwards
 // ratingAverage/reviewCount; productRating prefers them too.
 const ratingRows=rows.length?await prisma.review.groupBy({by:['productId'],
   where:{storeId,productId:{in:rows.map(r=>r.id)},status:'approved'},
   _count:{_all:true},_avg:{rating:true}}).catch(()=>[] as any[]):[];
 const ratingBy=new Map(ratingRows.map((r:any)=>[r.productId,
   {count:r._count._all,avg:r._avg.rating||0}]));
 for(const r of rows as any[]){const agg=ratingBy.get(r.id);
  r.ratingAverage=agg?agg.avg:0;r.reviewCount=agg?agg.count:0;}
 // dec28-next34: bundle price/stock/sale filters + sorts must use
 // component-derived availability, not the bundle's own stock.
 await attachBundleAvailability(storeId,rows as any[]);
 const inPrice=(p:any)=>{const vs=purchasableVariants(p).map((v:any)=>v.price);
   const prices=vs.length?vs:[minPurchasablePrice(p)];
   return prices.some((n:number)=>(opts.minPrice===undefined||n>=opts.minPrice)
    &&(opts.maxPrice===undefined||n<=opts.maxPrice))};
 const scored=rows.filter(p=>
   inPrice(p)&&
   (!opts.sale||isOnSale(p))&&
   (!opts.stockOnly||isBuyable(p))&&
   (!opts.tag||String(p.tags||'').toLowerCase().split(',').map(t=>t.trim()).includes(opts.tag.toLowerCase()))&&
   (!opts.vendor||String(p.vendor||'').trim().toLowerCase()===opts.vendor.trim().toLowerCase())&&
   (!opts.type||String(p.productType||'').trim().toLowerCase()===opts.type.trim().toLowerCase())&&
   (opts.minRating===undefined||(ratingOf(p).count>0&&ratingOf(p).avg>=opts.minRating)))
  .map(p=>({p,score:scoreProduct(p,terms,terms.join(' '))}));
 const sort=opts.sort||(terms.length?'relevance':'new');
 const byNew=(a:any,b:any)=>b.p.createdAt.getTime()-a.p.createdAt.getTime();
 const byTitle=(a:any,b:any)=>a.p.title.localeCompare(b.p.title);
 if(sort==='best-selling'&&scored.length){
  // Real units sold, one grouped query. dec29-next52: draft/returned
  // and awaiting/failed-payment orders are not sales — "Zyada bikne
  // wali" ranked products on unpaid/dead orders. COD pending counts
  // (placed order), partially_refunded counts (part kept).
  const sold=await prisma.orderItem.groupBy({by:['productId'],
   where:{productId:{in:scored.map(x=>x.p.id)},
    order:{storeId,status:{notIn:['cancelled','refunded','returned','draft']},
     paymentStatus:{notIn:['awaiting_payment','failed','expired']}}},
   _sum:{quantity:true}}).catch(()=>[] as any[]);
  const qty=new Map(sold.map((r:any)=>[r.productId,r._sum.quantity||0]));
  scored.sort((a,b)=>(qty.get(b.p.id)||0)-(qty.get(a.p.id)||0)||b.score-a.score||byNew(a,b));
 }else if(sort==='price-low')scored.sort((a,b)=>minPurchasablePrice(a.p)-minPurchasablePrice(b.p)||b.score-a.score||byTitle(a,b));
 else if(sort==='price-high')scored.sort((a,b)=>minPurchasablePrice(b.p)-minPurchasablePrice(a.p)||b.score-a.score||byTitle(a,b));
 else if(sort==='title')scored.sort(byTitle);
 else if(sort==='title-desc')scored.sort((a,b)=>byTitle(b,a));
 else if(sort==='oldest')scored.sort((a,b)=>-byNew(a,b)||byTitle(a,b));
 else if(sort==='rating')scored.sort((a,b)=>{const ra=ratingOf(a.p),rb=ratingOf(b.p);
   return rb.avg-ra.avg||rb.count-ra.count||b.score-a.score||byNew(a,b);});
 else if(sort==='discount')scored.sort((a,b)=>{
   const d=(x:any)=>saleDiscountRatio(x); // dec28-next36: single-variant base compare-at counts
   return d(b.p)-d(a.p)||b.score-a.score||byNew(a,b);});
 else if(sort==='featured')scored.sort((a,b)=>Number(!!b.p.featured)-Number(!!a.p.featured)||b.score-a.score||byNew(a,b));
 else if(sort==='relevance')scored.sort((a,b)=>b.score-a.score||byNew(a,b));
 /* 'new' keeps DB order (createdAt desc). Unknown sorts fall through to it. */
 const out=publicProducts(scored.map(x=>x.p));
 return takeCap?out.slice(0,takeCap):out;
}
/** Typo-tolerant matching (E6): a zero-result query retries once with the
 * closest catalog spelling and reports the correction, so pages label
 * "Showing results for X" instead of silently swapping the query. Filters
 * (price/sale/stock/collection) still apply to the retry. */
export async function searchProductsDetailed(storeId:string,q:string,opts:SearchFilters={}){
 const products=await queryProducts(storeId,q,opts);
 if(products.length||!searchTerms(q).length)return {products,correctedQuery:null as string|null};
 const fixed=await suggestQuery(storeId,q);
 if(!fixed)return {products,correctedQuery:null as string|null};
 const retry=await queryProducts(storeId,fixed,opts);
 return retry.length?{products:retry,correctedQuery:fixed}
  :{products,correctedQuery:null as string|null};
}
export async function searchProducts(storeId:string,q:string,opts:SearchFilters={}){
 return (await searchProductsDetailed(storeId,q,opts)).products;
}
/** Did-you-mean: closest catalog title word by edit distance, for 0 results. */
function dist(a:string,b:string){const d=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){let prev=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];
  d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[j]=Math.min(d[j],prev); // transposition = 1
  prev=t}}return d[b.length]}
export async function suggestQuery(storeId:string,q:string):Promise<string|null>{
 const terms=searchTerms(q);if(!terms.length)return null;
 const rows:any[]=await prisma.product.findMany({where:{storeId,...listedProductWhere()},
  select:{title:true,tags:true,vendor:true,productType:true,
   collection:{select:{title:true}},variants:{select:{title:true},take:50}} as any,take:500});
 // Bounded vocabulary: edit-distance over an unbounded word set from
 // 500 products x 200 variants was the expensive tail of a public,
 // unauthenticated zero-result search.
 const words=[...new Set(rows.flatMap(r=>[r.title,r.tags,r.vendor,r.productType,
   r.collection?.title||'',...(r.variants||[]).map((v:any)=>v.title)]
  .join(' ').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2)))].slice(0,20000);
 const fixed=terms.map(t=>{if(words.includes(t)||t.length<3)return t;
  const maxD=t.length<=4?1:2;let best=t,bd=maxD+1;
  for(const w of words){if(Math.abs(w.length-t.length)>maxD)continue;
   const d=dist(t,w);if(d<bd){bd=d;best=w;if(d===1)break;}}
  return best});
 const s=fixed.join(' ');return s!==terms.join(' ')?s:null;
}
export async function searchExtras(storeId:string,q:string){
 const terms=searchTerms(q);if(!terms.length)return {collections:[],pages:[],posts:[]};
 const termOr=(fields:string[])=>terms.map(t=>({OR:termVariants(t).flatMap(v=>
  fields.map(f=>({[f]:ci(v)})))}));
 const [collections,pages,posts]=await Promise.all([
  prisma.collection.findMany({where:{storeId,noindex:false,AND:termOr(['title'])} as any,select:{id:true,slug:true,title:true},take:5}),
  prisma.page.findMany({where:{storeId,noindex:false,...liveWhere(),AND:termOr(['title','body'])} as any,select:{id:true,slug:true,title:true},take:5}),
  prisma.blogPost.findMany({where:{storeId,noindex:false,...liveWhere(),AND:termOr(['title','excerpt','body'])} as any,select:{id:true,slug:true,title:true},take:5})]);
 return {collections,pages,posts};
}
