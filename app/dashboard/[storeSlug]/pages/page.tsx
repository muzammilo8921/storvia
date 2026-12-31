import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {PagesEditor} from '@/components/pages-editor';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'Pages'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const pages=await prisma.page.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'}});
 return <div><h1>Pages</h1>
 <p className="muted">About, contact and other pages.</p>
 <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(pages))} canManage={isOwnerAdmin(ctx.role)}/>
 </div>;
}
