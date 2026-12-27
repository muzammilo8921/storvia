import Link from 'next/link';
import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {BlogBody} from '@/lib/blog-render';
import {DocsShell} from '@/components/docs';
import {buildMetadata,absUrl,metaDescription} from '@/lib/seo';
import {JsonLd} from '@/components/json-ld';
export const revalidate=3600;
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const post=await (prisma as any).platformPost.findFirst({where:{slug,published:true}}).catch(()=>null);
 if(!post)return buildMetadata({title:'Blog',description:'Storvia blog',path:`/blog/${slug}`,noindex:true});
 return buildMetadata({title:post.title,description:post.excerpt||'Storvia blog',path:`/blog/${slug}`,
  type:'article',image:post.image||undefined,publishedTime:post.createdAt?.toISOString?.(),
  modifiedTime:post.updatedAt?.toISOString?.()});
}
export default async function Page({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const post=await (prisma as any).platformPost.findFirst({where:{slug,published:true}}).catch(()=>null);
 if(!post)notFound();
 // dec27-silent7: article was a bare page — no logo, nav, Login/Start
 // or footer, and a 22px back link; a reader landing from search was
 // stranded. Same DocsShell as /blog (its header carries the one
 // Start CTA, so no extra CTA card at the end of the article).
 return <DocsShell>
  <article style={{maxWidth:760,margin:'0 auto'}}>
  <Link href="/blog" className="muted" style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:44,padding:'10px 4px',margin:'-10px -4px'}}>← Blog</Link>
  <h1 style={{fontSize:'clamp(30px,6vw,46px)',lineHeight:1.12,letterSpacing:-1.2,margin:'18px 0 10px'}}>{post.title}</h1>
  <JsonLd data={{'@context':'https://schema.org','@type':'Article',headline:post.title,
   description:metaDescription(post.excerpt)||undefined,image:absUrl(post.image),
   datePublished:post.createdAt?.toISOString?.(),dateModified:post.updatedAt?.toISOString?.(),
   mainEntityOfPage:absUrl(`/blog/${slug}`),
   author:{'@type':'Organization',name:'Storvia'},publisher:{'@type':'Organization',name:'Storvia'}}}/>
  <p className="muted"><time dateTime={post.createdAt?.toISOString?.()}>{post.createdAt.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}</time>
   {post.tags?` · ${post.tags}`:''}</p>
  {post.image&&<img src={post.image} alt={post.title} style={{width:'100%',maxHeight:420,objectFit:'cover',borderRadius:24,margin:'20px 0'}}/>}
  {post.excerpt&&<p style={{fontSize:19,lineHeight:1.7,color:'#374151'}}>{post.excerpt}</p>}
  <BlogBody body={post.body}/>
  </article>
 </DocsShell>;
}
