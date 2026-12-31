import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {ProductsCrud} from '@/components/products-crud';import {ProductImport} from '@/components/product-import';import {isOwnerAdmin} from '@/lib/tenant';import {parseJSON,defaultSettings} from '@/lib/utils';
export const dynamic='force-dynamic';
export const metadata={title:'Products'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 // Variant.barcode is the one schema column the self-heal map lacks, so a
 // lagging live DB 500s on variants:true — retry without it (barcode:'').
 const loadItems=(variants:any)=>(prisma as any).product.findMany({where:{storeId:sid},include:{variants,collection:{select:{id:true,title:true}},digitalFile:{select:{name:true,url:true,downloadLimit:true,expiryDays:true}}},orderBy:{createdAt:'desc'}});
 const [items,collections]=await Promise.all([
  loadItems(true).catch(async()=>(await loadItems({select:{id:true,productId:true,title:true,price:true,stock:true,sku:true,weightKg:true,optionValues:true,compareAt:true,image:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true,lowStockThreshold:true}})).map((p:any)=>({...p,variants:p.variants.map((v:any)=>({...v,barcode:''}))}))),
  prisma.collection.findMany({where:{storeId:sid},select:{id:true,title:true},orderBy:{title:'asc'}}),
 ]);
 const plain=JSON.parse(JSON.stringify(items)).map((p:any)=>({...p,
  variantCount:p.variants.length>1?p.variants.length:0,
  variantStock:p.variants.reduce((a:number,v:any)=>a+Math.max(0,v.stock||0),0)}));
 return <div><h1>Products</h1>
 {isOwnerAdmin(ctx.role)&&<div className="row" style={{gap:10,alignItems:'flex-start',marginBottom:14}}><a className="btn small secondary" style={{minHeight:44}} href={`/api/dashboard/${storeSlug}/export-products`}>Export CSV</a><ProductImport slug={storeSlug}/></div>}
 <ProductsCrud slug={storeSlug} items={plain} collections={collections} canManage={isOwnerAdmin(ctx.role)} currency={parseJSON((ctx.store as any).settings,defaultSettings).currency||'Rs'}/>
 </div>
}
