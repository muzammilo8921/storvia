import CustomSelect from './custom-select';
import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {ProductCard} from './product-card';import {hasApp} from '@/lib/apps';
import {RecentlyViewed} from './recently-viewed';
import {searchProductsDetailed,suggestQuery,parsePriceFilter,CATALOG_SORTS,isCatalogSort} from '@/lib/search';
import {JsonLd} from './json-ld';import styles from '../app/s/[storeSlug]/shop/shop.module.css';
import {itemListJsonLd,collectionJsonLd,storeCanonicalUrl} from '@/lib/seo';
import {EmptyState} from './empty-state';import {listedProductWhere} from '@/lib/products';
import {ViewToggle,parseView,catalogViewStyles} from './catalog-view';
import {TrustBadges} from './trust-badges';import {Breadcrumbs} from './breadcrumbs';
import {Pagination} from './pagination';
import {parseRatingFilter,parsePagination,paginate,filterCatalog,catalogFacets,
 pickFacet,RATING_FILTERS,PAGE_SIZES,DEFAULT_PAGE_SIZE,minPurchasablePrice,isBuyable,isOnSale} from '@/lib/catalog';
/** Shared catalog grid for /shop and /collections/[slug]: search, collection,
 * price/rating/tag/vendor/type/sale/stock filters, sort, grid/list and
 * pagination — one implementation so the two URLs can never drift. */
