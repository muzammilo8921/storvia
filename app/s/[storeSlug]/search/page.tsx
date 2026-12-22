import CustomSelect from '../../../../components/custom-select';
import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {ProductCard} from '@/components/product-card';
import {EmptyState} from '@/components/empty-state';
import {searchProducts,searchExtras,suggestQuery} from '@/lib/search';
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);
 const q=(sp.q||'').toString().slice(0,100);
 return {title:q?`Search “${q}” — ${store?.name||'Store'}`:`Search — ${store?.name||'Store'}`,
  description:q?`Products matching ${q} at ${store?.name||'this store'}`:'Search this store'};
}
/** Full storefront search results (complete100/085): relevance-ranked products
 * plus matching collections/pages/posts, sort + collection filters, and a
 * did-you-mean / popular-products fallback when nothing matches. */
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<any>}){
 const {storeSlug}=await params;const sp=await searchParams;
 const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;const currency=t.currency||'Rs';
 const q=(sp.q||'').toString().slice(0,100);
 const collections=await prisma.collection.findMany({where:{storeId:store.id}});
 // Ignore unknown collection/sort params instead of silently filtering to
 // zero results while the selects appear to show All/Best-match.
 const rawCollection=(sp.collection||'').toString();
 const collection=collections.some(c=>c.slug===rawCollection)?rawCollection:'';
 const rawSort=(sp.sort||'relevance').toString();
 const sort=['relevance','new','price-low','price-high','title'].includes(rawSort)?rawSort:'relevance';
 const [products,extras]=q.trim()?await Promise.all([
   searchProducts(store.id,q,{collectionSlug:collection||undefined,sort}),
   searchExtras(store.id,q)]):[[],{collections:[],pages:[],posts:[]}];
 const suggestion=q.trim()&&products.length===0?await suggestQuery(store.id,q):null;
 const popular=q.trim()&&products.length===0
  ?await prisma.product.findMany({where:{storeId:store.id,status:'active'},orderBy:[{featured:'desc'},{createdAt:'desc'}],take:8}):[];
 return <div><h1 style={{letterSpacing:-1}}>Search{q.trim()?<> for “{q.trim()}”</>:null}</h1>
  <form className="card" style={{marginBottom:24}} action={`/s/${storeSlug}/search`}><div className="row">
   <input className="input" type="search" name="q" placeholder="Search products, SKU, collections…" defaultValue={q} autoFocus maxLength={100} enterKeyHint="search" autoComplete="off" aria-label="Search this store" style={{flex:2,minWidth:200}}/>
   <CustomSelect className="input" name="collection" defaultValue={collection} aria-label="Filter by collection" style={{flex:1,minWidth:160}}>
    <option value="">All collections</option>{collections.map(c=><option key={c.id} value={c.slug}>{c.title}</option>)}</CustomSelect>
   <CustomSelect className="input" name="sort" defaultValue={sort} aria-label="Sort results" style={{flex:1,minWidth:160}}>
    <option value="relevance">Best match</option><option value="new">Newest</option>
    <option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
    <option value="title">Title A-Z</option></CustomSelect>
   <button className="btn" style={{background:t.accent}}>Search</button>
  </div></form>
  {!q.trim()?<EmptyState kind="search" headingLevel={2} title="What are you looking for?"
    description="Search by product name, SKU or collection."
    secondaryAction={{label:'Browse all products',href:`/s/${storeSlug}/shop`}}/>
  :products.length===0?<>
    <div style={{marginBottom:24}}><EmptyState kind="search" headingLevel={2}
     title={`No products found for “${q.trim()}”`}
     secondaryAction={{label:'Browse all products',href:`/s/${storeSlug}/shop`}}>
     {suggestion&&<p style={{margin:0}}>Did you mean <Link href={`/s/${storeSlug}/search?q=${encodeURIComponent(suggestion)}${collection?`&collection=${encodeURIComponent(collection)}`:''}${sort!=='relevance'?`&sort=${sort}`:''}`}
       style={{color:t.accent,fontWeight:700}}>{suggestion}</Link>?</p>}
     {collection&&<p style={{margin:'8px 0 0'}}>No matches in this collection — <Link href={`/s/${storeSlug}/search?q=${encodeURIComponent(q.trim())}${sort!=='relevance'?`&sort=${sort}`:''}`}
       style={{color:t.accent,fontWeight:700}}>search all collections</Link>.</p>}
    </EmptyState></div>
    {popular.length>0&&<><h2>Popular right now</h2>
     <div className="grid grid4">{popular.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent}/>)}</div></>}
   </>
  :<><p className="muted" role="status">{products.length} result{products.length===1?'':'s'}</p>
    <div className="grid grid4">{products.map(p=><ProductCard key={p.id} slug={storeSlug} product={p} currency={currency} accent={t.accent}/>)}</div></>}
  {(extras.collections.length>0||extras.pages.length>0||extras.posts.length>0)&&
   <div className="card" style={{marginTop:24}}><h2 style={{marginTop:0}}>More results</h2>
    <div style={{display:'grid',gap:8}}>
     {extras.collections.map(c=><Link key={c.id} href={`/s/${storeSlug}/shop?collection=${c.slug}`}>Collection: <b>{c.title}</b></Link>)}
     {extras.pages.map(p=><Link key={p.id} href={`/s/${storeSlug}/pages/${p.slug}`}>Page: <b>{p.title}</b></Link>)}
     {extras.posts.map(p=><Link key={p.id} href={`/s/${storeSlug}/blog/${p.slug}`}>Blog: <b>{p.title}</b></Link>)}
    </div></div>}
 </div>;
}
