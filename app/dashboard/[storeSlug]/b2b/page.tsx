import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultSettings} from '@/lib/utils';import {B2bManager} from '@/components/b2b-manager';
export const dynamic='force-dynamic';
export const metadata={title:'B2B'};
// Wholesale company accounts + price lists (owner/admin only).
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const sid=ctx.store.id;
 const [companies,priceLists,products,openNetOrders]=await Promise.all([
  (prisma as any).company.findMany({where:{storeId:sid},
   include:{priceList:{select:{id:true,name:true}},_count:{select:{orders:true,customers:true}}},orderBy:{name:'asc'}}),
  (prisma as any).priceList.findMany({where:{storeId:sid},
   include:{items:{include:{product:{select:{id:true,title:true,price:true}}}}},orderBy:{name:'asc'}}),
  prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true,price:true,status:true},orderBy:{title:'asc'},take:500}),
  prisma.order.findMany({where:{storeId:sid,paymentMethod:'b2b_net',paymentStatus:'pending'} as any,
   select:{id:true,number:true,total:true,createdAt:true,companyId:true} as any,orderBy:{createdAt:'asc'}}),
 ]);
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const plain=(v:any)=>JSON.parse(JSON.stringify(v));
 return <div><h1>B2B</h1>
  <p className="muted">Company accounts, wholesale price lists and payment terms. Sell to them from POS.</p>
  <B2bManager slug={storeSlug} currency={settings.currency||'Rs'} companies={plain(companies)}
   priceLists={plain(priceLists)} products={plain(products)} openNetOrders={plain(openNetOrders)}/>
 </div>;
}
