
import Link from 'next/link';
import './seller-overview.css';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {ensureDashboardSchemaSafe} from '@/lib/dashboard-schema';import {money,parseJSON,defaultSettings} from '@/lib/utils';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const sid=ctx.store.id;const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 // Aggregate in the DB instead of loading every order + item into memory:
 // revenue/count/recent-8/last-7-days/top-5 only, same values as before.
 await ensureDashboardSchemaSafe('dashboard-home');
 const days=[...Array(7)].map((_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-(6-i));return d});
 const [revenueAgg,orderCount,pendingCount,recentOrders,weekOrders,topItems,products,customers,subs]=await Promise.all([
  prisma.order.aggregate({where:{storeId:sid,status:{not:'cancelled'}},_sum:{total:true}}).catch(()=>({_sum:{total:null}})),
  prisma.order.count({where:{storeId:sid}}).catch(()=>0),
  prisma.order.count({where:{storeId:sid,status:'pending'}}).catch(()=>0),
  prisma.order.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:8,select:{id:true,number:true,name:true,status:true,total:true,createdAt:true}}).catch(()=>[]),
  prisma.order.findMany({where:{storeId:sid,status:{not:'cancelled'},createdAt:{gte:days[0]}},select:{total:true,createdAt:true}}).catch(()=>[]),
  prisma.orderItem.groupBy({by:['title'],where:{order:{storeId:sid,status:{not:'cancelled'}}},_sum:{quantity:true},orderBy:{_sum:{quantity:'desc'}},take:5}).catch(()=>[]),
  prisma.product.count({where:{storeId:sid}}).catch(()=>0),
  prisma.customer.count({where:{storeId:sid}}).catch(()=>0),
  prisma.subscriber.count({where:{storeId:sid}}).catch(()=>0),
 ]);
 const revenue=revenueAgg._sum.total??0;
 const dayTotals=days.map(d=>weekOrders.filter(o=>o.createdAt.toDateString()===d.toDateString()).reduce((a,o)=>a+o.total,0));
 const max=Math.max(...dayTotals,1);
 const topList=topItems.map(t=>[t.title,t._sum.quantity??0] as const);
 return <div className="seller-overview">
  <h1>Overview</h1><p className="muted">{ctx.store.name} · <Link href={`/s/${storeSlug}`} target="_blank" rel="noreferrer" className="so-link">/s/{storeSlug}</Link></p>
  {pendingCount>0&&<p className="so-pending" role="status">
   <span><b>{pendingCount} pending order{pendingCount===1?'':'s'}</b> waiting for confirmation.</span>
   <Link href={`/dashboard/${storeSlug}/orders?status=pending`} className="btn small">Review pending orders</Link>
  </p>}
  <div className="kpis">
   <div className="card kpi"><span className="muted">Revenue</span><b>{money(revenue,settings.currency)}</b></div>
   <div className="card kpi"><span className="muted">Orders</span><b>{orderCount}</b></div>
   <div className="card kpi"><span className="muted">Products</span><b>{products}</b></div>
   <div className="card kpi"><span className="muted">Customers</span><b>{customers}</b></div>
   <div className="card kpi"><span className="muted">Subscribers</span><b>{subs}</b></div>
  </div>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))'}}>
   <div className="card"><h3 style={{marginTop:0}}>Sales — last 7 days</h3>
    <div className="bars">{days.map((d,i)=><div className="bar-wrap" key={i}><div className="bar" style={{height:`${Math.max(4,dayTotals[i]/max*140)}px`}} title={money(dayTotals[i],settings.currency)}/>{d.toLocaleDateString(undefined,{weekday:'short'})}<br/>{money(dayTotals[i],settings.currency)}</div>)}</div>
   </div>
   <div className="card"><h3 style={{marginTop:0}}>Top products</h3>
    {topList.length===0?<p className="muted">No sales yet.</p>:<table><tbody>{topList.map(([t,q])=><tr key={t}><td>{t}</td><td><b>{q} sold</b></td></tr>)}</tbody></table>}
   </div>
  </div>
  <div className="card" style={{marginTop:20,overflowX:'visible'}}><h3 style={{marginTop:0}}>Recent orders</h3>
   {orderCount===0?<p className="muted">No orders yet. Share your store link!</p>:
   <table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{recentOrders.map(o=><tr key={o.id}><td><Link href={`/dashboard/${storeSlug}/orders/${o.id}`} className="so-link" style={{fontWeight:700}}>{o.number}</Link></td><td>{o.name}</td><td><span className="pill" data-status={o.status}>{o.status}</span></td><td>{money(o.total,settings.currency)}</td><td>{o.createdAt.toLocaleDateString()}</td></tr>)}</tbody></table>}
  </div>
 </div>
}
