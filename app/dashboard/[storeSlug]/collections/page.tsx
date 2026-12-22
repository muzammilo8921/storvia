import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {CollectionsCrud} from '@/components/collections-crud';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const [items,products]=await Promise.all([
  prisma.collection.findMany({where:{storeId:sid},include:{_count:{select:{products:true}}},orderBy:{createdAt:'desc'}}),
  prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true,status:true,collectionId:true,collection:{select:{id:true,title:true}}},orderBy:{title:'asc'}}),
 ]);
 return <div><h1>Collections</h1><p className="muted">Group products into collections shoppers can browse on your storefront. Create, edit, assign products, duplicate or delete — changes save to your store database immediately.</p>
 <CollectionsCrud slug={storeSlug} items={JSON.parse(JSON.stringify(items))} products={JSON.parse(JSON.stringify(products))}/>
 </div>
}
