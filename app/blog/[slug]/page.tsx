import Link from 'next/link';
import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {BlogBody} from '@/lib/blog-render';
import {buildMetadata} from '@/lib/seo';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const post=await (prisma as any).platformPost.findFirst({where:{slug,published:true}}).catch(()=>null);
 return buildMetadata({title:post?post.title:'Blog',description:post?.excerpt||'Storvia blog',path:`/blog/${slug}`});
}
export default async function Page({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const post=await (prisma as any).platformPost.findFirst({where:{slug,published:true}}).catch(()=>null);
 if(!post)notFound();
 return <main className="container" style={{maxWidth:760,padding:'48px 20px 80px'}}>
  <Link href="/blog" className="muted" style={{fontWeight:700}}>← Blog</Link>
  <h1 style={{fontSize:'clamp(30px,6vw,46px)',lineHeight:1.12,letterSpacing:-1.2,margin:'18px 0 10px'}}>{post.title}</h1>
  <p className="muted">{post.createdAt.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}
   {post.tags?` · ${post.tags}`:''}</p>
  {post.image&&<img src={post.image} alt="" style={{width:'100%',maxHeight:420,objectFit:'cover',borderRadius:24,margin:'20px 0'}}/>}
  {post.excerpt&&<p style={{fontSize:19,lineHeight:1.7,color:'#374151'}}>{post.excerpt}</p>}
  <BlogBody body={post.body}/>
 </main>;
}
