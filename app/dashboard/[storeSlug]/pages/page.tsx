import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {PagesEditor} from '@/components/pages-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const pages=await prisma.page.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'}});
 return <div><h1>Pages</h1>
 <p className="muted">About, contact and policy pages for your store. Published pages are linked in your store footer.</p>
 <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(pages))}/>
 </div>;
}
