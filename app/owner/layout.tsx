import {redirect} from 'next/navigation';
import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {OwnerSidebar} from '@/components/owner-sidebar';
import {OwnerTools} from '@/components/owner-tools';
import {privatePageMetadata} from '@/lib/seo';
import type {Metadata} from 'next';
import '../next129-adaa.css';
import '../next130-adaa.css';
import '../next131-adaa.css';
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
   prisma.user.count(),prisma.store.count(),prisma.subscriber.count({where:{storeId:null,status:'subscribed'}}),
   prisma.supportTicket.count({where:{status:'open'}}),
   (prisma as any).payment.count({where:{status:'pending'}}).catch(()=>0),
   prisma.order.count({where:{status:{in:['pending','confirmed','ready_for_pickup']}}}).catch(()=>0),
  ]);
  counts={users,stores,subscribers,openTickets,pendingPayments,pendingOrders};
 }catch{/* badges are decorative; never block the owner portal on them */}
 return <div className="dash">
  <style>{`.main .sv-filter-row{width:100%;box-sizing:border-box;flex-wrap:wrap}
   .main .sv-filter-row>*{min-width:0}
   @media(max-width:860px){.main .sv-filter-row{flex-wrap:wrap}}
   .owner-mobile-banner{display:none}
   @media(max-width:820px){.owner-mobile-banner{display:block;margin:0 0 14px;padding:12px 14px;border-radius:18px;background:linear-gradient(135deg,#ede9fe,#f5f3ff);border:1px solid #c4b5fd;box-shadow:inset 0 1px 0 #fff,0 8px 20px rgba(124,58,237,.14)}
   .owner-mobile-banner b{color:#5b21b6;font-size:11px;letter-spacing:.14em}
   .owner-mobile-banner span{display:block;color:#5b6b4a;font-size:12.5px;margin-top:3px;word-break:break-all}}`}</style>
  <OwnerSidebar email={owner.email} counts={counts}/>
  <main className="main"><div className="owner-mobile-banner" role="note"><b>OWNER PANEL · WHOLE PLATFORM</b><span>{owner.email}</span></div><OwnerTools/>{children}</main>
 </div>
}
