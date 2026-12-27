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
const bool=(v:any,d:boolean)=>v===undefined||v===null||v===''?d:['true','1'].includes(String(v));
export function parseFeaturedSettings(raw:any):FeaturedCollectionSettings{
 const s=(raw&&typeof raw==='object')?raw:{};
 const sorts:FeaturedSort[]=['newest','oldest','price-asc','price-desc','title','featured-first'];
 return{
  productsToShow:clamp(s.productsToShow??s.limit,2,24,8),
  columns:clamp(s.columns,2,5,4),
  sort:sorts.includes(s.sort)?s.sort:'newest',
  layout:s.layout==='carousel'?'carousel':'grid',
  showViewAll:bool(s.showViewAll,true),
  viewAllText:String(s.viewAllText||'View all').slice(0,60)||'View all',
  hideSoldOut:bool(s.hideSoldOut,false),
  showCollectionImage:bool(s.showCollectionImage,false),
 };
}
export function selectFeaturedProducts<T extends{price:number;stock:number;title:string;featured?:boolean;createdAt?:any}>(
 products:T[],settings:FeaturedCollectionSettings):T[]{
 let list=[...products];
 // Backorder/untracked products are still orderable at stock 0 (same rule
 // as product card) — hideSoldOut must not hide what checkout would sell.
 if(settings.hideSoldOut)list=list.filter(p=>p.stock>0||(p as any).trackStock===false||String((p as any).backorder||'').startsWith('allow'));
 const time=(p:T)=>p.createdAt?new Date(p.createdAt).getTime():0;
 switch(settings.sort){
  case 'oldest':list.sort((a,b)=>time(a)-time(b));break;
  case 'price-asc':list.sort((a,b)=>a.price-b.price);break;
  case 'price-desc':list.sort((a,b)=>b.price-a.price);break;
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
