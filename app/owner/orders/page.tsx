import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {money} from '@/lib/utils';
import {OwnerOrderStatus,ORDER_STATUSES} from '@/components/owner-orders';
export const dynamic='force-dynamic';
const PAGE=50;
export default async function Page({searchParams}:{searchParams:Promise<any>}){
 const sp=await searchParams;
 const status=ORDER_STATUSES.includes(sp.status)?sp.status:'';
 const storeSlug=String(sp.store||'').slice(0,80);
 const q=String(sp.q||'').trim().slice(0,120);
 const days=[1,7,30,90].includes(Number(sp.days))?Number(sp.days):0;
 let page=Math.max(1,Math.floor(Number(sp.page))||1);
 const where:any={};
 if(status)where.status=status;
 if(storeSlug)where.store={slug:storeSlug};
 if(q)where.OR=[{number:{contains:q}},{name:{contains:q}},{email:{contains:q}},{phone:{contains:q}},{city:{contains:q}}];
 if(days)where.createdAt={gte:new Date(Date.now()-days*86400_000)};
 // Platform-wide KPIs / breakdowns come from DB aggregates, not an unbounded
 // findMany of every order row (which grew with the whole platform's history).
 const startToday=new Date();startToday.setHours(0,0,0,0);
 const startTomorrow=new Date(startToday);startTomorrow.setDate(startTomorrow.getDate()+1);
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
 const pages=Math.max(1,Math.ceil(total/PAGE));
 page=Math.min(page,pages);
 const orders=await prisma.order.findMany({where,orderBy:{createdAt:'desc'},skip:(page-1)*PAGE,take:PAGE,
  include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}},items:true}});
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
   <div className="card kpi"><span className="muted">Pending fulfilment</span><b>{statusCount('pending')+statusCount('confirmed')}</b></div>
   <div className="card kpi"><span className="muted">Cancelled</span><b>{statusCount('cancelled')}</b></div>
  </div>
  <form method="get" className="card" style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'end',marginTop:18}}>
   <div style={{flex:'1 1 220px'}}><label>Search</label><input className="input" name="q" defaultValue={q} placeholder="Order no, customer, email, phone, city"/></div>
   <div><label>Status</label><CustomSelect className="input" name="status" defaultValue={status}><option value="">All statuses</option>{ORDER_STATUSES.map(s=><option key={s} value={s}>{s}</option>)}</CustomSelect></div>
   <div><label>Store</label><CustomSelect className="input" name="store" defaultValue={storeSlug}><option value="">All stores</option>{stores.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</CustomSelect></div>
   <div><label>Range</label><CustomSelect className="input" name="days" defaultValue={days?String(days):''}><option value="">All time</option><option value="1">Last 24h</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></CustomSelect></div>
   <button className="btn" type="submit">Filter</button>
   {(status||storeSlug||q||days)?<Link href="/owner/orders" className="btn secondary">Clear</Link>:null}
  </form>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))',marginTop:20}}>
   <div className="card" style={{overflowX:'auto'}}><h3 style={{marginTop:0}}>By status</h3>
    <table><tbody>{byStatus.map(r=><tr key={r.s}><td><Link href={`/owner/orders${qs({status:r.s})}`} style={{color:'#6d28d9',fontWeight:700}}>{r.s}</Link></td><td>{r.n} orders</td><td>{money(r.sum)}</td></tr>)}</tbody></table></div>
   <div className="card" style={{overflowX:'auto'}}><h3 style={{marginTop:0}}>Top stores by revenue</h3>
    {topStores.length===0?<p className="muted">No orders yet.</p>:<table><tbody>{topStores.map(t=><tr key={t.slug}>
     <td><Link href={`/owner/orders${qs({store:t.slug})}`} style={{color:'#6d28d9',fontWeight:700}}>{t.name}</Link><div className="muted">/s/{t.slug}</div></td>
     <td>{t.n} orders</td><td>{money(t.sum)}</td></tr>)}</tbody></table>}</div>
  </div>
  <div className="card" style={{overflowX:'auto',marginTop:20}}>
   <h3 style={{marginTop:0}}>{total} order{total===1?'':'s'}{status||storeSlug||q||days?' (filtered)':''} · page {page} of {pages}{total?` · showing ${(page-1)*PAGE+1}–${Math.min(page*PAGE,total)}`:''}</h3>
   {orders.length===0?<p className="muted">No orders match. Orders appear here the moment a customer checks out on any store.</p>:
   <table><thead><tr><th>Order</th><th>Store</th><th>Customer</th><th>Items</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{orders.map(o=><tr key={o.id}>
    <td><b>{o.number}</b>
     <div className="muted">{o.paymentMethod.toUpperCase()}{o.discountCode?` · ${o.discountCode}`:''}</div></td>
    <td><Link href={`/s/${o.store.slug}`} target="_blank" style={{fontWeight:600}}>{o.store.name}</Link><div className="muted">{o.store.owner.email}</div></td>
    <td>{o.name}<div className="muted">{o.email}{o.phone?` · ${o.phone}`:''}{o.city?` · ${o.city}`:''}</div></td>
    <td>{o.items.reduce((a,i)=>a+i.quantity,0)}<div className="muted">{o.items.slice(0,2).map(i=>i.title).join(', ')}{o.items.length>2?` +${o.items.length-2} more`:''}</div></td>
    <td><OwnerOrderStatus id={o.id} status={o.status} number={o.number}/></td>
    <td>{money(o.total)}{o.discount>0?<div className="muted">-{money(o.discount)} off</div>:null}</td>
    <td>{o.createdAt.toLocaleString()}</td></tr>)}</tbody></table>}
   {pages>1&&<div style={{display:'flex',gap:10,marginTop:16}}>
    {page>1&&<Link className="btn secondary small" href={`/owner/orders${qs({page:String(page-1)})}`}>← Prev</Link>}
    {page<pages&&<Link className="btn secondary small" href={`/owner/orders${qs({page:String(page+1)})}`}>Next →</Link>}
   </div>}
  </div>
 </div>
}
