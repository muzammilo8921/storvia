import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON,defaultSettings} from '@/lib/utils';import {PosScreen} from '@/components/pos-screen';
import {POS_STAFF_DISCOUNT_CAP_PERCENT} from '@/lib/pos-b2b';import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'POS'};
// In-person till: owner/admin/staff can all sell (requireStore member check).
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx)redirect('/dashboard');
 const sid=ctx.store.id;
 const [products,companies,priceLists]=await Promise.all([
  // See products page: Variant.barcode drift fallback, never 500 the till.
  prisma.product.findMany({where:{storeId:sid,status:'active'},include:{variants:true},orderBy:{title:'asc'},take:500})
   .catch(async()=>(await (prisma as any).product.findMany({where:{storeId:sid,status:'active'},include:{variants:{select:{id:true,productId:true,title:true,price:true,stock:true,sku:true,weightKg:true,optionValues:true,compareAt:true,image:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true,lowStockThreshold:true}}},orderBy:{title:'asc'},take:500}))
    .map((p:any)=>({...p,variants:p.variants.map((v:any)=>({...v,barcode:''}))}))),
  (prisma as any).company.findMany({where:{storeId:sid},orderBy:{name:'asc'}}),
  (prisma as any).priceList.findMany({where:{storeId:sid},include:{items:true},orderBy:{name:'asc'}}),
 ]);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const plain=(v:any)=>JSON.parse(JSON.stringify(v));
 // DTO trim: full rows shipped company taxId/email/phone and every product
 // field into a plain-staff browser (RSC payload). Till needs only these.
 const posProducts=(products as any[]).map((p:any)=>({id:p.id,title:p.title,price:p.price,stock:p.stock,sku:p.sku||'',image:p.image||'',
  variants:(p.variants||[]).map((v:any)=>({id:v.id,title:v.title,price:v.price,stock:v.stock,sku:v.sku||''}))}));
 const posCompanies=(companies as any[]).map((c:any)=>({id:c.id,name:c.name,paymentTermsDays:c.paymentTermsDays,priceListId:c.priceListId||null}));
 const posLists=(priceLists as any[]).map((l:any)=>({id:l.id,name:l.name,percentOff:l.percentOff,
  items:(l.items||[]).map((i:any)=>({productId:i.productId,price:i.price}))}));
 return <div><h1>POS</h1>
  <p className="muted">Sell in person. Pick a company for B2B prices and net terms.</p>
  <PosScreen slug={storeSlug} currency={settings.currency||'Rs'}
   discountCapPercent={isOwnerAdmin(ctx.role)?100:POS_STAFF_DISCOUNT_CAP_PERCENT}
   canNetTerms={isOwnerAdmin(ctx.role)}
   products={plain(posProducts)} companies={plain(posCompanies)} priceLists={plain(posLists)}/>
 </div>;
}
