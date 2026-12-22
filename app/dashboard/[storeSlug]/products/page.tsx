import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {ProductsCrud} from '@/components/products-crud';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const [items,collections]=await Promise.all([
  prisma.product.findMany({where:{storeId:sid},include:{variants:true,collection:{select:{id:true,title:true}}},orderBy:{createdAt:'desc'}}),
  prisma.collection.findMany({where:{storeId:sid},select:{id:true,title:true},orderBy:{title:'asc'}}),
 ]);
 const plain=JSON.parse(JSON.stringify(items)).map((p:any)=>({...p,
  variantCount:p.variants.length>1?p.variants.length:0,
  variantStock:p.variants.reduce((a:number,v:any)=>a+Math.max(0,v.stock||0),0)}));
 return <div><h1>Products</h1><p className="muted">Add, edit, duplicate, draft/activate and delete products for this store. <a href={`/api/dashboard/${storeSlug}/export-products`} style={{color:'#6d28d9',fontWeight:700}}>Export CSV</a></p>
 <ProductsCrud slug={storeSlug} items={plain} collections={collections}/>
 </div>
}
