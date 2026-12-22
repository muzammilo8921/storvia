import Link from 'next/link';import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt,filterPosts,paginate,postDate,readingMinutes} from '@/lib/blog';
import {EmptyState} from '@/components/empty-state';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 return {title:store?`Blog — ${store.name}`:'Blog',description:store?.description||'Stories, guides and updates from our store.',
  alternates:{types:{'application/rss+xml':`/s/${storeSlug}/blog/rss.xml`}}};
}
export default async function Page({params,searchParams}:{params:Promise<{storeSlug:string}>;searchParams:Promise<{q?:string;page?:string}>}){
 const {storeSlug}=await params;const sp=await searchParams;const q=(sp.q||'').slice(0,100);
 const store=await getStore(storeSlug);if(!store)notFound();
 const all=await prisma.blogPost.findMany({where:{storeId:store.id,published:true},orderBy:{createdAt:'desc'}});
 const {items:posts,page,totalPages,total}=paginate(filterPosts(all,q),Number(sp.page)||1,9);
 const pageHref=(p:number)=>`/s/${storeSlug}/blog?${new URLSearchParams({...(q?{q}:{}),page:String(p)})}`;
 return <div>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap'}}>
   <h1 style={{margin:0}}>Blog</h1>
   <a className="muted" href={`/s/${storeSlug}/blog/rss.xml`} style={{fontSize:14}}>RSS feed</a>
  </div>
  <form method="get" action={`/s/${storeSlug}/blog`} style={{display:'flex',gap:10,margin:'18px 0',maxWidth:520}}>
   <input className="input" type="search" name="q" defaultValue={q} placeholder="Search posts…" aria-label="Search blog posts"/>
   <button className="btn" type="submit">Search</button>
   {q&&<Link className="btn secondary" href={`/s/${storeSlug}/blog`}>Clear</Link>}
  </form>
  {q&&<p className="muted">{total} result{total===1?'':'s'} for “{q}”</p>}
  {posts.length===0?<EmptyState kind="blog" filtered={!!q} headingLevel={2}
   title={q?'No posts match your search':'No posts yet'}
   description={q?`Nothing here matches “${q}”. Try fewer or different words, or clear the search to see every post.`:'New stories from this store will be published here. In the meantime, browse the shop.'}
   action={q?{label:'Clear search',href:`/s/${storeSlug}/blog`}:{label:'Browse the shop',href:`/s/${storeSlug}/shop`}}
   secondaryAction={q?{label:'Browse the shop',href:`/s/${storeSlug}/shop`}:undefined}/>:
  <div className="grid grid3">{posts.map(p=><Link key={p.id} href={`/s/${storeSlug}/blog/${p.slug}`} className="product-card">
   {p.image&&<img src={p.image} alt="" loading="lazy" decoding="async"/>}<div className="product-body"><b>{p.title}</b>
   <p className="muted">{autoExcerpt(p)}</p>
   <span className="muted" style={{fontSize:13}}><time dateTime={p.createdAt.toISOString()}>{postDate(p.createdAt)}</time> · {readingMinutes(p.body)} min read</span></div></Link>)}</div>}
  {totalPages>1&&<nav aria-label="Blog pages" style={{display:'flex',gap:10,justifyContent:'center',marginTop:28,flexWrap:'wrap'}}>
   {page>1&&<Link className="btn secondary small" href={pageHref(page-1)}>← Newer</Link>}
   <span className="muted" style={{alignSelf:'center'}}>Page {page} of {totalPages}</span>
   {page<totalPages&&<Link className="btn secondary small" href={pageHref(page+1)}>Older →</Link>}
  </nav>}
 </div>;
}
