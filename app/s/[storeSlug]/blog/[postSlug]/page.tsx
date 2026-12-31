import Link from 'next/link';import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt,extractHeadings,postDate,readingMinutes,relatedPosts,renderBlogBody} from '@/lib/blog';
import {JsonLd} from '@/components/json-ld';import {buildMetadata,blogPostingJsonLd,breadcrumbJsonLd,storeCanonicalUrl} from '@/lib/seo';
import {liveWhere,displayDate,tagList} from '@/lib/content';import {SafeImage} from '@/components/safe-image';import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard';
const safeImg=(v:any)=>typeof v==='string'&&(isPublicHttpUrl(v)||isSafeInternalPath(v))?v:''; // dec29-next77: javascript:/loopback image har shopper par load hoti thi
export const dynamic='force-dynamic';
async function load(storeSlug:string,postSlug:string){
 const store=await getStore(storeSlug);if(!store)return null;
 const post=await prisma.blogPost.findFirst({where:{storeId:store.id,slug:postSlug,...liveWhere()}});
 return post?{store,post}:null;
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;postSlug:string}>}){
 const {storeSlug,postSlug}=await params;const ctx=await load(storeSlug,postSlug);
 if(!ctx)return {title:'Post not found'};
 const {store,post}=ctx;
 return buildMetadata({title:post.seoTitle.trim()||`${post.title} — ${store.name}`,
  description:post.seoDescription.trim()||autoExcerpt(post,155),
  path:storeCanonicalUrl(store as any,`/blog/${post.slug}`),
  image:post.ogImage||post.image||undefined,imageAlt:post.imageAlt||post.title,
  siteName:store.name,type:'article',noindex:post.noindex,
  keywords:tagList(post.tags),
  publishedTime:displayDate(post).toISOString(),
  modifiedTime:(post.updatedAt||displayDate(post)).toISOString(),
  authors:[post.authorName||store.name]});
}
export default async function Page({params}:{params:Promise<{storeSlug:string;postSlug:string}>}){
 const {storeSlug,postSlug}=await params;const ctx=await load(storeSlug,postSlug);if(!ctx)notFound();
 const {store,post}=ctx;
 const others=await prisma.blogPost.findMany({where:{storeId:store.id,...liveWhere(),NOT:{id:post.id}},orderBy:[{publishAt:'desc'},{createdAt:'desc'}]});
 const related=relatedPosts([post,...others],post,3);
 const newer=[...others].filter(p=>displayDate(p)>displayDate(post)).sort((a,b)=>+displayDate(a)-+displayDate(b))[0];
 const older=[...others].filter(p=>displayDate(p)<displayDate(post)).sort((a,b)=>+displayDate(b)-+displayDate(a))[0];
 const url=storeCanonicalUrl(store as any,`/blog/${post.slug}`);
 const enc=encodeURIComponent(storeSlug);const cap=(v:any,n:number)=>typeof v==='string'?v.slice(0,n):''; // dec30-next86 slug raw, be-had title/author/alt/tag (list next85, post reh gaya tha)
 const postTitle=cap(post.title,200)||'Post';const author=cap(post.authorName,80)||cap(store.name,80);
 const share=[['WhatsApp',`https://wa.me/?text=${encodeURIComponent(postTitle+' '+url)}`],
  ['Facebook',`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
  ['X',`https://twitter.com/intent/tweet?text=${encodeURIComponent(postTitle)}&url=${encodeURIComponent(url)}`]];
 return <div>
  <JsonLd data={[blogPostingJsonLd({store:store as any,post,description:autoExcerpt(post,155)}),breadcrumbJsonLd([{name:store.name,path:storeCanonicalUrl(store as any,'/')},{name:'Blog',path:storeCanonicalUrl(store as any,'/blog')},{name:post.title,path:storeCanonicalUrl(store as any,`/blog/${post.slug}`)}])]}/>
  <article style={{maxWidth:760,margin:'0 auto'}}>
   <Link href={`/s/${enc}/blog`} className="muted" style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 6px',fontWeight:650}}>← Blog par wapas</Link>
   <h1 style={{marginBottom:6,overflowWrap:'anywhere'}}>{postTitle}</h1>
   <p className="muted"><time dateTime={displayDate(post).toISOString()}>{postDate(displayDate(post))}</time> · {readingMinutes(post.body)} minute parhna · {author}</p>
   {tagList(post.tags).length>0&&<p style={{display:'flex',gap:6,flexWrap:'wrap'}}>
    {[...new Set(tagList(post.tags).map(t=>t.slice(0,60)))].slice(0,12).map(t=><Link key={t} className="pill" href={`/s/${enc}/blog?tag=${encodeURIComponent(t)}`} style={{display:'inline-flex',alignItems:'center',minHeight:52,padding:'0 16px',fontSize:13.5}}>{t}</Link>)}</p>}
   {safeImg(post.image)&&<SafeImage src={safeImg(post.image)} alt={cap(post.imageAlt,200)||postTitle} loading="eager" decoding="async" style={{width:'100%',borderRadius:20,margin:'16px 0'}}/>}
   {(()=>{const toc=extractHeadings(post.body);return toc.length>=2&&<>
    <style>{`.sv-blog-toc a{color:inherit;text-decoration:none;border-radius:8px;padding:8px;margin-left:-8px;display:flex;align-items:center;min-height:52px;transition:background .18s,color .18s}
.sv-blog-toc a:hover{background:rgba(132,204,22,.16)}
.sv-blog-toc a:focus-visible{outline:2px solid #65a30d;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.sv-blog-toc a{transition:none}}`}</style>
    <nav className="sv-blog-toc" aria-label="Is post ke hisay" style={{background:'rgba(255,255,255,.62)',backdropFilter:'blur(14px) saturate(1.4)',WebkitBackdropFilter:'blur(14px) saturate(1.4)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 10px 30px rgba(15,23,42,.08)',borderRadius:18,padding:'16px 20px',margin:'20px 0'}}>
     <b style={{fontSize:14,letterSpacing:.4,textTransform:'uppercase'}}>Is post mein</b>
     <ol style={{margin:'10px 0 0',paddingLeft:20,lineHeight:1.9}}>
      {toc.map(h=><li key={h.id} style={h.level===3?{marginLeft:18,fontSize:14}:undefined}><a href={'#'+h.id}>{h.text}</a></li>)}
     </ol>
    </nav></>;})()}
   {renderBlogBody(post.body)}
   <div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'30px 0 8px',alignItems:'center'}}>
    <span className="muted" style={{fontSize:14}}>Share karein:</span>
    {share.map(([label,href])=><a key={label} className="btn secondary" href={href} target="_blank" rel="noopener noreferrer" style={{minHeight:52,alignItems:'center'}}>{label}</a>)}
   </div>
   {(newer||older)&&<nav aria-label="Mazeed posts" style={{display:'flex',justifyContent:'space-between',gap:16,marginTop:24,flexWrap:'wrap'}}>
    {older?<Link href={`/s/${enc}/blog/${encodeURIComponent(older.slug)}`} className="muted" style={{display:'inline-flex',alignItems:'center',minHeight:52,flex:'1 1 240px',minWidth:0,overflowWrap:'anywhere'}}>← Purani post: {cap(older.title,160)}</Link>:<span/>}
    {newer&&<Link href={`/s/${enc}/blog/${encodeURIComponent(newer.slug)}`} className="muted" style={{display:'inline-flex',alignItems:'center',justifyContent:'flex-end',minHeight:52,flex:'1 1 240px',minWidth:0,overflowWrap:'anywhere',textAlign:'end'}}>Nayi post: {cap(newer.title,160)} →</Link>}
   </nav>}
  </article>
  {related.length>0&&<section style={{marginTop:44}}><h2>Mazeed posts</h2>
   <div className="grid grid3">{related.map(p=><Link key={p.id} href={`/s/${enc}/blog/${encodeURIComponent(p.slug)}`} className="product-card">
    {safeImg(p.image)&&<SafeImage src={safeImg(p.image)} alt={cap(p.imageAlt,200)||cap(p.title,160)} loading="lazy" decoding="async"/>}<div className="product-body"><b style={{overflowWrap:'anywhere'}}>{cap(p.title,160)}</b>
    <p className="muted">{autoExcerpt(p)}</p>
    <span className="muted" style={{fontSize:13}}><time dateTime={displayDate(p).toISOString()}>{postDate(displayDate(p))}</time> · {readingMinutes(p.body)} minute parhna</span></div></Link>)}</div>
  </section>}
 </div>;
}
