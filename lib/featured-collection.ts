import {isBuyable,minPurchasablePrice} from '@/lib/catalog';
// Featured-collection section: shared settings parsing + product selection.
// Settings live in section.settings (Record<string,string>) so the existing
// theme-save API schema accepts them with no migration.
export type FeaturedSort='newest'|'oldest'|'price-asc'|'price-desc'|'title'|'featured-first';
export interface FeaturedCollectionSettings{
 productsToShow:number; columns:number; sort:FeaturedSort;
 layout:'grid'|'carousel'; showViewAll:boolean; viewAllText:string;
 hideSoldOut:boolean; showCollectionImage:boolean;
}
export const FEATURED_COLLECTION_DEFAULTS:Record<string,string>={
 productsToShow:'8',columns:'4',sort:'newest',layout:'grid',
 showViewAll:'true',viewAllText:'View all',hideSoldOut:'false',showCollectionImage:'false',
};
const clamp=(v:any,min:number,max:number,d:number)=>{const n=parseInt(String(v??''),10);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):d};
const bool=(v:any,d:boolean)=>v===undefined||v===null||v===''?d:['true','1','yes','on'].includes(String(v).trim().toLowerCase()); // dec29-next72: 'TRUE' par hideSoldOut/showViewAll ulta ho jata tha
export function parseFeaturedSettings(raw:any):FeaturedCollectionSettings{
 const s=(raw&&typeof raw==='object')?raw:{};
 const sorts:FeaturedSort[]=['newest','oldest','price-asc','price-desc','title','featured-first'];
 return{
  productsToShow:clamp(s.productsToShow??s.limit,2,24,8),
  columns:clamp(s.columns,2,5,4),
  sort:sorts.includes(s.sort)?s.sort:'newest',
  layout:s.layout==='carousel'?'carousel':'grid',
  showViewAll:bool(s.showViewAll,true),
  /* Spaces-only label rendered a blank storefront button (next60
     probe; editor fixed next59, parser did not). Trim or default. */
  viewAllText:(typeof s.viewAllText==='string'?s.viewAllText:'').trim().slice(0,60)||'View all', // dec29-next75: object label [object Object] button
  hideSoldOut:bool(s.hideSoldOut,false),
  showCollectionImage:bool(s.showCollectionImage,false),
 };
}
export function selectFeaturedProducts<T extends{price:number;stock:number;title:string;featured?:boolean;createdAt?:any}>(
 products:T[],settings:FeaturedCollectionSettings):T[]{
 let list=[...products];
 // dec28-next34: hideSoldOut/price-sort used product.stock + base price,
 // so variant-only items (stock 0, variants in stock), digital/membership
 // and live preorders vanished from the home section while shop/search
 // sold them, and "Qeemat kam se zyada" ordered by a base price nobody
 // pays (card shows cheapest purchasable variant). Same truth as catalog:
 // isBuyable + minPurchasablePrice (backorder/untracked included).
 if(settings.hideSoldOut)list=list.filter(p=>isBuyable(p));
 const time=(p:T)=>p.createdAt?new Date(p.createdAt).getTime():0;
 switch(settings.sort){
  case 'oldest':list.sort((a,b)=>time(a)-time(b));break;
  case 'price-asc':list.sort((a,b)=>minPurchasablePrice(a)-minPurchasablePrice(b));break;
  case 'price-desc':list.sort((a,b)=>minPurchasablePrice(b)-minPurchasablePrice(a));break;
  case 'title':list.sort((a,b)=>a.title.localeCompare(b.title));break;
  case 'featured-first':list.sort((a,b)=>Number(!!b.featured)-Number(!!a.featured)||time(b)-time(a));break;
  default:list.sort((a,b)=>time(b)-time(a));
 }
 return list.slice(0,settings.productsToShow);
}
// A bound section whose collection is missing/empty must hide rather than
// silently showing unrelated products. Unbound (no slug yet) falls back to
// featured/latest so freshly added sections are not blank in the editor flow.
export function resolveFeaturedList(args:{collectionSlug?:string;bound:any[];fallback:any[];settings:FeaturedCollectionSettings}){
 const slug=String(args.collectionSlug||'').trim();
 const source=slug?args.bound:args.fallback;
 return{slug,products:selectFeaturedProducts(source,args.settings),bound:!!slug};
}
