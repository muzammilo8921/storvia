import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {BlogEditor} from '@/components/blog-editor';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'Blog'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const posts=await prisma.blogPost.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'desc'}});
 return <div><h1>Blog</h1>
 <p className="muted">Posts for your customers.</p>
 <BlogEditor slug={storeSlug} posts={JSON.parse(JSON.stringify(posts))} canManage={isOwnerAdmin(ctx.role)}/>
 </div>;
}
