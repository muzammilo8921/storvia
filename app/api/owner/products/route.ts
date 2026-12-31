import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {csvCell} from '@/lib/sanitize';import {requireOwner,logActivity} from '@/lib/auth';
import {parseOwnerProductFilters,ownerProductWhere,ownerProductOrderBy,productSales,ownerProductStats} from '@/lib/owner-products';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // next143
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const sp=new URL(req.url).searchParams;
 const f=parseOwnerProductFilters(k=>sp.get(k));
 const [products,sales,stats]=await Promise.all([
  prisma.product.findMany({where:ownerProductWhere(f),orderBy:ownerProductOrderBy(f.sort),take:5000,
   include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}},
    collection:{select:{title:true}},variants:{select:{id:true}}}}),
  productSales(),ownerProductStats(),
 ]);
 const rows=products.map(p=>{const s=sales.get(p.id)||{units:0,revenue:0};return{
  id:p.id,title:p.title,slug:p.slug,sku:p.sku,status:p.status,featured:p.featured,
  price:p.price,compareAt:p.compareAt,stock:p.stock,variants:p.variants.length,
  collection:p.collection?.title||'',store:p.store.name,storeSlug:p.store.slug,
  storeOwner:p.store.owner.email,unitsSold:s.units,revenue:s.revenue,createdAt:p.createdAt};});
 if(sp.get('format')==='csv'){
  const head=['title','sku','status','featured','price','compare_at','stock','variants','collection','store','store_slug','store_owner','units_sold','revenue','created_at'];
  const lines=rows.map(r=>[r.title,r.sku,r.status,r.featured?'yes':'no',r.price,r.compareAt??'',r.stock,r.variants,
   r.collection,r.store,r.storeSlug,r.storeOwner,r.unitsSold,r.revenue,new Date(r.createdAt).toISOString()].map(csvCell).join(','));
  return csvDownloadResponse([head.join(','),...lines].join('\n'), `storvia-products-${new Date().toISOString().slice(0,10)}.csv`);
 }
 return NextResponse.json({count:rows.length,stats,products:rows});
}
const Patch=z.object({id:z.string().min(1).max(100),status:z.enum(['active','draft','archived'])});
async function PATCHHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=Patch.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid product or status.'},{status:400});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(owner);
 if(stale)return NextResponse.json({error:stale.error},{status:stale.status});
 const product=await prisma.product.findUnique({where:{id:p.data.id},
  select:{title:true,status:true,storeId:true,store:{select:{slug:true}}}});
 if(!product)return NextResponse.json({error:'Product not found.'},{status:404});
 const updated=await prisma.product.update({where:{id:p.data.id},data:{status:p.data.status}});
 // next143: owner status flip was silent to the seller's integrations
 // (next142 residual); emit to the owning store only on a real change.
 if(product.status!==p.data.status)emitWebhook(product.storeId,'product.updated',productWebhookData(updated)).catch(()=>{});
 await logActivity(owner.email,'owner.product.status',
  `${product.title} @${product.store.slug}: ${product.status} -> ${p.data.status}`);
 return NextResponse.json({ok:true,title:product.title,status:p.data.status});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const PATCH=jsonRoute(PATCHHandler);
