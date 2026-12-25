import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireOwner} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// Owner notifications: things needing platform-owner attention.
async function GETHandler(){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const dayAgo=new Date(Date.now()-86400_000);
 const [pendingOrders,openTickets,newUsers,newStores,lowStock,suspended,pendingPayments]=await Promise.all([
  prisma.order.count({where:{status:'pending'}}),
  prisma.supportTicket.count({where:{status:'open'}}),
  prisma.user.count({where:{createdAt:{gte:dayAgo}}}),
  prisma.store.count({where:{createdAt:{gte:dayAgo}}}),
  prisma.product.count({where:{status:'active',stock:{lte:5,gt:0}}}),
  prisma.store.count({where:{status:'suspended'}}),
  (prisma as any).payment.count({where:{status:'pending'}}).catch(()=>0),
 ]);
 const items=[
  pendingPayments&&{label:`${pendingPayments} pending plan payment${pendingPayments===1?'':'s'}`,href:'/owner/billing',tone:'alert'},
  pendingOrders&&{label:`${pendingOrders} pending order${pendingOrders===1?'':'s'}`,href:'/owner/orders?status=pending',tone:'alert'},
  openTickets&&{label:`${openTickets} open support ticket${openTickets===1?'':'s'}`,href:'/owner/support',tone:'alert'},
  newStores&&{label:`${newStores} new store${newStores===1?'':'s'} today`,href:'/owner/stores',tone:'good'},
  newUsers&&{label:`${newUsers} new user${newUsers===1?'':'s'} today`,href:'/owner/users',tone:'good'},
  lowStock&&{label:`${lowStock} product${lowStock===1?'':'s'} low on stock`,href:'/owner/products?stock=low',tone:'warn'},
  suspended&&{label:`${suspended} suspended store${suspended===1?'':'s'}`,href:'/owner/stores?status=suspended',tone:'warn'},
 ].filter(Boolean);
 return NextResponse.json({items,total:items.length});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
