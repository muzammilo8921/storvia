import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {CollectionsCrud} from '@/components/collections-crud';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'Collections'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const [items,products]=await Promise.all([
  prisma.collection.findMany({where:{storeId:sid},include:{_count:{select:{products:true}}},orderBy:{createdAt:'desc'}}),
  prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true,status:true,collectionId:true,collection:{select:{id:true,title:true}}},orderBy:{title:'asc'}}),
 ]);
 return <div><h1>Collections</h1>
 <CollectionsCrud slug={storeSlug} items={JSON.parse(JSON.stringify(items))} products={JSON.parse(JSON.stringify(products))} canManage={isOwnerAdmin(ctx.role)}/>
 </div>
}
