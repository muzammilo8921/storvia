import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {listedProductWhere} from '@/lib/products';
import {buildMetadata,storeCanonicalUrl,itemListJsonLd} from '@/lib/seo';
import {JsonLd} from '@/components/json-ld';import {Breadcrumbs} from '@/components/breadcrumbs';
import {EmptyState} from '@/components/empty-state';import {SafeImage} from '@/components/safe-image';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Store not found',noindex:true});
 return buildMetadata({title:`Collections — ${store.name}`,
  description:`Browse every collection at ${store.name}.`,
  path:storeCanonicalUrl(store as any,'/collections'),
  image:store.themeObj.heroImage,siteName:store.name});
}
/** Collections index (Shopify /collections parity): every indexable
 * collection with cover, description and live product count. */
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);if(!store)notFound();
 const t=store.themeObj;
 const collections=await prisma.collection.findMany({
  where:{storeId:store.id,noindex:false},orderBy:{title:'asc'},
  include:{_count:{select:{products:{where:listedProductWhere()}}},
   products:{where:listedProductWhere(),orderBy:{createdAt:'desc'},take:1,
    select:{image:true}}}});
 return <div>
  <JsonLd data={itemListJsonLd({name:`Collections at ${store.name}`,
   path:storeCanonicalUrl(store as any,'/collections'),
   items:collections.map(c=>({name:c.title,
    path:storeCanonicalUrl(store as any,`/collections/${encodeURIComponent(c.slug)}`),
    image:c.image||c.products[0]?.image}))})}/>
  <Breadcrumbs items={[{name:store.name,href:`/s/${storeSlug}`},{name:'Collections',href:`/s/${storeSlug}/collections`}]}/>
  <h1 style={{letterSpacing:-1,marginBottom:4}}>Collections</h1>
  <p className="muted" style={{marginTop:0}}>{collections.length} {collections.length===1?'collection':'collections'}</p>
  {collections.length===0
   ?<EmptyState kind="products" headingLevel={2} title="No collections yet"
     description="This store has not created any collections yet."
     action={{label:'Browse all products',href:`/s/${storeSlug}/shop`}}/>
   :<div className="grid grid4">{collections.map(c=>
     <Link key={c.id} href={`/s/${storeSlug}/collections/${encodeURIComponent(c.slug)}`}
      className="product-card" style={{display:'block',color:'inherit',textDecoration:'none'}}>
      <SafeImage src={c.image||c.products[0]?.image} alt={c.title} width={800} height={600}
       loading="lazy" decoding="async"/>
      <div className="product-body"><b>{c.title}</b>
       <div className="muted" style={{marginTop:4,fontSize:13}}>
        {c._count.products} {c._count.products===1?'product':'products'}</div>
       {c.description&&<div className="muted" style={{marginTop:6,fontSize:13.5,lineHeight:1.55}}>
        {c.description.length>120?c.description.slice(0,120)+'…':c.description}</div>}
       <div style={{marginTop:10,fontWeight:700,color:t.accent}}>Shop collection →</div>
      </div></Link>)}</div>}
 </div>;
}
