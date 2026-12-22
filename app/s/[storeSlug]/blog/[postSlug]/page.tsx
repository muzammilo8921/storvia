import Link from 'next/link';import {notFound} from 'next/navigation';import {headers} from 'next/headers';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt,extractHeadings,postDate,readingMinutes,relatedPosts,renderBlogBody} from '@/lib/blog';
import {JsonLd} from '@/components/json-ld';import {buildMetadata,blogPostingJsonLd,breadcrumbJsonLd} from '@/lib/seo';
export const dynamic='force-dynamic';
async function load(storeSlug:string,postSlug:string){
 const store=await getStore(storeSlug);if(!store)return null;
 const post=await prisma.blogPost.findFirst({where:{storeId:store.id,slug:postSlug,published:true}});
 return post?{store,post}:null;
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;postSlug:string}>}){
 const {storeSlug,postSlug}=await params;const ctx=await load(storeSlug,postSlug);
 if(!ctx)return {title:'Post not found'};
 const {store,post}=ctx;const description=autoExcerpt(post,155);
 return buildMetadata({title:`${post.title} — ${store.name}`,description,
  path:`/s/${storeSlug}/blog/${post.slug}`,image:post.image||undefined,imageAlt:post.title,
  siteName:store.name,type:'article',publishedTime:post.createdAt.toISOString(),
  modifiedTime:post.createdAt.toISOString(),authors:[store.name]});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;postSlug:string}>}){
 const {storeSlug,postSlug}=await params;const ctx=await load(storeSlug,postSlug);if(!ctx)notFound();
 const {store,post}=ctx;
 const others=await prisma.blogPost.findMany({where:{storeId:store.id,published:true,NOT:{id:post.id}},orderBy:{createdAt:'desc'}});
 const related=relatedPosts([post,...others],post,3);
 const newer=[...others].filter(p=>p.createdAt>post.createdAt).sort((a,b)=>+a.createdAt-+b.createdAt)[0];
 const older=[...others].filter(p=>p.createdAt<post.createdAt).sort((a,b)=>+b.createdAt-+a.createdAt)[0];
 const h=await headers();const host=h.get('x-forwarded-host')||h.get('host')||'';
 const proto=h.get('x-forwarded-proto')||'https';
 const url=host?`${proto}://${host}/s/${storeSlug}/blog/${post.slug}`:`/s/${storeSlug}/blog/${post.slug}`;
 const share=[['WhatsApp',`https://wa.me/?text=${encodeURIComponent(post.title+' '+url)}`],
  ['Facebook',`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
  ['X',`https://twitter.com/intent/tweet?text=${encodeURIComponent(post.title)}&url=${encodeURIComponent(url)}`]];
 return <div>
  <JsonLd data={[blogPostingJsonLd({store:store as any,post,description:autoExcerpt(post,155)}),breadcrumbJsonLd([{name:store.name,path:`/s/${storeSlug}`},{name:'Blog',path:`/s/${storeSlug}/blog`},{name:post.title,path:`/s/${storeSlug}/blog/${post.slug}`}])]}/>
  <article style={{maxWidth:760,margin:'0 auto'}}>
   <Link href={`/s/${storeSlug}/blog`} className="muted">← Blog</Link>
   <h1 style={{marginBottom:6}}>{post.title}</h1>
   <p className="muted"><time dateTime={post.createdAt.toISOString()}>{postDate(post.createdAt)}</time> · {readingMinutes(post.body)} min read · {store.name}</p>
   {post.image&&<img src={post.image} alt="" loading="eager" decoding="async" style={{width:'100%',borderRadius:20,margin:'16px 0'}}/>}
   {(()=>{const toc=extractHeadings(post.body);return toc.length>=2&&<>
    <style>{`.sv-blog-toc a{color:inherit;text-decoration:none;border-radius:8px;padding:3px 8px;margin-left:-8px;display:inline-block;transition:background .18s,color .18s}
.sv-blog-toc a:hover{background:rgba(132,204,22,.16)}
.sv-blog-toc a:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sv-blog-toc a{transition:none}}`}</style>
    <nav className="sv-blog-toc" aria-label="Table of contents" style={{background:'rgba(255,255,255,.62)',backdropFilter:'blur(14px) saturate(1.4)',WebkitBackdropFilter:'blur(14px) saturate(1.4)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 10px 30px rgba(15,23,42,.08)',borderRadius:18,padding:'16px 20px',margin:'20px 0'}}>
     <b style={{fontSize:14,letterSpacing:.4,textTransform:'uppercase'}}>In this post</b>
     <ol style={{margin:'10px 0 0',paddingLeft:20,lineHeight:1.9}}>
      {toc.map(h=><li key={h.id} style={h.level===3?{marginLeft:18,fontSize:14}:undefined}><a href={'#'+h.id}>{h.text}</a></li>)}
     </ol>
    </nav></>;})()}
   {renderBlogBody(post.body)}
   <div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'30px 0 8px',alignItems:'center'}}>
    <span className="muted" style={{fontSize:14}}>Share:</span>
    {share.map(([label,href])=><a key={label} className="btn secondary small" href={href} target="_blank" rel="noopener noreferrer">{label}</a>)}
   </div>
   {(newer||older)&&<nav aria-label="More posts" style={{display:'flex',justifyContent:'space-between',gap:16,marginTop:24,flexWrap:'wrap'}}>
    {older?<Link href={`/s/${storeSlug}/blog/${older.slug}`} className="muted">← {older.title}</Link>:<span/>}
    {newer&&<Link href={`/s/${storeSlug}/blog/${newer.slug}`} className="muted">{newer.title} →</Link>}
   </nav>}
  </article>
  {related.length>0&&<section style={{marginTop:44}}><h2>Related posts</h2>
   <div className="grid grid3">{related.map(p=><Link key={p.id} href={`/s/${storeSlug}/blog/${p.slug}`} className="product-card">
    {p.image&&<img src={p.image} alt="" loading="lazy" decoding="async"/>}<div className="product-body"><b>{p.title}</b>
    <p className="muted">{autoExcerpt(p)}</p>
    <span className="muted" style={{fontSize:13}}><time dateTime={p.createdAt.toISOString()}>{postDate(p.createdAt)}</time> · {readingMinutes(p.body)} min read</span></div></Link>)}</div>
  </section>}
 </div>;
}