export async function CatalogPage({storeSlug,sp,fixedCollectionSlug}:
 {storeSlug:string;sp:any;fixedCollectionSlug?:string}){
 const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const q=(sp.q||'').toString().trim().slice(0,100);
 const sale=sp.sale==='1';const stockOnly=sp.stock==='1';const price=parsePriceFilter(sp);
 const reviewsOn=hasApp(store as any,'reviews');
 const sortRaw=(sp.sort||'new').toString();const sort=isCatalogSort(sortRaw)&&(reviewsOn||sortRaw!=='rating')?sortRaw:'new';
 const view=parseView(sp.view);
 // Rating filter/sort are Reviews-app surfaces: off = not offered, not applied.
 const minRating=reviewsOn?parseRatingFilter(sp.rating):undefined;
 const {page,perPage}=parsePagination(sp);
 const [collections,totalActive]=await Promise.all([
  prisma.collection.findMany({where:{storeId:store.id},orderBy:{title:'asc'},
   select:{id:true,slug:true,title:true,description:true,image:true,seoDescription:true,ogImage:true,
    _count:{select:{products:{where:listedProductWhere()}}}}}),
  prisma.product.count({where:{storeId:store.id,...listedProductWhere()}})]);
 const collection=fixedCollectionSlug
  ||(collections.some(c=>c.slug===(sp.collection||'').toString())?(sp.collection).toString():'');
 const activeCol=collections.find(c=>c.slug===collection);
 if(fixedCollectionSlug&&!activeCol)notFound();
 const basePath=fixedCollectionSlug
  ?`/s/${storeSlug}/collections/${encodeURIComponent(fixedCollectionSlug)}`
  :`/s/${storeSlug}/shop`;
 const {products:rawProducts,correctedQuery}=await searchProductsDetailed(store.id,q,
  {collectionSlug:collection||undefined,sort:q&&sort==='new'?'relevance':sort,
   minPrice:price.min,maxPrice:price.max});
 const facets=catalogFacets(rawProducts);
 const tag=pickFacet(sp.tag,facets.tags);
 const vendor=pickFacet(sp.vendor,facets.vendors);
 const type=pickFacet(sp.type,facets.types);
 const filtered=filterCatalog(rawProducts,{tag,vendor,type,minRating,sale,stockOnly});
 // dec29-next52: pill counts must honour the OTHER active filters —
 // facets.sale/inStock counted the whole q/price set, so with a tag or
 // rating on, the pill promised more than tapping it ever showed.
 const saleCount=filterCatalog(rawProducts,{tag,vendor,type,minRating,stockOnly}).filter(isOnSale).length;
 const stockBase=filterCatalog(rawProducts,{tag,vendor,type,minRating,sale});
 const stockCount=stockBase.filter(isBuyable).length;
 const paged=paginate(filtered,page,perPage);
 const products=paged.items;
 const suggestion=q&&rawProducts.length===0?await suggestQuery(store.id,q):null;
 // Any filter change resets to page 1 unless the caller sets page explicitly.
 const href=(over:any={},base=basePath)=>{const n=new URLSearchParams();
  // dec29-next52: carry ?collection= on /shop links — sale/stock pills,
  // chips, view toggle and pagination silently dropped it and jumped
  // out of the chosen collection to all products. Fixed-collection
  // pages carry it in the path, so no param there.
  const v={q,sort,sale,stockOnly,tag,vendor,type,min:price.min,max:price.max,
   rating:minRating,view,per:perPage,page:1,
   collection:fixedCollectionSlug?'':collection,...over};
  if(v.q)n.set('q',v.q);if(v.collection)n.set('collection',v.collection);
  if(v.sort&&v.sort!=='new')n.set('sort',v.sort);
  if(v.sale)n.set('sale','1');if(v.stockOnly)n.set('stock','1');
  if(v.tag)n.set('tag',v.tag);if(v.vendor)n.set('vendor',v.vendor);if(v.type)n.set('type',v.type);
  if(v.rating!==undefined)n.set('rating',String(v.rating));
  if(v.min!==undefined)n.set('min',String(v.min));if(v.max!==undefined)n.set('max',String(v.max));
  if(v.view==='list')n.set('view','list');
  if(v.per!==DEFAULT_PAGE_SIZE)n.set('per',String(v.per));
  if(v.page>1)n.set('page',String(v.page));
  const qs=n.toString();return `${base}${qs?'?'+qs:''}`};
 const collectionHref=(slug:string)=>slug
  ?href({collection:''},`/s/${storeSlug}/collections/${encodeURIComponent(slug)}`)
  :href({collection:''},`/s/${storeSlug}/shop`);
 const shownCollections=collections.filter(c=>c._count.products>0||c.slug===collection);
 const SORT_ROMAN:any={relevance:'Sab se milti julti pehle',new:'Nayi pehle','best-selling':'Zyada bikne wali pehle',rating:'Zyada star wali pehle','price-low':'Qeemat: kam se zyada','price-high':'Qeemat: zyada se kam',title:'Naam A-Z','title-desc':'Naam Z-A',discount:'Sab se bari sale pehle',featured:'Khaas cheezein pehle',oldest:'Purani pehle'};
 const sortLabel:any=Object.fromEntries(CATALOG_SORTS.map(x=>[x.value,SORT_ROMAN[x.value]||x.label]));
 const filtersActive=!!((!fixedCollectionSlug&&collection)||sort!=='new'||sale||stockOnly||tag||vendor||type||minRating!==undefined||price.min!==undefined||price.max!==undefined);
 const hasFilters=!!(q||(!fixedCollectionSlug&&collection)||sort!=='new'||sale||stockOnly
  ||tag||vendor||type||minRating!==undefined||price.min!==undefined||price.max!==undefined);
  const crumbs=fixedCollectionSlug&&activeCol
  ?[{name:store.name,href:`/s/${storeSlug}`},{name:'Collections',href:`/s/${storeSlug}/collections`},
    {name:activeCol.title,href:basePath}]
  :[ {name:store.name,href:`/s/${storeSlug}`},{name:'Sab cheezein',href:`/s/${storeSlug}/shop`}];
 return <div><JsonLd data={[
  itemListJsonLd({name:activeCol?`${activeCol.title} at ${store.name}`:`Products at ${store.name}`,
   path:storeCanonicalUrl(store as any,fixedCollectionSlug?`/collections/${encodeURIComponent(fixedCollectionSlug)}`:'/shop'),
   items:products.map((p:any)=>({name:p.title,path:storeCanonicalUrl(store as any,`/product/${p.slug||p.id}`),image:p.image,
    // dec28-next32: JSON-LD promised base price nobody pays (variant/
    // virtual/preorder) and no stock truth — card/search price + buyable.
    price:minPurchasablePrice(p),currency,
    availability:isBuyable(p)?'https://schema.org/InStock':'https://schema.org/OutOfStock'}))}),
  ...(activeCol?[collectionJsonLd({store:store as any,title:activeCol.title,slug:activeCol.slug,
   description:activeCol.seoDescription||activeCol.description,image:activeCol.ogImage||activeCol.image})]:[])]}/>
  <Breadcrumbs items={crumbs}/>
  <div className={styles.head}><h1 style={{letterSpacing:-1}}>{activeCol&&fixedCollectionSlug?activeCol.title:'Sab cheezein'}</h1>
  <p className={styles.count} aria-live="polite"><b>{filtered.length}</b> cheezein
   {activeCol&&!fixedCollectionSlug?<> <b>{activeCol.title}</b> mein</>:null}
   {q?<> &ldquo;<b>{correctedQuery||q}</b>&rdquo; ke liye</>:null}
   {paged.totalPages>1?<> · page {paged.page} / {paged.totalPages}</>:null}</p></div>
  <TrustBadges compact codEnabled={!!store.settingsObj.codEnabled} bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled} trackHref={`/s/${storeSlug}/track`}/>
  {correctedQuery&&<p className={styles.corrected} role="status">&ldquo;{q}&rdquo; bilkul nahi mila — <b>{correctedQuery}</b> ke results dikha rahe hain.</p>}
  <form className={styles.bar} role="search" action={basePath}>
   {sale&&<input type="hidden" name="sale" value="1"/>}{stockOnly&&<input type="hidden" name="stock" value="1"/>}
   {view==='list'&&<input type="hidden" name="view" value="list"/>}
   <div className="row">
   <input className="input" type="search" name="q" aria-label="Cheez talash karein" placeholder="Cheez talash karein… masalan kurta" defaultValue={q} maxLength={100} enterKeyHint="search" autoComplete="off" style={{flex:2,minWidth:'min(200px,100%)',fontSize:16,minHeight:52}}/>
   <button className="btn" style={{background:t.accent,minHeight:52}}>Talash karein</button>
   </div>
   <details className={styles.filters} open={filtersActive}>
   <summary className={styles.filtersSummary}>Filters / Tarteeb{filtersActive?' (lage hue hain)':' (optional)'}</summary>
   <div className="row">
   {!fixedCollectionSlug&&<CustomSelect className="input" name="collection" aria-label="Collection chunein" defaultValue={collection} style={{flex:1,minWidth:160}}>
    <option value="">Sab collections</option>{shownCollections.map(c=><option key={c.id} value={c.slug}>{c.title} ({c._count.products})</option>)}</CustomSelect>}
   <CustomSelect className="input" name="sort" aria-label="Tarteeb chunein" defaultValue={sort==='relevance'?'new':sort} style={{flex:1,minWidth:160}}>
    {CATALOG_SORTS.filter(x=>x.value!=='relevance'&&(reviewsOn||x.value!=='rating')).map(x=><option key={x.value} value={x.value}>{x.value==='new'&&q?'Sab se milti julti pehle':sortLabel[x.value]}</option>)}</CustomSelect>
   <input className="input" type="number" name="min" min={0} inputMode="decimal" aria-label={`Kam se kam qeemat (${currency})`} placeholder={`Kam se kam ${currency}`} defaultValue={price.min??''} style={{flex:1,minWidth:130,fontSize:16,minHeight:52}}/>
   <input className="input" type="number" name="max" min={0} inputMode="decimal" aria-label={`Zyada se zyada qeemat (${currency})`} placeholder={`Zyada se zyada ${currency}`} defaultValue={price.max??''} style={{flex:1,minWidth:130,fontSize:16,minHeight:52}}/>
   {facets.tags.length>0&&<CustomSelect className="input" name="tag" aria-label="Tag chunein" defaultValue={tag} style={{flex:1,minWidth:140}}>
    <option value="">Sab tags</option>{facets.tags.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {facets.vendors.length>0&&<CustomSelect className="input" name="vendor" aria-label="Brand / vendor chunein" defaultValue={vendor} style={{flex:1,minWidth:140}}>
    <option value="">Sab brand</option>{facets.vendors.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {facets.types.length>0&&<CustomSelect className="input" name="type" aria-label="Cheez ki qisam chunein" defaultValue={type} style={{flex:1,minWidth:140}}>
    <option value="">Sab qisam</option>{facets.types.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {reviewsOn&&facets.rated>0&&<CustomSelect className="input" name="rating" aria-label="Kam se kam star" defaultValue={minRating?String(minRating):''} style={{flex:1,minWidth:140}}>
    {RATING_FILTERS.map(x=><option key={x.value} value={x.value}>{x.value?`${x.value}★ ya zyada`:'Koi bhi rating'}</option>)}</CustomSelect>}
   <CustomSelect className="input" name="per" aria-label="Ek page par kitni cheezein" defaultValue={String(perPage)} style={{flex:1,minWidth:120}}>
    {PAGE_SIZES.map(n=><option key={n} value={n}>{n} fi page</option>)}</CustomSelect>
   <button className="btn" style={{background:t.accent,minHeight:52}}>Filters lagayein</button>
  </div></details></form>
  {shownCollections.length>0&&<nav className={styles.pills} aria-label="Collections chunein">
   <Link className={`${styles.pill} ${!collection?styles.pillOn:''}`} style={!collection?{background:t.accent}:undefined} aria-current={!collection?'true':undefined} href={collectionHref('')}>Sab<span className={styles.pillCount}>{totalActive}</span></Link>
   {shownCollections.map(c=><Link key={c.id} className={`${styles.pill} ${collection===c.slug?styles.pillOn:''}`} style={collection===c.slug?{background:t.accent}:undefined} aria-current={collection===c.slug?'true':undefined} href={collectionHref(c.slug)}>{c.title}<span className={styles.pillCount}>{c._count.products}</span></Link>)}
   <Link className={styles.pill} href={`/s/${storeSlug}/collections`}>Sab collections →</Link>
  </nav>}
  {((saleCount>0||sale)||(stockCount<stockBase.length||stockOnly))&&<nav className={styles.pills} aria-label="Sale aur stock">
   {(saleCount>0||sale)&&<Link className={`${styles.pill} ${sale?styles.pillOn:''}`} style={sale?{background:t.accent}:undefined} aria-current={sale?'true':undefined} href={href({sale:!sale})}>{sale?'\u2713 ':''}Sale par hai<span className={styles.pillCount}>{saleCount}</span></Link>}
   {(stockCount<stockBase.length||stockOnly)&&<Link className={`${styles.pill} ${stockOnly?styles.pillOn:''}`} style={stockOnly?{background:t.accent}:undefined} aria-current={stockOnly?'true':undefined} href={href({stockOnly:!stockOnly})}>{stockOnly?'\u2713 ':''}Stock mein hai<span className={styles.pillCount}>{stockCount}</span></Link>}
  </nav>}
  {activeCol&&(activeCol.description||activeCol.image)&&<section className={styles.colBanner} aria-label={`${activeCol.title} ke baray mein`}>
   {activeCol.image&&<img className={styles.colBannerImg} src={activeCol.image} alt={activeCol.title} loading="lazy"/>}
   <div className={styles.colBannerText}><h2>{activeCol.title}</h2>
   {activeCol.description&&<p>{activeCol.description}</p>}</div></section>}
  {hasFilters&&<div className={styles.chips}>Lage hue filters:
   {q&&<Link className={styles.chip} href={href({q:''})} aria-label={`Talash ${q} hatayein`}>&ldquo;{q}&rdquo;<span aria-hidden="true">&times;</span></Link>}
   {activeCol&&!fixedCollectionSlug&&<Link className={styles.chip} href={collectionHref('')} aria-label={`Collection ${activeCol.title} hatayein`}>{activeCol.title}<span aria-hidden="true">&times;</span></Link>}
   {sale&&<Link className={styles.chip} href={href({sale:false})} aria-label="Sale filter hatayein">Sale par hai<span aria-hidden="true">&times;</span></Link>}
   {stockOnly&&<Link className={styles.chip} href={href({stockOnly:false})} aria-label="Stock filter hatayein">Stock mein hai<span aria-hidden="true">&times;</span></Link>}
   {tag&&<Link className={styles.chip} href={href({tag:''})} aria-label={`Tag ${tag} hatayein`}>#{tag}<span aria-hidden="true">&times;</span></Link>}
   {vendor&&<Link className={styles.chip} href={href({vendor:''})} aria-label={`Brand ${vendor} hatayein`}>{vendor}<span aria-hidden="true">&times;</span></Link>}
   {type&&<Link className={styles.chip} href={href({type:''})} aria-label={`Qisam ${type} hatayein`}>{type}<span aria-hidden="true">&times;</span></Link>}
   {minRating!==undefined&&<Link className={styles.chip} href={href({rating:undefined})} aria-label="Rating filter hatayein">{minRating}★ ya zyada<span aria-hidden="true">&times;</span></Link>}
   {(price.min!==undefined||price.max!==undefined)&&<Link className={styles.chip} href={href({min:undefined,max:undefined})} aria-label="Qeemat filter hatayein">{currency} {price.min??0}–{price.max??'∞'}<span aria-hidden="true">&times;</span></Link>}
   {sort!=='new'&&<Link className={styles.chip} href={href({sort:'new'})} aria-label="Tarteeb hatayein">{sortLabel[sort]||sort}<span aria-hidden="true">&times;</span></Link>}
   <Link className={styles.clearAll} style={{color:t.accent}} href={basePath}>Sab saaf karein</Link></div>}
  {filtered.length===0?<EmptyState kind={q?'search':'products'} filtered={totalActive>0} headingLevel={2}
   title={totalActive===0?'Abhi koi cheez nahi hai':q?`“${q}” ke liye koi cheez nahi mili`:'In filters se koi cheez nahi mili'}
   description={totalActive===0?'Is store ne abhi koi cheez nahi lagayi. Thodi dair baad dobara dekhein.'
    :q?'Spelling check karein, kam alfaaz likhein, ya talash saaf karke sab cheezein dekhein.'
    :'Is combination se kuch nahi mila. Filters saaf karein to sab cheezein nazar aayengi.'}
   action={totalActive>0?{label:'Filters saaf karein',href:basePath}:{label:'Store ka pehla page dekhein',href:`/s/${storeSlug}`}}>
   {suggestion&&<p style={{margin:0}}>Kya aap ka matlab tha <Link href={href({q:suggestion})} style={{color:t.accent,fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 4px'}}>{suggestion}</Link>?</p>}
  </EmptyState>
  :<><ViewToggle view={view} accent={t.accent} hrefFor={v=>href({view:v,page:paged.page})}/>
   <div className={`grid grid4 ${view==='list'?catalogViewStyles.list:''}`}>{products.map((p:any,i:number)=><div key={p.id} className={styles.item} style={{animationDelay:`${Math.min(i,11)*55}ms`}}><ProductCard slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={reviewsOn}/></div>)}</div>
   <Pagination page={paged.page} totalPages={paged.totalPages} accent={t.accent}
    from={paged.from} to={paged.to} total={paged.total} hrefFor={p=>href({page:p})}/></>}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')} reviews={reviewsOn}/>}
 </div>
}
