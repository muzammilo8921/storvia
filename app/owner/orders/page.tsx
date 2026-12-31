import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {money} from '@/lib/utils';
import {OwnerOrderStatus,ORDER_STATUSES,ownerStatusLabel} from '@/components/owner-orders'; // dec31-next125 adaa human labels
import {zonedDayKey,zonedDayStart,shiftDayKey,DEFAULT_TIMEZONE} from '@/lib/analytics-insights';
export const dynamic='force-dynamic';
export const metadata={title:'All orders'}; // dec30-next99 own tab title (was layout default)
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
import {panelDateTime} from '@/components/panel-date';
import {panelSearchWordVariants} from '@/lib/text-fold'; // dec31-next119
import {orderReactivationBlocked} from '@/lib/order-detail'; // dec31-next125
import {orderPaymentLabel} from '@/components/panel-entry-labels'; // dec31-next133
const PAGE=50;
export default async function Page({searchParams}:{searchParams:Promise<any>}){
 const sp=await searchParams;
 const status=ORDER_STATUSES.includes(sp.status)?sp.status:'';
 const storeSlug=String(sp.store||'').slice(0,80);
 const q=String(sp.q||'').trim().slice(0,120);
 const days=[1,7,30,90].includes(Number(sp.days))?Number(sp.days):0;
 let page=Math.max(1,Math.floor(Number(sp.page))||1);const perPage=parsePerPage(sp.per,PAGE);
 const where:any={};
 if(status)where.status=status;
 if(storeSlug)where.store={slug:storeSlug};
 if(q)where.AND=panelSearchWordVariants(q).map(vs=>({OR:vs.flatMap(v=>
  ['number','name','email','phone','city'].map(f=>({[f]:{contains:v,mode:'insensitive'}})))}));
 if(days)where.createdAt={gte:new Date(Date.now()-days*86400_000)};
 // Platform-wide KPIs / breakdowns come from DB aggregates, not an unbounded
 // findMany of every order row (which grew with the whole platform's history).
 // "Today" = Asia/Karachi day, not server-local (UTC on Vercel).
 const todayKey=zonedDayKey(new Date(),DEFAULT_TIMEZONE);
 const startToday=zonedDayStart(todayKey,DEFAULT_TIMEZONE);
 const startTomorrow=zonedDayStart(shiftDayKey(todayKey,1),DEFAULT_TIMEZONE);
 const todayWhere={createdAt:{gte:startToday,lt:startTomorrow}};
 const [total,totalAll,liveAgg,todayCount,todayLiveAgg,statusGroups,topGroups,stores]=await Promise.all([
  prisma.order.count({where}),
  prisma.order.count(),
  prisma.order.aggregate({where:{status:{not:'cancelled'}},_sum:{total:true},_count:{_all:true}}),
  prisma.order.count({where:todayWhere}),
  prisma.order.aggregate({where:{...todayWhere,status:{not:'cancelled'}},_sum:{total:true}}),
  prisma.order.groupBy({by:['status'],_count:{_all:true},_sum:{total:true}}),
  prisma.order.groupBy({by:['storeId'],where:{status:{not:'cancelled'}},_count:{_all:true},_sum:{total:true},orderBy:{_sum:{total:'desc'}},take:6}),
  prisma.store.findMany({orderBy:{name:'asc'},select:{id:true,name:true,slug:true}}),
 ]);
 // Clamp an out-of-range ?page= (e.g. after filters shrink the list) to the
 // last real page instead of showing an empty "No orders match" table.
 const pages=Math.max(1,Math.ceil(total/perPage));
 page=Math.min(page,pages);
 const orders=await prisma.order.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*perPage,take:perPage,
  // Live refunds only: cancelled-with-refund lock line (next125).
  include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}},items:true,refunds:{where:{status:{in:['pending','processing','paid']}},select:{status:true}}}});
 const gmv=liveAgg._sum.total||0;
 const liveCount=liveAgg._count._all;
 const todayLiveSum=todayLiveAgg._sum.total||0;
 const byStatus=ORDER_STATUSES.map(s=>{const g=statusGroups.find(x=>x.status===s);
  return{s,n:g?._count._all||0,sum:g?._sum.total||0}});
 const statusCount=(s:string)=>byStatus.find(r=>r.s===s)?.n||0;
 const storeById=new Map(stores.map(s=>[s.id,s]));
 const topStores=topGroups.flatMap(g=>{const s=storeById.get(g.storeId);
  return s?[{name:s.name,slug:s.slug,n:g._count._all,sum:g._sum.total||0}]:[]});
 const qs=(over:Record<string,string>)=>{const p=new URLSearchParams();
  const base:Record<string,string>={status,store:storeSlug,q,days:days?String(days):'',...over};
  Object.entries(base).forEach(([k,v])=>{if(v)p.set(k,v)});const s=p.toString();return s?`?${s}`:''};
 const csv=`/api/owner/orders${qs({format:'csv'})}`;
 return <div><h1>All orders</h1>
  <p className="muted">Every order placed on every Storvia store. <a href={csv} style={{color:'#6d28d9',fontWeight:700}}>Export filtered CSV</a></p>
  <div className="kpis">
   <div className="card kpi"><span className="muted">Platform GMV (excl. cancelled)</span><b>{money(gmv)}</b></div>
   <div className="card kpi"><span className="muted">Total orders</span><b>{totalAll}</b></div>
   <div className="card kpi"><span className="muted">Avg order value</span><b>{money(liveCount?gmv/liveCount:0)}</b></div>
   <div className="card kpi"><span className="muted">Orders today</span><b>{todayCount}</b><span className="muted">{money(todayLiveSum)}</span></div>
   <div className="card kpi"><span className="muted">Pending fulfilment</span><b>{statusCount('pending')+statusCount('confirmed')+statusCount('ready_for_pickup')}</b></div>
   <div className="card kpi"><span className="muted">Cancelled</span><b>{statusCount('cancelled')}</b></div>
  </div>
  <form method="get" className="card sv-filter-row" style={{marginTop:18}}><input type="hidden" name="per" value={perPage}/>
   <input className="input" name="q" defaultValue={q} placeholder="Search…" aria-label="Search orders"/>
   <CustomSelect className="input" name="status" aria-label="Status" defaultValue={status}><option value="">All statuses</option>{ORDER_STATUSES.map(s=><option key={s} value={s}>{ownerStatusLabel(s)}</option>)}</CustomSelect>
   <CustomSelect className="input" name="store" aria-label="Store" defaultValue={storeSlug}><option value="">All stores</option>{stores.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</CustomSelect>
   <CustomSelect className="input" name="days" aria-label="Range" defaultValue={days?String(days):''}><option value="">All time</option><option value="1">Last 24h</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></CustomSelect>
   <button className="btn" type="submit">Filter</button>
   {(status||storeSlug||q||days)?<Link href="/owner/orders" className="btn secondary">Clear</Link>:null}
  </form>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',marginTop:20}}>
   <div className="card" style={{overflowX:'visible'}}><h3 style={{marginTop:0}}>By status</h3>
    <table><tbody>{byStatus.map(r=><tr key={r.s}><td><Link href={`/owner/orders${qs({status:r.s})}`} style={{color:'#6d28d9',fontWeight:700}}>{ownerStatusLabel(r.s)}</Link></td><td>{r.n} orders</td><td>{money(r.sum)}</td></tr>)}</tbody></table></div>
   <div className="card" style={{overflowX:'visible'}}><h3 style={{marginTop:0}}>Top stores by revenue</h3>
    {topStores.length===0?<p className="muted">No orders yet.</p>:<table><tbody>{topStores.map(t=><tr key={t.slug}>
     <td><Link href={`/owner/orders${qs({store:t.slug})}`} style={{color:'#6d28d9',fontWeight:700}}>{t.name}</Link><div className="muted">/s/{t.slug}</div></td>
     <td>{t.n} orders</td><td>{money(t.sum)}</td></tr>)}</tbody></table>}</div>
  </div>
  <div className="card" style={{overflowX:'visible',marginTop:20}}>
   <h3 style={{marginTop:0}}>{total} order{total===1?'':'s'}{status||storeSlug||q||days?' (filtered)':''} · page {page} of {pages}</h3>
   {orders.length===0?<p className="muted">No orders match. Orders appear here the moment a customer checks out on any store.</p>:
   <table><thead><tr><th>Order</th><th>Store</th><th>Customer</th><th>Items</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{orders.map(o=><tr key={o.id}>
    <td><b>{o.number}</b>
     <div className="muted oo-pay133">{orderPaymentLabel(o.paymentMethod)}{o.discountCode?` · ${o.discountCode}`:''}</div></td>
    <td data-label="Store"><Link href={`/s/${o.store.slug}`} target="_blank" style={{fontWeight:600}}>{o.store.name}</Link><div className="muted">{o.store.owner.email}</div></td>
    <td data-label="Customer">{o.name}<div className="muted">{o.email}{o.phone?` · ${o.phone}`:''}{o.city?` · ${o.city}`:''}</div></td>
    <td data-label="Items">{o.items.reduce((a,i)=>a+i.quantity,0)}<div className="muted">{o.items.slice(0,2).map(i=>i.title).join(', ')}{o.items.length>2?` +${o.items.length-2} more`:''}</div></td>
    <td><OwnerOrderStatus id={o.id} status={o.status} number={o.number} reactivateBlocked={o.status==='cancelled'&&orderReactivationBlocked((o as any).paymentStatus,(o as any).refunds?.map((r:any)=>r.status))}/></td>
    <td data-label="Total">{money(o.total)}{o.discount>0?<div className="muted">-{money(o.discount)} off</div>:null}</td>
    <td data-label="Date">{panelDateTime(o.createdAt,'Asia/Karachi')}</td></tr>)}</tbody></table>}
   <PanelPagination page={page} perPage={perPage} total={total} label="Orders pages"
    hrefTemplate={`/owner/orders${qs({})}${qs({})?'&':'?'}page={page}&per={per}`}/>
  </div>
 </div>
}
