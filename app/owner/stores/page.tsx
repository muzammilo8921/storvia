import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {OwnerStoreAction} from '@/components/owner-store-actions';import {PlanAssignSelect as PlanSelect} from '@/components/plan-assign';import {money} from '@/lib/utils';
import {parseStoreFilters,storeWhere,revenueByStore,fmtDate,themeSummary,storeQueryString,STORE_PAGE_SIZE} from '@/lib/owner-stores';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const f=parseStoreFilters(await searchParams);const where=storeWhere(f);
 const orderBy:any=f.sort==='oldest'?{createdAt:'asc'}:f.sort==='name'?{name:'asc'}:{createdAt:'desc'};
 const [total,plans,allCount,activeCount,suspendedCount,revAll]=await Promise.all([
  prisma.store.count({where}),prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}}),
  prisma.store.count(),prisma.store.count({where:{status:'active'}}),prisma.store.count({where:{status:'suspended'}}),revenueByStore(),
 ]);
 const pages=Math.max(1,Math.ceil(total/STORE_PAGE_SIZE));const page=Math.min(f.page,pages);
 // revenue/orders sort needs ranking across matches; other sorts paginate in DB
 const ranked=f.sort==='revenue'||f.sort==='orders';
 let stores=await prisma.store.findMany({where,orderBy,...(ranked?{}:{skip:(page-1)*STORE_PAGE_SIZE,take:STORE_PAGE_SIZE}),
  include:{owner:{select:{name:true,email:true,role:true,status:true}},_count:{select:{products:true,orders:true,customers:true,subscribers:true,staff:true}}}});
 const rev=await revenueByStore(stores.map(s=>s.id));
 if(ranked){stores.sort((a,b)=>f.sort==='revenue'?(rev.get(b.id)?.revenue||0)-(rev.get(a.id)?.revenue||0):b._count.orders-a._count.orders);stores=stores.slice((page-1)*STORE_PAGE_SIZE,page*STORE_PAGE_SIZE)}
 const totalRevenue=[...revAll.values()].reduce((a,r)=>a+r.revenue,0);
 const stat=(label:string,value:string|number,delay=0)=><div className="card owner-store-stat" style={{padding:18,animationDelay:`${delay}ms`}}><div className="muted" style={{fontSize:13}}>{label}</div><div style={{fontSize:26,fontWeight:800}}>{value}</div></div>;
 return <div className="owner-stores"><style>{`
@keyframes osFadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.owner-stores .owner-store-stat,.owner-stores form.card,.owner-stores .owner-store-table{animation:osFadeUp .55s cubic-bezier(.22,1,.36,1) both}
.owner-stores .owner-store-stat{transition:transform .25s ease,box-shadow .25s ease}
.owner-stores .owner-store-stat:hover{transform:translateY(-3px);box-shadow:0 24px 48px rgba(101,163,13,.18),inset 0 1px 0 rgba(255,255,255,.95)}
.owner-stores .owner-store-table thead th{position:sticky;top:0;z-index:1;background:rgba(255,255,255,.86);backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2)}
.owner-stores .owner-store-table tbody tr{animation:osFadeUp .5s cubic-bezier(.22,1,.36,1) both;transition:background .2s ease}
.owner-stores .owner-store-table tbody tr:hover{background:rgba(255,255,255,.78)}
.owner-stores .owner-store-dot{display:inline-block;width:7px;height:7px;border-radius:999px;background:currentColor;margin-right:6px;vertical-align:1px}
.owner-stores a:focus-visible,.owner-stores button:focus-visible,.owner-stores input:focus-visible,.owner-stores select:focus-visible{outline:2px solid rgba(101,163,13,.65);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.owner-stores *{animation:none!important;transition:none!important}}
`}</style><h1>Stores</h1><p className="muted">Every store on Storvia — search, filter, assign plans, suspend, or open full details.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:14,marginTop:18}}>
  {stat('Total stores',allCount,0)}{stat('Active',activeCount,70)}{stat('Suspended',suspendedCount,140)}{stat('Platform revenue',money(totalRevenue),210)}
 </div>
 <form method="get" className="card" style={{marginTop:16,display:'flex',gap:10,flexWrap:'wrap',alignItems:'end',padding:16}}>
  <div style={{flex:'2 1 220px'}}><label>Search</label><input className="input" name="q" defaultValue={f.q} placeholder="Store, slug, category, owner name or email"/></div>
  <div style={{flex:'1 1 130px'}}><label>Status</label><CustomSelect className="input" name="status" defaultValue={f.status}><option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option></CustomSelect></div>
  <div style={{flex:'1 1 130px'}}><label>Plan</label><CustomSelect className="input" name="plan" defaultValue={f.plan}><option value="">All plans</option>{[...new Set(['free',...plans.map(p=>p.name)])].map(p=><option key={p} value={p}>{p}</option>)}</CustomSelect></div>
  <div style={{flex:'1 1 140px'}}><label>Sort</label><CustomSelect className="input" name="sort" defaultValue={f.sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option><option value="revenue">Revenue</option><option value="orders">Most orders</option></CustomSelect></div>
  <button className="btn" type="submit">Filter</button>
  {(f.q||f.status||f.plan)&&<Link className="btn secondary" href="/owner/stores">Clear</Link>}
 </form>
 <p className="muted" style={{marginTop:14}}>{total} store{total===1?'':'s'} match · page {page} of {pages}</p>
 <div className="card owner-store-table" style={{overflowX:'auto',marginTop:8,padding:8,animationDelay:'180ms'}}><table>
  <thead><tr><th>Store</th><th>Owner</th><th>Plan (assign)</th><th>Status</th><th>Products</th><th>Customers</th><th>Orders</th><th>Revenue / AOV</th><th>Created</th><th>Actions</th></tr></thead>
  <tbody>{stores.map((s,i)=>{const r=rev.get(s.id)||{revenue:0,paidOrders:0};return <tr key={s.id} style={{animationDelay:`${Math.min(i,12)*45}ms`}}>
   <td><Link href={`/owner/stores/${s.id}`} style={{color:'#6d28d9',fontWeight:700}}>{s.name}</Link>
    <div className="muted">/s/{s.slug} · {s.category}</div></td>
   <td>{s.owner.name}<div className="muted">{s.owner.email}{(s.owner as any).role==='OWNER'?' · OWNER':''}</div></td>
   <td><PlanSelect storeId={s.id} storeName={s.name} plan={(s as any).plan||'free'} plans={plans.map(p=>p.name)}/></td>
   <td><span className="pill" style={(s as any).status==='suspended'?{background:'#fee2e2',color:'#b91c1c'}:undefined}><span className="owner-store-dot" aria-hidden="true"/>{(s as any).status}</span></td>
   <td>{s._count.products}</td><td>{s._count.customers}</td><td>{s._count.orders}</td>
   <td>{money(r.revenue)}<div className="muted">{r.paidOrders?`AOV ${money(r.revenue/r.paidOrders)}`:'no orders yet'}</div></td>
   <td>{fmtDate(s.createdAt)}</td>
   <td><div className="row" style={{flexWrap:'wrap'}}>
    <Link className="btn secondary small" href={`/owner/stores/${s.id}`}>Details</Link>
    <Link className="btn secondary small" href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View store ${s.name} in a new tab`}>View store</Link>
    {(s as any).status==='suspended'
      ?<OwnerStoreAction action="store.activate" storeId={s.id} storeName={s.name} label="Unsuspend"/>
      :<OwnerStoreAction action="store.suspend" storeId={s.id} storeName={s.name} label="Suspend"/>}
    <OwnerStoreAction action="store.delete" storeId={s.id} storeName={s.name} label="Delete"/>
   </div></td></tr>})}
   {stores.length===0&&<tr><td colSpan={10} className="muted" style={{padding:24}}>No stores match. Try clearing the filters.</td></tr>}
  </tbody></table></div>
 <div className="row" style={{marginTop:16,gap:10}}>
  {page>1&&<Link className="btn secondary small" href={`/owner/stores${storeQueryString(f,page-1)}`}>← Previous</Link>}
  {page<pages&&<Link className="btn secondary small" href={`/owner/stores${storeQueryString(f,page+1)}`}>Next →</Link>}
 </div></div>
}
