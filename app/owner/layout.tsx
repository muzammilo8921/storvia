import {redirect} from 'next/navigation';
import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {OwnerSidebar} from '@/components/owner-sidebar';
import {OwnerTools} from '@/components/owner-tools';
import {privatePageMetadata} from '@/lib/seo';
import type {Metadata} from 'next';
export const dynamic='force-dynamic';
/* Owner portal is private: noindex/nofollow for the whole /owner tree
   (robots.txt already disallows it; this closes the r2-072 gap where pages
   inherited the indexable root metadata). Title template lets any future
   owner subpage export just its own name without duplicating "· Storvia". */
export const metadata:Metadata={
 ...privatePageMetadata('Owner overview'),
 title:{default:'Owner overview',template:'%s · Owner · Storvia'},
};
export default async function Layout({children}:{children:React.ReactNode}){
 const owner=await requireOwner();if(!owner)redirect('/owner-login');
 let counts={users:0,stores:0,subscribers:0,openTickets:0,pendingPayments:0,pendingOrders:0};
 try{
  const [users,stores,subscribers,openTickets,pendingPayments,pendingOrders]=await Promise.all([
   prisma.user.count(),prisma.store.count(),prisma.subscriber.count({where:{storeId:null}}),
   prisma.supportTicket.count({where:{status:'open'}}),
   (prisma as any).payment.count({where:{status:'pending'}}).catch(()=>0),
   prisma.order.count({where:{status:{in:['pending','confirmed','ready_for_pickup']}}}).catch(()=>0),
  ]);
  counts={users,stores,subscribers,openTickets,pendingPayments,pendingOrders};
 }catch{/* badges are decorative; never block the owner portal on them */}
 return <div className="dash">
  <style>{`.main .sv-filter-row{width:100%;box-sizing:border-box;flex-wrap:wrap}
   .main .sv-filter-row>*{min-width:0}
   @media(max-width:860px){.main .sv-filter-row{flex-wrap:wrap}}`}</style>
  <OwnerSidebar email={owner.email} counts={counts}/>
  <main className="main"><OwnerTools/>{children}</main>
 </div>
}
