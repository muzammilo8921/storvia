import '../storefront-polish.css';
import CustomSelect from '../../../../components/custom-select';
import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {ProductCard} from '@/components/product-card';
import {EmptyState} from '@/components/empty-state';
import {searchProductsDetailed,searchExtras,suggestQuery,parsePriceFilter,priceFilterNotice,CATALOG_SORTS,isCatalogSort} from '@/lib/search';
import {PriceFilterFields} from '@/components/price-filter-fields';
import {ViewToggle,parseView,catalogViewStyles} from '@/components/catalog-view';import {TrustBadges} from '@/components/trust-badges';
import {hasApp} from '@/lib/apps';import {buildMetadata} from '@/lib/seo';import {listedProductWhere} from '@/lib/products';import {publicProduct} from '@/lib/public-product';
import {Breadcrumbs} from '@/components/breadcrumbs';import {romanQuery} from '@/components/roman-search';import {Pagination} from '@/components/pagination';
import {parseRatingFilter,parsePagination,paginate,filterCatalog,catalogFacets,pickFacet,RATING_FILTERS,PAGE_SIZES,DEFAULT_PAGE_SIZE,catalogFilterNotice} from '@/lib/catalog';
import {CatalogFilterNotice} from '@/components/catalog-filter-notice';
import {SearchQueryField} from '@/components/search-query-field'; // dec31-next148
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);
 const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
 const q=firstParam(sp.q).slice(0,100);
 // Search results are per-visitor: noindex (robots.txt disallows /search too).
 return buildMetadata({title:q?`Talash “${q}” — ${store?.name||'Store'}`:`Talash — ${store?.name||'Store'}`,
  description:q?`${store?.name||'Is store'} mein “${q}” ke results`:'Is store mein product talash karein',
  siteName:store?.name,noindex:true});
}
/** Full storefront search results (complete100/085): relevance-ranked products
 * plus matching collections/pages/posts, sort + collection/price/sale/stock
 * filters (same wiring as /shop), and a
 * did-you-mean / popular-products fallback when nothing matches. */
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;
 const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
 const spN:any=Object.fromEntries(Object.entries(sp||{}).map(([k,v])=>[k,firstParam(v)]));
 const qRaw=firstParam(spN.q).trim();const q=qRaw.slice(0,100); // dec31-next148
 const collections=await prisma.collection.findMany({where:{storeId:store.id},
  select:{id:true,slug:true,title:true,noindex:true,_count:{select:{products:{where:listedProductWhere()}}}}});
 // Ignore unknown collection/sort params instead of silently filtering to
 // zero results while the selects appear to show All/Best-match.
 const rawCollection=(spN.collection||'').toString();
 const collection=collections.some(c=>c.slug===rawCollection)?rawCollection:'';
 // dec29-next71: khaali/noindex collections dropdown mein theen — chunne
 // par 0 results aur ilzaam spelling par. Sirf bhari collections
 // dikhayein; jo pehle se chuni hui hai wo option rehna chahiye warna
 // select "Sab collections" dikha kar chhupa filter rakhta.
 const dropdownCollections=collections.filter(c=>(c._count.products>0&&!c.noindex)||c.slug===collection);
 const rawSort=(spN.sort||'relevance').toString();
 const reviewsOn=hasApp(store as any,'reviews');
 const sort=isCatalogSort(rawSort)&&(reviewsOn||rawSort!=='rating')?rawSort:'relevance';
 const view=parseView(spN.view);
 const sale=spN.sale==='1';const stockOnly=spN.stock==='1';const price=parsePriceFilter(spN);
 const priceNotice=priceFilterNotice(spN,currency); // dec31-next125 ghalat/ulta qeemat chup chaap nahi
 const minRating=reviewsOn?parseRatingFilter(spN.rating):undefined;const {page,perPage}=parsePagination(spN);
 const wishlist=hasApp(store as any,'wishlist');
 let tag='',vendor='',type='';
 const href=(over:any)=>{const n=new URLSearchParams();
  const v={q:q.trim(),collection,sort,sale,stockOnly,tag,vendor,type,rating:minRating,min:price.min,max:price.max,view,per:perPage,page:1,...over};
  if(v.q)n.set('q',v.q);if(v.collection)n.set('collection',v.collection);
  if(v.sort&&v.sort!=='relevance')n.set('sort',v.sort);
  if(v.sale)n.set('sale','1');if(v.stockOnly)n.set('stock','1');
  if(v.tag)n.set('tag',v.tag);if(v.vendor)n.set('vendor',v.vendor);if(v.type)n.set('type',v.type);
  if(v.rating!==undefined)n.set('rating',String(v.rating));
  if(v.min!==undefined)n.set('min',String(v.min));if(v.max!==undefined)n.set('max',String(v.max));if(v.view==='list')n.set('view','list');
  if(v.per!==DEFAULT_PAGE_SIZE)n.set('per',String(v.per));if(v.page>1)n.set('page',String(v.page));
  const qs=n.toString();return `/s/${storeSlug}/search${qs?'?'+qs:''}`};
 const rq=romanQuery(q);
 const [found,extras]=q.trim()?await Promise.all([
   searchProductsDetailed(store.id,rq,{collectionSlug:collection||undefined,sort,
     minPrice:price.min,maxPrice:price.max,sale,stockOnly}),
   searchExtras(store.id,rq)]):[{products:[],correctedQuery:null},{collections:[],pages:[],posts:[]}];
 const facets=catalogFacets(found.products);
 tag=pickFacet(spN.tag,facets.tags);vendor=pickFacet(spN.vendor,facets.vendors);type=pickFacet(spN.type,facets.types);
 const filtered=filterCatalog(found.products,{tag,vendor,type,minRating});
 // dec31-next126: link ki ghalat/purani chhant chup chaap na gire.
 const filterNotice=catalogFilterNotice(spN,{collection,sort,
  sortLabel:CATALOG_SORTS.find(x=>x.value===sort)?.label||sort,
  rating:minRating,tag,vendor,type,perPage,reviewsOn});
 const paged=paginate(filtered,page,perPage);
 const products=paged.items;const correctedQuery=found.correctedQuery;
 const suggestion=q.trim()&&filtered.length===0?await suggestQuery(store.id,rq):null;
 // dec28-next25: popular fallback cards need variants (same false
 // sold-out/base-price trap as related cards).
 const popular=q.trim()&&filtered.length===0
  ?await prisma.product.findMany({where:{storeId:store.id,...listedProductWhere()},orderBy:[{featured:'desc'},{createdAt:'desc'}],take:8,include:{variants:{orderBy:{position:'asc'},take:200,select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}}):[];
 const pill:React.CSSProperties={display:'inline-flex',alignItems:'center',minHeight:52,padding:'8px 16px',touchAction:'manipulation',WebkitTapHighlightColor:'transparent',
  borderRadius:999,fontSize:13.5,fontWeight:600,textDecoration:'none',
  background:'rgba(255,255,255,.65)',border:'1px solid rgba(17,24,39,.09)',color:'#374151',
  backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)'};
 const pillOn:React.CSSProperties={...pill,background:t.accent,color:'#fff',borderColor:'transparent'};
 return <div><Breadcrumbs jsonLd={false} items={[{name:store.name,href:`/s/${storeSlug}`},{name:'Talash'}]}/><h1 style={{letterSpacing:-1}}>Talash{q.trim()?<> — “{q.trim()}” ke liye</>:null}</h1>
  <form className="card" style={{marginBottom:16}} action={`/s/${storeSlug}/search`} role="search">
   {sale&&<input type="hidden" name="sale" value="1"/>}{stockOnly&&<input type="hidden" name="stock" value="1"/>}{view==='list'&&<input type="hidden" name="view" value="list"/>}
   <div className="row">
   <SearchQueryField placeholder="Product likhein — jaisay kurta, shoes, watch…" defaultValue={q} autoFocus={!q.trim()} ariaLabel="Store mein talash karein" style={{flex:'2 1 200px',minWidth:'min(200px,100%)'}}/>
   <button className="btn" style={{background:t.accent,minHeight:52}}>Talash karein</button>
   </div>
   <details open={!!(collection||sort!=='relevance'||price.min!==undefined||price.max!==undefined||priceNotice||filterNotice||tag||vendor||type||minRating!==undefined||perPage!==DEFAULT_PAGE_SIZE)}
    style={{marginTop:12,border:'1px solid rgba(17,24,39,.09)',borderRadius:14,padding:'2px 12px 12px'}}>
    <summary style={{cursor:'pointer',fontWeight:700,minHeight:52,display:'flex',alignItems:'center'}}>Filters / Tarteeb <span className="muted" style={{fontWeight:400}}>&nbsp;(optional — collection, qeemat, sort)</span></summary>
    <div className="row">
   <CustomSelect className="input" name="collection" defaultValue={collection} aria-label="Collection chunein" style={{flex:'1 1 160px',minWidth:'min(160px,100%)'}}>
    <option value="">Sab collections</option>{dropdownCollections.map(c=><option key={c.id} value={c.slug}>{c.title}</option>)}</CustomSelect>
   <CustomSelect className="input" name="sort" defaultValue={sort} aria-label="Tarteeb (sort)" style={{flex:'1 1 160px',minWidth:'min(160px,100%)'}}>
    {CATALOG_SORTS.filter(x=>reviewsOn||x.value!=='rating').map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</CustomSelect>
   <PriceFilterFields currency={currency} sp={spN}/>
   {facets.tags.length>0&&<CustomSelect className="input" name="tag" aria-label="Tag chunein" defaultValue={tag} style={{flex:'1 1 140px',minWidth:'min(140px,100%)'}}>
    <option value="">Sab tags</option>{facets.tags.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {facets.vendors.length>0&&<CustomSelect className="input" name="vendor" aria-label="Brand chunein" defaultValue={vendor} style={{flex:'1 1 140px',minWidth:'min(140px,100%)'}}>
    <option value="">Sab brands</option>{facets.vendors.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {facets.types.length>0&&<CustomSelect className="input" name="type" aria-label="Qisam chunein" defaultValue={type} style={{flex:'1 1 140px',minWidth:'min(140px,100%)'}}>
    <option value="">Sab qismein</option>{facets.types.map(v=><option key={v} value={v}>{v}</option>)}</CustomSelect>}
   {reviewsOn&&facets.rated>0&&<CustomSelect className="input" name="rating" aria-label="Kam se kam rating" defaultValue={minRating?String(minRating):''} style={{flex:'1 1 140px',minWidth:'min(140px,100%)'}}>
    {RATING_FILTERS.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</CustomSelect>}
   <CustomSelect className="input" name="per" aria-label="Har page par kitnay" defaultValue={String(perPage)} style={{flex:'1 1 120px',minWidth:'min(120px,100%)'}}>
    {PAGE_SIZES.map(n=><option key={n} value={n}>{n} / page</option>)}</CustomSelect>
    </div>
   </details>
  <p className="muted" style={{margin:'8px 0 0',fontSize:13}}>Roman Urdu ya English — jaisay &ldquo;kurta&rdquo;, &ldquo;gents shoes&rdquo;, &ldquo;bachon ke kapray&rdquo;. Spelling thodi ghalat ho to bhi qareebi results dikha dein ge.</p>
  </form>
  {qRaw.length>100&&<p role="status" style={{color:'#92400e',fontWeight:600,overflowWrap:'anywhere'}}>Link wali talash {qRaw.length} harf ki thi — talash ki had 100 harf hai, is liye pehle 100 harf par results dikha rahe hain, baaki alfaaz talash mein nahi gaye. Sirf product ka naam ya 2–3 khaas alfaaz likh kar dobara talash karein. Paisay nahi katay.</p>}
  <CatalogFilterNotice notice={filterNotice}/>
  {q.trim()&&<nav className="row" style={{gap:8,flexWrap:'wrap',marginBottom:24}} aria-label="Stock aur sale ki chhant">
   <Link aria-current={sale?'true':undefined} style={sale?pillOn:pill} href={href({sale:!sale})}>{sale?'\u2713 ':''}Sale par hai</Link>
   <Link aria-current={stockOnly?'true':undefined} style={stockOnly?pillOn:pill} href={href({stockOnly:!stockOnly})}>{stockOnly?'\u2713 ':''}Stock mein hai</Link>
   {(price.min!==undefined||price.max!==undefined)&&<Link style={pill} href={href({min:undefined,max:undefined})} aria-label="Qeemat wali chhant hataein">{currency} {price.min??0}–{price.max??'∞'} ×</Link>}
   {tag&&<Link style={pill} href={href({tag:''})} aria-label={`Tag ${tag} hataein`}>#{tag} ×</Link>}
   {vendor&&<Link style={pill} href={href({vendor:''})} aria-label={`Brand ${vendor} hataein`}>{vendor} ×</Link>}
   {type&&<Link style={pill} href={href({type:''})} aria-label={`Qisam ${type} hataein`}>{type} ×</Link>}
   {minRating!==undefined&&<Link style={pill} href={href({rating:undefined})} aria-label="Rating wali chhant hataein">{minRating}★ ya zyada ×</Link>}
  </nav>}
  {!q.trim()?<EmptyState kind="search" headingLevel={2} title="Kya talash kar rahay hain?"
    description="Product ka naam ya collection likhein — Roman Urdu bhi chalegi."
    secondaryAction={{label:'Sab products dekhein',href:`/s/${storeSlug}/shop`}}/>
  :filtered.length===0?<>
    <div style={{marginBottom:24}}><EmptyState kind="search" headingLevel={2}
     title={`Kuch nahi mila:  “${q.trim()}”`}
     description="Spelling check karein, kam alfaaz likhein, ya saari products dekh lein — Roman Urdu bhi chalegi."
     secondaryAction={{label:'Sab products dekhein',href:`/s/${storeSlug}/shop`}}>
     {suggestion&&<p style={{margin:0}}>Kya aap ka matlab <Link href={href({q:suggestion,collection:'',sale:false,stockOnly:false,tag:'',vendor:'',type:'',rating:undefined,min:undefined,max:undefined})} data-suggestionClear="suggestionClear"
       style={{color:t.accent,fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 4px'}}>{suggestion}</Link> tha?</p>}
     {(collection||sale||stockOnly||tag||vendor||type||minRating!==undefined||price.min!==undefined||price.max!==undefined)&&<p style={{margin:'8px 0 0'}}>In chhanton ke saath kuch nahi mila — <Link href={href({collection:'',sale:false,stockOnly:false,tag:'',vendor:'',type:'',rating:undefined,min:undefined,max:undefined})}
       style={{color:t.accent,fontWeight:800,display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 4px'}}>chhant saaf karein</Link>.</p>}
    </EmptyState></div>
    {popular.length>0&&<><h2>Abhi mashhoor (Popular)</h2>
     <ViewToggle view={view} accent={t.accent} hrefFor={v=>href({view:v,page:paged.page})}/>
     <div className={`grid grid4 sv-stagger ${view==='list'?catalogViewStyles.list:''}`}>{popular.map(p=><ProductCard key={p.id} slug={storeSlug} product={publicProduct(p)} currency={currency} accent={t.accent} wishlist={wishlist} reviews={reviewsOn}/>)}</div></>}
   </>
  :<><p className="muted" role="status">{filtered.length} result mile{paged.totalPages>1?<> · page {paged.page} / {paged.totalPages}</>:null}
     {correctedQuery&&<> — &ldquo;{q.trim()}&rdquo; bilkul waisa nahi mila, qareebi <b>{correctedQuery}</b> dikha rahe hain</>}
    {!correctedQuery&&rq!==q.trim().toLowerCase()&&<> — Roman Urdu samajh kar &ldquo;{rq}&rdquo; ke results</>}</p>
    <TrustBadges compact codEnabled={!!store.settingsObj.codEnabled} bankTransferEnabled={!!(store.settingsObj as any).bankTransferEnabled} trackHref={`/s/${storeSlug}/track`}/>
    <ViewToggle view={view} accent={t.accent} hrefFor={v=>href({view:v,page:paged.page})}/>
    <div className={`grid grid4 sv-stagger ${view==='list'?catalogViewStyles.list:''}`}>{products.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={wishlist} reviews={reviewsOn}/>)}</div>
    <Pagination page={paged.page} totalPages={paged.totalPages} accent={t.accent}
     from={paged.from} to={paged.to} total={paged.total} hrefFor={p=>href({page:p})}/></>}
  {(extras.collections.length>0||extras.pages.length>0||extras.posts.length>0)&&
   <div className="card" style={{marginTop:24}}><h2 style={{marginTop:0}}>Aur results</h2>
    <div style={{display:'grid',gap:8}}>
     {extras.collections.map(c=><Link key={c.id} href={`/s/${storeSlug}/collections/${encodeURIComponent(c.slug)}`} style={{display:'flex',alignItems:'center',minHeight:52,overflowWrap:'anywhere'}}>Collection dekhein: <b>{c.title}</b></Link>)}
     {extras.pages.map(p=><Link key={p.id} href={`/s/${storeSlug}/pages/${encodeURIComponent(p.slug)}`} style={{display:'flex',alignItems:'center',minHeight:52,overflowWrap:'anywhere'}}>Page dekhein: <b>{p.title}</b></Link>)}
     {extras.posts.map(p=><Link key={p.id} href={`/s/${storeSlug}/blog/${encodeURIComponent(p.slug)}`} style={{display:'flex',alignItems:'center',minHeight:52,overflowWrap:'anywhere'}}>Blog parhein: <b>{p.title}</b></Link>)}
    </div></div>}
 </div>;
}
