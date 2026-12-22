import CustomSelect from '../../../../components/custom-select';

import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';import {ProductCard} from '@/components/product-card';import {hasApp} from '@/lib/apps';import {RecentlyViewed} from '@/components/recently-viewed';import {searchProducts,suggestQuery} from '@/lib/search';
import {JsonLd} from '@/components/json-ld';import styles from './shop.module.css';import {buildMetadata,itemListJsonLd} from '@/lib/seo';
import {EmptyState} from '@/components/empty-state';
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Store not found',noindex:true});
 const q=(sp.q||'').toString().slice(0,80);
 return buildMetadata({title:q?`Search “${q}” — ${store.name}`:`Shop — ${store.name}`,
  description:store.description||`Browse all products at ${store.name}.`,
  path:`/s/${storeSlug}/shop`,image:store.themeObj.heroImage,siteName:store.name,noindex:!!q});
}
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const q=(sp.q||'').toString().trim().slice(0,100);const collectionRaw=(sp.collection||'').toString();
 const sale=sp.sale==='1';const stockOnly=sp.stock==='1';
 const sortRaw=(sp.sort||'new').toString();const sort=['new','price-low','price-high','title'].includes(sortRaw)?sortRaw:'new';
 const [collections,totalActive]=await Promise.all([
  prisma.collection.findMany({where:{storeId:store.id},orderBy:{title:'asc'},
   include:{_count:{select:{products:{where:{status:'active'}}}}}}),
  prisma.product.count({where:{storeId:store.id,status:'active'}})]);
 const collection=collections.some(c=>c.slug===collectionRaw)?collectionRaw:'';
 const rawProducts=await searchProducts(store.id,q,{collectionSlug:collection||undefined,sort:q&&sort==='new'?'relevance':sort});
 const isSale=(p:any)=>!!p.compareAt&&p.compareAt>p.price;
 const saleCount=rawProducts.filter(isSale).length;
 const stockCount=rawProducts.filter((p:any)=>p.stock>0).length;
 const products=rawProducts.filter((p:any)=>(!sale||isSale(p))&&(!stockOnly||p.stock>0));
 const suggestion=q&&rawProducts.length===0?await suggestQuery(store.id,q):null;
 const href=(over:any)=>{const n=new URLSearchParams();const v={q,collection,sort,sale,stockOnly,...over};
  if(v.q)n.set('q',v.q);if(v.collection)n.set('collection',v.collection);if(v.sort&&v.sort!=='new')n.set('sort',v.sort);if(v.sale)n.set('sale','1');if(v.stockOnly)n.set('stock','1');
  const qs=n.toString();return `/s/${storeSlug}/shop${qs?'?'+qs:''}`};
 const activeCol=collections.find(c=>c.slug===collection);
 // Hide empty collections from the picker/pills (they only lead to a dead end),
 // but keep the active one visible so a direct link still shows its context.
 const shownCollections=collections.filter(c=>c._count.products>0||c.slug===collection);
 const sortLabel:any={'price-low':'Price: low to high','price-high':'Price: high to low',title:'Title A-Z'};
 const hasFilters=!!(q||collection||sort!=='new'||sale||stockOnly);
 return <div><JsonLd data={itemListJsonLd({name:`Products at ${store.name}`,path:`/s/${storeSlug}/shop`,items:products.map((p:any)=>({name:p.title,path:`/s/${storeSlug}/product/${p.id}`,image:p.image,price:p.price,currency}))})}/>
  <div className={styles.head}><h1 style={{letterSpacing:-1}}>Shop</h1>
  <p className={styles.count} aria-live="polite"><b>{products.length}</b> {products.length===1?'product':'products'}{activeCol?<> in <b>{activeCol.title}</b></>:null}{q?<> matching &ldquo;<b>{q}</b>&rdquo;</>:null}</p></div>
  <form className={styles.bar} role="search">{sale&&<input type="hidden" name="sale" value="1"/>}{stockOnly&&<input type="hidden" name="stock" value="1"/>}<div className="row">
   <input className="input" type="search" name="q" aria-label="Search products" placeholder="Search products..." defaultValue={q} maxLength={100} enterKeyHint="search" autoComplete="off" style={{flex:2,minWidth:200}}/>
   <CustomSelect className="input" name="collection" aria-label="Collection" defaultValue={collection} style={{flex:1,minWidth:160}}>
    <option value="">All collections</option>{shownCollections.map(c=><option key={c.id} value={c.slug}>{c.title} ({c._count.products})</option>)}</CustomSelect>
   <CustomSelect className="input" name="sort" aria-label="Sort products" defaultValue={sort} style={{flex:1,minWidth:160}}>
    <option value="new">{q?'Best match':'Newest'}</option><option value="price-low">Price: low to high</option>
    <option value="price-high">Price: high to low</option><option value="title">Title A-Z</option></CustomSelect>
   <button className="btn" style={{background:t.accent}}>Search</button>
  </div></form>
  {shownCollections.length>0&&<nav className={styles.pills} aria-label="Collections">
   <Link className={`${styles.pill} ${!collection?styles.pillOn:''}`} style={!collection?{background:t.accent}:undefined} aria-current={!collection?'true':undefined} href={href({collection:''})}>All<span className={styles.pillCount}>{totalActive}</span></Link>
   {shownCollections.map(c=><Link key={c.id} className={`${styles.pill} ${collection===c.slug?styles.pillOn:''}`} style={collection===c.slug?{background:t.accent}:undefined} aria-current={collection===c.slug?'true':undefined} href={href({collection:c.slug})}>{c.title}<span className={styles.pillCount}>{c._count.products}</span></Link>)}
  </nav>}
  {((saleCount>0||sale)||(stockCount<rawProducts.length||stockOnly))&&<nav className={styles.pills} aria-label="Availability and offers">
   {(saleCount>0||sale)&&<Link className={`${styles.pill} ${sale?styles.pillOn:''}`} style={sale?{background:t.accent}:undefined} aria-current={sale?'true':undefined} href={href({sale:!sale})}>{sale?'\u2713 ':''}On sale<span className={styles.pillCount}>{saleCount}</span></Link>}
   {(stockCount<rawProducts.length||stockOnly)&&<Link className={`${styles.pill} ${stockOnly?styles.pillOn:''}`} style={stockOnly?{background:t.accent}:undefined} aria-current={stockOnly?'true':undefined} href={href({stockOnly:!stockOnly})}>{stockOnly?'\u2713 ':''}In stock<span className={styles.pillCount}>{stockCount}</span></Link>}
  </nav>}
  {activeCol&&(activeCol.description||activeCol.image)&&<section className={styles.colBanner} aria-label={`About ${activeCol.title}`}>
   {activeCol.image&&<img className={styles.colBannerImg} src={activeCol.image} alt="" loading="lazy"/>}
   <div className={styles.colBannerText}><h2>{activeCol.title}</h2>
   {activeCol.description&&<p>{activeCol.description}</p>}</div></section>}
  {hasFilters&&<div className={styles.chips}>Active filters:
   {q&&<Link className={styles.chip} href={href({q:''})} aria-label={`Remove search ${q}`}>&ldquo;{q}&rdquo;<span aria-hidden="true">&times;</span></Link>}
   {activeCol&&<Link className={styles.chip} href={href({collection:''})} aria-label={`Remove collection ${activeCol.title}`}>{activeCol.title}<span aria-hidden="true">&times;</span></Link>}
   {sale&&<Link className={styles.chip} href={href({sale:false})} aria-label="Remove on-sale filter">On sale<span aria-hidden="true">&times;</span></Link>}
   {stockOnly&&<Link className={styles.chip} href={href({stockOnly:false})} aria-label="Remove in-stock filter">In stock<span aria-hidden="true">&times;</span></Link>}
   {sort!=='new'&&<Link className={styles.chip} href={href({sort:'new'})} aria-label="Remove sorting">{sortLabel[sort]||sort}<span aria-hidden="true">&times;</span></Link>}
   <Link className={styles.clearAll} style={{color:t.accent}} href={`/s/${storeSlug}/shop`}>Clear all</Link></div>}
  {products.length===0?<EmptyState kind={q?'search':'products'} filtered={totalActive>0} headingLevel={2}
   title={totalActive===0?'No products yet':q?`No products found for “${q}”`:'No products match these filters'}
   description={totalActive===0?'This store has not added any products yet. Please check back soon.'
    :q?'Check the spelling, try fewer words, or clear the search to browse the full catalog.'
    :'Nothing in the catalog matches this combination. Clear the filters to see every product.'}
   action={totalActive>0?{label:'Clear filters',href:`/s/${storeSlug}/shop`}:{label:'Visit store home',href:`/s/${storeSlug}`}}>
   {suggestion&&<p style={{margin:0}}>Did you mean <Link href={href({q:suggestion})} style={{color:t.accent,fontWeight:700}}>{suggestion}</Link>?</p>}
  </EmptyState>
  :<div className="grid grid4">{products.map((p,i)=><div key={p.id} className={styles.item} style={{animationDelay:`${Math.min(i,11)*55}ms`}}><ProductCard slug={storeSlug} product={p} currency={currency} accent={t.accent} wishlist={hasApp(store as any,'wishlist')}/></div>)}</div>}
  {hasApp(store as any,'recently')&&<RecentlyViewed slug={storeSlug} currency={currency} accent={t.accent}/>}
 </div>
}
