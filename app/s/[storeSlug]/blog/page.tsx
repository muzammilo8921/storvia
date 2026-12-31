import Link from 'next/link';import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt,filterPosts,paginate,postDate,readingMinutes,allTags} from '@/lib/blog';
import {EmptyState} from '@/components/empty-state';
import {SearchQueryField} from '@/components/search-query-field'; // dec31-next149 blog talash 100 par khamoshi se kat-ti thi (next148 residual)
import {buildMetadata,storeCanonicalUrl,itemListJsonLd} from '@/lib/seo';
import {JsonLd} from '@/components/json-ld';
import {liveWhere,displayDate,tagList} from '@/lib/content';import {SafeImage} from '@/components/safe-image';import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard';
const safeImg=(v:any)=>typeof v==='string'&&(isPublicHttpUrl(v)||isSafeInternalPath(v))?v:''; // dec29-next77
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{q?:string;tag?:string}>}){
 const {storeSlug}=await params;const sp=await searchParams;const store=await getStore(storeSlug);
 if(!store)return buildMetadata({title:'Blog',noindex:true});
 const meta=buildMetadata({title:`Blog — ${store.name}`,
  description:store.description||'Stories, guides and updates from our store.',
  path:storeCanonicalUrl(store as any,'/blog'),siteName:store.name,
  image:(store.settingsObj as any)?.ogImage||store.themeObj?.heroImage||undefined,
  noindex:!!(sp.q||sp.tag)}); // search/tag views canonicalise to /blog
 return {...meta,alternates:{...meta.alternates,
  types:{'application/rss+xml':storeCanonicalUrl(store as any,'/blog/rss.xml')}}};
}
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{q?:string|string[];page?:string|string[];tag?:string|string[]}>}){
 const {storeSlug}=await params;const sp=await searchParams;
 // dec29-next71: ?tag=a&tag=b (array param) crashed the page on
 // .toLowerCase; ?q=a&q=b searched for an array. First value wins.
 const firstParam=(v:string|string[]|undefined)=>Array.isArray(v)?String(v[0]||''):String(v||'');
 const qRaw=firstParam(sp.q).trim();const q=qRaw.slice(0,100);const tag=firstParam(sp.tag).slice(0,40).toLowerCase(); // dec31-next149
 const store=await getStore(storeSlug);if(!store)notFound();
 const all=await prisma.blogPost.findMany({where:{storeId:store.id,...liveWhere()},
  orderBy:[{publishAt:'desc'},{createdAt:'desc'}]});
 const {items:posts,page,totalPages,total}=paginate(filterPosts(all,q,tag),Number(firstParam(sp.page))||1,9);
 const tags=allTags(all);
 const slugPath=encodeURIComponent(storeSlug); // dec30-next85 slug raw hrefs/form tod deta tha
 const pageHref=(p:number)=>`/s/${slugPath}/blog?${new URLSearchParams({...(q?{q}:{}),...(tag?{tag}:{}),page:String(p)})}`;
 return <div>
  <JsonLd data={itemListJsonLd({name:`${store.name} blog`,
   path:storeCanonicalUrl(store as any,'/blog'),
   items:posts.map(p=>({name:p.title,
    path:storeCanonicalUrl(store as any,`/blog/${p.slug}`),image:p.image||undefined}))})}/>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap'}}>
   <h1 style={{margin:0}}>Blog</h1>
   <a className="muted" href={`/s/${slugPath}/blog/rss.xml`} style={{fontSize:13,display:'inline-flex',alignItems:'center',minHeight:48,padding:'0 8px'}}>RSS feed</a>
  </div>
  <form method="get" action={`/s/${slugPath}/blog`} style={{display:'flex',gap:10,margin:'18px 0',maxWidth:620,flexWrap:'wrap'}}>
   <SearchQueryField ariaLabel="Blog posts talash karein" placeholder="Post talash karein…" defaultValue={q} style={{flex:'1 1 220px',minWidth:0}}/>
   {tag&&<input type="hidden" name="tag" value={tag}/>}
   <button className="btn" type="submit" style={{minHeight:52,flex:'none'}}>Talash karein</button>
   {(q||tag)&&<Link className="btn secondary" href={`/s/${slugPath}/blog`} style={{minHeight:52,alignItems:'center'}}>Saaf karein</Link>}
  </form>
  {tags.length>0&&<nav aria-label="Blog ke tags" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}>
   {[...new Set(tags)].slice(0,30).map(t=><Link key={t} href={`/s/${slugPath}/blog?${new URLSearchParams({...(q?{q}:{}),tag:t})}`}
    className="pill" aria-current={tag===t?'true':undefined}
    style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 16px',fontSize:13.5,...(tag===t?{background:'var(--sv-accent,#6d28d9)',color:'#fff'}:{})}}>{String(t).slice(0,40)}</Link>)}
  </nav>}
  {qRaw.length>100&&<p role="status" style={{color:'#92400e',fontWeight:600,overflowWrap:'anywhere'}}>Link wali talash {qRaw.length} harf ki thi — talash ki had 100 harf hai, is liye pehle 100 harf par posts dikha rahe hain, baaki alfaaz talash mein nahi gaye. Sirf 2–3 khaas alfaaz likh kar dobara talash karein. Paisay nahi katay.</p>}
  {(q||tag)&&<p className="muted">{total} post{total===1?'':'s'} mili{q?` “${q}” ke liye`:''}{tag?` tag “${tag}” mein`:''}</p>}
  {posts.length===0?<EmptyState kind="blog" filtered={!!(q||tag)} headingLevel={2}
   title={(q||tag)?'Is talash mein koi post nahi mili':'Abhi koi post nahi hai'}
   description={q?`“${q}” se milti koi post nahi. Kam ya mukhtalif alfaaz try karein, ya talash saaf karke sab posts dekhein.`:tag?`“${tag}” tag mein abhi koi post nahi. Tag saaf karke sab posts dekhein.`:'Is store ki nayi posts yahan aayengi. Tab tak dukan ki cheezein dekh lein.'}
   action={(q||tag)?{label:'Talash saaf karein',href:`/s/${slugPath}/blog`}:{label:'Dukan dekhein',href:`/s/${slugPath}/shop`}}
   secondaryAction={(q||tag)?{label:'Dukan dekhein',href:`/s/${slugPath}/shop`}:undefined}/>:
  <div className="grid grid3">{posts.map(p=><Link key={p.id} href={`/s/${slugPath}/blog/${encodeURIComponent(p.slug)}`} className="product-card">
   {safeImg(p.image)&&<SafeImage src={safeImg(p.image)} alt={String(p.imageAlt||p.title||'').slice(0,160)} loading="lazy" decoding="async"/>}<div className="product-body"><b>{String(p.title||'Post').slice(0,160)}</b>
   <p className="muted">{autoExcerpt(p)}</p>
   {tagList(p.tags).length>0&&<p style={{display:'flex',gap:6,flexWrap:'wrap',margin:'6px 0'}}>
    {[...new Set(tagList(p.tags))].slice(0,12).map(t=><span key={t} className="pill">{String(t).slice(0,40)}</span>)}</p>}
   <span className="muted" style={{fontSize:13}}><time dateTime={displayDate(p).toISOString()}>{postDate(displayDate(p))}</time> · {readingMinutes(p.body)} minute parhna{p.authorName?` · ${String(p.authorName).slice(0,60)}`:''}</span></div></Link>)}</div>}
  {totalPages>1&&<nav aria-label="Blog ke safhay" style={{display:'flex',gap:10,justifyContent:'center',marginTop:28,flexWrap:'wrap'}}>
   {page>1&&<Link className="btn secondary" href={pageHref(page-1)} style={{minHeight:52,alignItems:'center'}}>← Nayi posts</Link>}
   <span className="muted" style={{alignSelf:'center'}}>Safha {page} / {totalPages}</span>
   {page<totalPages&&<Link className="btn secondary" href={pageHref(page+1)} style={{minHeight:52,alignItems:'center'}}>Purani posts →</Link>}
  </nav>}
 </div>;
}
