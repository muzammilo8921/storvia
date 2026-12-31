import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';import {OwnerStoreAction} from '@/components/owner-store-actions';import {PlanAssignSelect as PlanSelect} from '@/components/plan-assign';import {money} from '@/lib/utils';
import {parseStoreFilters,storeWhere,revenueByStore,fmtDate,themeSummary,storeQueryString,STORE_PAGE_SIZE} from '@/lib/owner-stores';
export const dynamic='force-dynamic';
export const metadata={title:'Stores'}; // dec30-next99 own tab title (was layout default)
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
import {getPlanAccess,planRecordFromStore} from '@/lib/plan-state';
import {panelLabel,planLabel} from '@/components/panel-label';import {isOnValue} from '@/lib/validation';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const sp=await searchParams;const f=parseStoreFilters(sp);const where=storeWhere(f);const perPage=parsePerPage(sp.per,STORE_PAGE_SIZE);
 // Tile views (live / free month) use the SAME computation as the owner-home
 // tile counts (lib/owner-kpis) so tile number == list count, always.
 if(f.view){
  const rows=await prisma.store.findMany({where:{status:'active'},
   select:{id:true,status:true,settings:true,plan:true,planStatus:true,trialStartedAt:true,
    currentPeriodEndsAt:true,paymentPending:true,paymentPendingSince:true,pausedAt:true} as any}).catch(()=>[] as any[]);
  const now=new Date();
  const ids=(rows as any[]).filter(st=>{
   const gate=st.planStatus==='paused'||st.trialStartedAt||st.currentPeriodEndsAt;
   const access=gate?getPlanAccess(planRecordFromStore(st),now):null;
   if(f.view==='trial')return st.planStatus==='trialing'&&(!gate||access?.level==='full');
   // next129: was fail-open (corrupt blob / storeOpen:"false" counted
   // live, disagreeing with owner-home tile + tenant gate). Same truth:
   // plain-object blob (or empty) and storeOpen absent or on-value.
   let open=false;try{const raw=st.settings;if(!raw||!String(raw).trim())open=true;
    else{const parsed=JSON.parse(raw);
     open=!!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)
      &&(parsed.storeOpen===undefined||isOnValue(parsed.storeOpen));}}catch{open=false}
   return (access?access.storefrontLive:true)&&open;
  }).map(st=>st.id);
  where.id={in:ids};delete where.status;
 }
 const orderBy:any=[f.sort==='oldest'?{createdAt:'asc'}:f.sort==='name'?{name:'asc'}:{createdAt:'desc'},{id:'desc'}];
 const [total,plans,allCount,activeCount,suspendedCount,revAll]=await Promise.all([
  prisma.store.count({where}),prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}}),
  prisma.store.count(),prisma.store.count({where:{status:'active'}}),prisma.store.count({where:{status:'suspended'}}),revenueByStore(),
 ]);
 const pages=Math.max(1,Math.ceil(total/perPage));const page=Math.min(f.page,pages);
 // revenue/orders sort needs ranking across matches; other sorts paginate in DB
 const ranked=f.sort==='revenue'||f.sort==='orders';
 let stores=await prisma.store.findMany({where,orderBy,...(ranked?{}:{skip:(page-1)*perPage,take:perPage}),
  include:{owner:{select:{name:true,email:true,role:true,status:true}},_count:{select:{products:true,orders:true,customers:true,subscribers:true,staff:true}}}});
 const rev=await revenueByStore(stores.map(s=>s.id));
 if(ranked){stores.sort((a,b)=>f.sort==='revenue'?(rev.get(b.id)?.revenue||0)-(rev.get(a.id)?.revenue||0):b._count.orders-a._count.orders);stores=stores.slice((page-1)*perPage,page*perPage)}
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
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(150px,100%),1fr))',gap:14,marginTop:18}}>
  {stat('Total stores',allCount,0)}{stat('Active',activeCount,70)}{stat('Suspended',suspendedCount,140)}{stat('Platform revenue',money(totalRevenue),210)}
 </div>
 <form method="get" className="card sv-filter-row" style={{marginTop:16,padding:16}}><input type="hidden" name="per" value={perPage}/>{f.view&&<input type="hidden" name="view" value={f.view}/>}
  {f.view&&<span className="pill" style={{alignSelf:'center'}}>{f.view==='live'?'Live stores':'On free month'}</span>}
  <input className="input" name="q" defaultValue={f.q} placeholder="Search…" aria-label="Search stores"/>
  <CustomSelect className="input" name="status" aria-label="Status" defaultValue={f.status}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></CustomSelect>
  <CustomSelect className="input" name="plan" aria-label="Plan" defaultValue={f.plan}><option value="">All plans</option>{[...new Set(['free',...plans.map(p=>p.name)])].map(p=><option key={p} value={p}>{planLabel(p)}</option>)}</CustomSelect>
  <CustomSelect className="input" name="sort" aria-label="Sort" defaultValue={f.sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name A–Z</option><option value="revenue">Revenue</option><option value="orders">Most orders</option></CustomSelect>
  <button className="btn" type="submit">Filter</button>
  {(f.q||f.status||f.plan||f.view)&&<Link className="btn secondary" href="/owner/stores">Clear</Link>}
 </form>
 {(f.q||f.status||f.plan||f.view)&&<p className="muted" style={{marginTop:14}}>{total} store{total===1?'':'s'} match your filters</p>}
 <div className="card owner-store-table" style={{overflowX:'visible',marginTop:8,padding:8,animationDelay:'180ms'}}><table>
  <thead><tr><th>Store</th><th>Owner</th><th>Plan (assign)</th><th>Status</th><th>Products</th><th>Customers</th><th>Orders</th><th>Revenue / AOV</th><th>Created</th><th>Actions</th></tr></thead>
  <tbody>{stores.map((s,i)=>{const r=rev.get(s.id)||{revenue:0,paidOrders:0};return <tr key={s.id} style={{animationDelay:`${Math.min(i,12)*45}ms`}}>
   <td><Link href={`/owner/stores/${s.id}`} style={{color:'#6d28d9',fontWeight:700}}>{s.name}</Link>
    <div className="muted">/s/{s.slug} · {panelLabel(s.category)}</div></td>
   <td data-label="Owner">{s.owner.name}<div className="muted">{s.owner.email}{(s.owner as any).role==='OWNER'?' · Owner':''}</div></td>
   <td><PlanSelect storeId={s.id} storeName={s.name} plan={(s as any).plan||'free'} plans={plans.map(p=>p.name)}/></td>
   <td><span className="pill" style={(s as any).status==='suspended'?{background:'#fee2e2',color:'#b91c1c'}:undefined}><span className="owner-store-dot" aria-hidden="true"/>{(s as any).status==='suspended'?'Suspended':'Active'}</span></td>
   <td data-label="Products">{s._count.products}</td><td data-label="Customers">{s._count.customers}</td><td data-label="Orders">{s._count.orders}</td>
   <td data-label="Revenue / AOV">{money(r.revenue)}<div className="muted">{r.paidOrders?`AOV ${money(r.revenue/r.paidOrders)}`:'no orders yet'}</div></td>
   <td data-label="Created">{fmtDate(s.createdAt)}</td>
   <td><div className="row" style={{flexWrap:'wrap'}}>
    <Link className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/s/${s.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View store ${s.name} in a new tab`}>View store</Link>
    {(s as any).status==='suspended'
      ?<OwnerStoreAction action="store.activate" storeId={s.id} storeName={s.name} label="Unsuspend"/>
      :<OwnerStoreAction action="store.suspend" storeId={s.id} storeName={s.name} label="Suspend"/>}
    <OwnerStoreAction action="store.delete" storeId={s.id} storeName={s.name} label="Delete"/>
   </div></td></tr>})}
   {stores.length===0&&<tr><td colSpan={10} className="muted" style={{padding:24}}>No stores match.{(f.q||f.status||f.plan||f.view)&&<> <Link href="/owner/stores" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:700}}>Clear filters</Link></>}</td></tr>}
  </tbody></table></div>
 <PanelPagination page={page} perPage={perPage} total={total} label="Stores pages"
  hrefTemplate={`/owner/stores${storeQueryString(f,1)}${storeQueryString(f,1)?'&':'?'}page={page}&per={per}`}/></div>
}
