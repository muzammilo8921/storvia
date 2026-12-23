import Link from 'next/link';import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt,filterPosts,paginate,postDate,readingMinutes,allTags} from '@/lib/blog';
import {EmptyState} from '@/components/empty-state';
import {buildMetadata,storeCanonicalUrl,itemListJsonLd} from '@/lib/seo';
import {JsonLd} from '@/components/json-ld';
import {liveWhere,displayDate,tagList} from '@/lib/content';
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
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{q?:string;page?:string;tag?:string}>}){
 const {storeSlug}=await params;const sp=await searchParams;const q=(sp.q||'').slice(0,100);const tag=(sp.tag||'').slice(0,40).toLowerCase();
 const store=await getStore(storeSlug);if(!store)notFound();
 const all=await prisma.blogPost.findMany({where:{storeId:store.id,...liveWhere()},
  orderBy:[{publishAt:'desc'},{createdAt:'desc'}]});
 const {items:posts,page,totalPages,total}=paginate(filterPosts(all,q,tag),Number(sp.page)||1,9);
 const tags=allTags(all);
 const pageHref=(p:number)=>`/s/${storeSlug}/blog?${new URLSearchParams({...(q?{q}:{}),...(tag?{tag}:{}),page:String(p)})}`;
 return <div>
  <JsonLd data={itemListJsonLd({name:`${store.name} blog`,
   path:storeCanonicalUrl(store as any,'/blog'),
   items:posts.map(p=>({name:p.title,
    path:storeCanonicalUrl(store as any,`/blog/${p.slug}`),image:p.image||undefined}))})}/>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap'}}>
   <h1 style={{margin:0}}>Blog</h1>
   <a className="muted" href={`/s/${storeSlug}/blog/rss.xml`} style={{fontSize:14}}>RSS feed</a>
  </div>
  <form method="get" action={`/s/${storeSlug}/blog`} style={{display:'flex',gap:10,margin:'18px 0',maxWidth:520}}>
   <input className="input" type="search" name="q" defaultValue={q} placeholder="Search posts…" aria-label="Search blog posts"/>
   <button className="btn" type="submit">Search</button>
   {(q||tag)&&<Link className="btn secondary" href={`/s/${storeSlug}/blog`}>Clear</Link>}
  </form>
  {tags.length>0&&<nav aria-label="Blog tags" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}>
   {tags.map(t=><Link key={t} href={`/s/${storeSlug}/blog?tag=${encodeURIComponent(t)}`}
    className="pill" aria-current={tag===t?'true':undefined}
    style={tag===t?{background:'var(--sv-accent,#6d28d9)',color:'#fff'}:undefined}>{t}</Link>)}
  </nav>}
  {(q||tag)&&<p className="muted">{total} result{total===1?'':'s'}{q?` for “${q}”`:''}{tag?` tagged “${tag}”`:''}</p>}
  {posts.length===0?<EmptyState kind="blog" filtered={!!q} headingLevel={2}
   title={q?'No posts match your search':'No posts yet'}
   description={q?`Nothing here matches “${q}”. Try fewer or different words, or clear the search to see every post.`:'New stories from this store will be published here. In the meantime, browse the shop.'}
   action={q?{label:'Clear search',href:`/s/${storeSlug}/blog`}:{label:'Browse the shop',href:`/s/${storeSlug}/shop`}}
   secondaryAction={q?{label:'Browse the shop',href:`/s/${storeSlug}/shop`}:undefined}/>:
  <div className="grid grid3">{posts.map(p=><Link key={p.id} href={`/s/${storeSlug}/blog/${p.slug}`} className="product-card">
   {p.image&&<img src={p.image} alt={p.imageAlt||p.title} loading="lazy" decoding="async"/>}<div className="product-body"><b>{p.title}</b>
   <p className="muted">{autoExcerpt(p)}</p>
   {tagList(p.tags).length>0&&<p style={{display:'flex',gap:6,flexWrap:'wrap',margin:'6px 0'}}>
    {tagList(p.tags).map(t=><span key={t} className="pill">{t}</span>)}</p>}
   <span className="muted" style={{fontSize:13}}><time dateTime={displayDate(p).toISOString()}>{postDate(displayDate(p))}</time> · {readingMinutes(p.body)} min read{p.authorName?` · ${p.authorName}`:''}</span></div></Link>)}</div>}
  {totalPages>1&&<nav aria-label="Blog pages" style={{display:'flex',gap:10,justifyContent:'center',marginTop:28,flexWrap:'wrap'}}>
   {page>1&&<Link className="btn secondary small" href={pageHref(page-1)}>← Newer</Link>}
   <span className="muted" style={{alignSelf:'center'}}>Page {page} of {totalPages}</span>
   {page<totalPages&&<Link className="btn secondary small" href={pageHref(page+1)}>Older →</Link>}
  </nav>}
 </div>;
}
