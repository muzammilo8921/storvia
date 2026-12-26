
import Link from 'next/link';
import './seller-overview.css';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {money,parseJSON,defaultSettings} from '@/lib/utils';
import {inventoryRows,inventorySummary} from '@/lib/inventory';
import {parseStoreSettings} from '@/lib/store-settings';
import {getPlanAccess,planRecordFromStore} from '@/lib/plan-state';
import {storeLiveView} from '@/lib/seller-human';
import {StoreLiveCard} from '@/components/store-live-card';
import {siteUrl} from '@/lib/site-url';
export const dynamic='force-dynamic';
/* Dashboard home (Adaa15): action row (unfulfilled / low stock / billing /
   setup, zero hidden) + numbers (today sales, today orders, 30d sales,
   conversion) + recent 5 + incomplete-only checklist. No banners,
   no paragraphs, no marketing. */
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const sid=ctx.store.id;const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const base=`/dashboard/${storeSlug}`;
 const today=new Date();today.setHours(0,0,0,0);
 const d30=new Date(today);d30.setDate(d30.getDate()-29);
 const counted={storeId:sid,status:{notIn:['cancelled','refunded','returned','draft']}};
 const [todayAgg,todayOrders,sales30,unfulfilled,recent,products,stockProducts,events]=await Promise.all([
  prisma.order.aggregate({where:{...counted,createdAt:{gte:today}},_sum:{total:true}}).catch(()=>({_sum:{total:null}})),
  prisma.order.count({where:{...counted,createdAt:{gte:today}}}).catch(()=>0),
  prisma.order.aggregate({where:{...counted,createdAt:{gte:d30}},_sum:{total:true}}).catch(()=>({_sum:{total:null}})),
  prisma.order.count({where:{storeId:sid,status:{in:['pending','confirmed','ready_for_pickup']}}}).catch(()=>0),
  prisma.order.findMany({where:{storeId:sid},orderBy:[{createdAt:'desc'},{id:'desc'}],take:5,
   select:{id:true,number:true,name:true,status:true,total:true,createdAt:true}}).catch(()=>[]),
  prisma.product.count({where:{storeId:sid}}).catch(()=>0),
  prisma.product.findMany({where:{storeId:sid},
   select:{id:true,title:true,sku:true,price:true,stock:true,status:true,
    variants:{select:{id:true,title:true,sku:true,price:true,stock:true,lowStockThreshold:true}},
    lowStockThreshold:true}} as any).catch(()=>[]),
  // Conversion (30d): purchase sessions / page-view sessions, same
  // definition as Analytics > Funnel. Light read, capped.
  prisma.activityLog.findMany({where:{actor:sid,createdAt:{gte:d30},
   action:{in:['funnel.page_view','funnel.purchase']}},
   select:{action:true,detail:true},take:20000}).catch(()=>[]),
 ]);
 const low=(()=>{try{
  const s=inventorySummary(inventoryRows(stockProducts as any,
   parseStoreSettings(ctx.store.settings).lowStockThreshold));
  return s.out+s.low;}catch{return 0}})();
 const sessions=(action:string)=>{const set=new Set<string>();
  for(const e of events as any[]){if(e.action!==action)continue;
   try{const s=JSON.parse(e.detail||'{}').s;if(s)set.add(s)}catch{}}
  return set.size};
 const views=sessions('funnel.page_view');
 const conversion=views?`${(sessions('funnel.purchase')/views*100).toFixed(1)}%`:'—';
 // Billing action only when it needs attention (past due / paused /
 // cancelled / trial ending within 7 days). Zero/none = hidden.
 const store=ctx.store as any;
 const trialEnd=store.trialStartedAt?new Date(store.trialStartedAt).getTime()+30*864e5:null;
 const billing=['past_due','paused','cancelled'].includes(store.planStatus)
  ?store.planStatus.replace('_',' ')
  :(store.planStatus==='trialing'&&trialEnd&&trialEnd-Date.now()<7*864e5
    ?`trial ends ${new Date(trialEnd).toLocaleDateString()}`:'');
 // Live or not, why, and the one fix — mirrors the storefront gate
 // (legacy stores with no plan dates are not paused by the plan clock).
 const access=getPlanAccess(planRecordFromStore(store));
 const planGateApplies=store.planStatus==='paused'||!!store.trialStartedAt||!!store.currentPeriodEndsAt;
 const liveView=storeLiveView({slug:storeSlug,status:store.status,
  storeOpen:settings.storeOpen!==false,planStatus:store.planStatus,
  planLive:planGateApplies?access.storefrontLive:true,
  planLevel:planGateApplies?access.level:'full',
  daysLeft:access.daysLeft,graceDaysLeft:access.graceDaysLeft,
  paymentPending:!!store.paymentPending});
 // Checklist: incomplete items only, each one tap to fix.
 const checklist=[
  ...(products===0?[{label:'Add a product',href:`${base}/products`}]:[]),
  ...(!String(store.description||'').trim()?[{label:'Add store description',href:`${base}/settings`}]:[]),
  ...(!settings.email&&!settings.phone?[{label:'Add contact email / phone',href:`${base}/settings`}]:[]),
  ...(settings.bankTransferEnabled&&!String(settings.bankDetails||'').trim()
    ?[{label:'Add bank details',href:`${base}/settings/payments`}]:[]),
  ...(settings.codEnabled===false&&!settings.bankTransferEnabled
    ?[{label:'Enable a payment method',href:`${base}/settings/payments`}]:[]),
 ];
 const actions=[
  ...(unfulfilled>0?[{label:`Unfulfilled · ${unfulfilled}`,href:`${base}/orders`}]:[]),
  ...(low>0?[{label:`Low stock · ${low}`,href:`${base}/inventory?status=low`}]:[]),
  ...(billing?[{label:`Billing · ${billing}`,href:`${base}/settings/billing`}]:[]),
  ...(checklist.length?[{label:`Setup · ${checklist.length} left`,href:'#setup'}]:[]),
 ];
 const numbers=[
  {label:'Today sales',value:money(todayAgg._sum.total??0,settings.currency)},
  {label:'Today orders',value:String(todayOrders)},
  {label:'Sales · 30 days',value:money(sales30._sum.total??0,settings.currency)},
  {label:'Conversion · 30 days',value:conversion},
 ];
 return <div className="seller-overview">
  <h1>Home</h1>
  <StoreLiveCard view={liveView} storePath={`/s/${storeSlug}`} storeUrl={`${siteUrl()}/s/${storeSlug}`}/>
  {actions.length>0&&<nav className="so-actions" aria-label="Needs attention">
   {actions.map(a=><Link key={a.label} href={a.href} className="so-action">{a.label}</Link>)}
  </nav>}
  <div className="kpis so-numbers">
   {numbers.map(n=><div className="card kpi" key={n.label}>
    <span className="muted">{n.label}</span><b>{n.value}</b></div>)}
  </div>
  <div className="card so-recent">
   <div className="so-cardhead"><h3>Recent orders</h3>
    <Link href={`${base}/orders`} className="so-link">View all</Link></div>
   {recent.length===0?<p className="muted so-empty">No orders yet — share your store link, and new orders will appear here.</p>:
   <table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{recent.map(o=><tr key={o.id}>
    <td><Link href={`${base}/orders/${o.id}`} className="so-link" style={{fontWeight:700}}>{o.number}</Link></td>
    <td>{o.name}</td><td><span className="pill" data-status={o.status}>{o.status.replaceAll('_',' ')}</span></td>
    <td>{money(o.total,settings.currency)}</td><td>{o.createdAt.toLocaleDateString()}</td></tr>)}</tbody></table>}
  </div>
  {checklist.length>0&&<div className="card so-setup" id="setup">
   <h3>Setup</h3>
   {checklist.map(c=><Link key={c.label} href={c.href} className="so-setup-row">
    <span>{c.label}</span><span aria-hidden="true">›</span></Link>)}
  </div>}
 </div>;
}
