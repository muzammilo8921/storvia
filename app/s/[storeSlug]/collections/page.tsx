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
 const t=store.themeObj;const enc=encodeURIComponent(storeSlug);
 // dec30-next86: accent normalize nahi hota — url(evil) rang, be-had title/naam.
 const accent=typeof t.accent==='string'&&/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(t.accent.trim())?t.accent.trim():undefined;
 const cap=(v:any,n:number)=>typeof v==='string'?v.slice(0,n):'';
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
  <Breadcrumbs items={[{name:cap(store.name,80),href:`/s/${enc}`},{name:'Collections (majmooay)',href:`/s/${enc}/collections`}]}/>
  <h1 style={{letterSpacing:-1,marginBottom:8,overflowWrap:'anywhere'}}>Collections <span className="muted" style={{fontSize:16,fontWeight:600}}>(majmooay)</span></h1>
  <p className="muted" style={{marginTop:0}}>{collections.length===0?'Abhi koi collection nahi':`${collections.length} collection${collections.length===1?'':'s'} — jo pasand aye, usay kholein`}</p>
  {collections.length===0
   ?<EmptyState kind="products" headingLevel={2} title="Abhi koi collection nahi"
     description="Is store ne abhi collections nahi banayein — saari products seedha shop mein dekhein."
     action={{label:'Saari products dekhein',href:`/s/${enc}/shop`}}/>
   :<div className="grid grid4">{collections.map(c=>
     // dec29-next71: khaali collection ka card "baaki shop dekhein" kehta
     // tha lekin tap usi khaali collection par le jata tha.
     <Link key={c.id} href={c._count.products>0?`/s/${enc}/collections/${encodeURIComponent(c.slug)}`:`/s/${enc}/shop`}
      className="product-card" style={{display:'block',color:'inherit',textDecoration:'none'}}>
      <SafeImage src={c.image||c.products[0]?.image} alt={cap(c.title,160)} width={800} height={600}
       loading="lazy" decoding="async"/>
      <div className="product-body"><b style={{overflowWrap:'anywhere'}}>{cap(c.title,160)}</b>
       <div className="muted" style={{marginTop:8,fontSize:13}}>
        {c._count.products===0?'Abhi is mein koi product nahi':`${c._count.products} product${c._count.products===1?'':'s'}`}</div>
       {c.description&&<div className="muted" style={{marginTop:8,fontSize:13,lineHeight:1.6}}>
        {c.description.length>120?c.description.slice(0,120)+'…':c.description}</div>}
       {c._count.products>0
       ?<div style={{marginTop:10,fontWeight:700,color:accent,minHeight:52,display:'flex',alignItems:'center'}}>Ye collection dekhein →</div>
       :<div className="muted" style={{marginTop:8,fontSize:13,minHeight:48,display:'flex',alignItems:'center'}}>Products jald aa sakti hain — baaki shop dekhein</div>}
      </div></Link>)}</div>}
 </div>;
}
