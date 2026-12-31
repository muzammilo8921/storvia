
import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';import {SellerSidebar} from '@/components/seller-sidebar';
import {prisma} from '@/lib/prisma';import {inventoryRows,inventorySummary} from '@/lib/inventory';import {parseStoreSettings} from '@/lib/store-settings';
import {privatePageMetadata} from '@/lib/seo';
import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {LOCALE_COOKIE,localeDir,resolveLocale} from '@/lib/i18n';
import '../../next129-adaa.css';
import '../../next130-adaa.css';
import '../../next131-adaa.css';
export const dynamic='force-dynamic';
/* Seller dashboard is private: noindex/nofollow for the whole
   /dashboard/[storeSlug] tree (robots.txt already disallows it; this closes
   the r2-072 gap where pages inherited the indexable root metadata and the
   generic homepage title). Mirrors the /owner layout (r3-009). The title
   template lets any future dashboard subpage export just its own name
   (e.g. "Orders") without duplicating "· Storvia". */
export const metadata:Metadata={
 ...privatePageMetadata('Store dashboard'),
 title:{default:'Store dashboard',template:'%s · Dashboard · Storvia'},
};
export default async function Layout({children,params}:{children:React.ReactNode;params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 if(!ctx)redirect('/dashboard');
 let counts={pendingOrders:0,lowStock:0};
 try{
  const [pendingOrders,products]=await Promise.all([
   prisma.order.count({where:{storeId:ctx.store.id,status:{in:['pending','confirmed','ready_for_pickup']}}}),
   prisma.product.findMany({where:{storeId:ctx.store.id},
    select:{id:true,title:true,sku:true,price:true,stock:true,status:true,
     variants:{select:{id:true,title:true,sku:true,price:true,stock:true,lowStockThreshold:true}},lowStockThreshold:true}} as any),
  ]);
  const s=inventorySummary(inventoryRows(products as any,parseStoreSettings(ctx.store.settings).lowStockThreshold));
  counts={pendingOrders,lowStock:s.out+s.low};
 }catch{/* badges are decorative; never block the dashboard on them */}
 const locale=resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value);
 return <div className="dash" lang={locale} dir={localeDir(locale)}>
  {locale==='ur'&&<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap"/>}
  <script dangerouslySetInnerHTML={{__html:`document.documentElement.lang='${locale}';document.documentElement.dir='${localeDir(locale)}'`}}/>
  <SellerSidebar locale={locale} storeSlug={storeSlug} storeName={ctx.store.name} role={ctx.role} plan={(ctx.store as any).plan} status={(ctx.store as any).status} counts={counts}/>
  <main className="main">{children}</main>
 </div>
}
