import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {BlogEditor} from '@/components/blog-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const posts=await prisma.blogPost.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'desc'}});
 return <div><h1>Blog</h1>
 <p className="muted">Stories, guides and updates for your customers. Drafts and scheduled posts stay hidden until they go live.</p>
 <BlogEditor slug={storeSlug} posts={JSON.parse(JSON.stringify(posts))}/>
 </div>;
}
