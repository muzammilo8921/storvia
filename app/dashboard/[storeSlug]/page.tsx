
import Link from 'next/link';
import './seller-overview.css';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {money} from '@/lib/utils';
import {inventoryRows,inventorySummary} from '@/lib/inventory';
import {parseStoreSettings} from '@/lib/store-settings';
import {getPlanAccess,planRecordFromStore} from '@/lib/plan-state';
import {storeLiveView,orderNextAction} from '@/lib/seller-human';
import {StoreLiveCard} from '@/components/store-live-card';
import {OrderStatusPill} from '@/components/order-detail-status';
import {siteUrl} from '@/lib/site-url';
import {normalizeTimezone,zonedDayKey,zonedDayStart,shiftDayKey} from '@/lib/analytics-insights';
import {PROVIDER_META,marketsFromSettings,providerUnavailableReason} from '@/lib/markets';
import {connectionStatuses} from '@/lib/payment-connections';
import {listedProductWhere} from '@/lib/products';
import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'Home'}; // dec30-next99 own tab title (was layout default)
/* Dashboard home (Adaa15): action row (unfulfilled / low stock / billing /
   setup, zero hidden) + numbers (today sales, today orders, 30d sales,
   conversion) + recent 5 + incomplete-only checklist. No banners,
   no paragraphs, no marketing. */
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const sid=ctx.store.id;
 // next129: raw blob read fail-open — storeOpen/codEnabled:"false" read
 // open/on and object currency/contact ticked setup, while the tenant
 // gate closes the store. Normalized settings + corrupt-blob-closed.
 const settings=parseStoreSettings(ctx.store.settings);
 const blobOk=(()=>{const raw=ctx.store.settings;if(!raw||!String(raw).trim())return true;
  try{const v=JSON.parse(raw);return !!v&&typeof v==='object'&&!Array.isArray(v)}catch{return false}})();
 const base=`/dashboard/${storeSlug}`;
 // "Today" = store-timezone day (settings.timezone, default Asia/Karachi),
 // never server-local midnight — on Vercel that is UTC, 5h behind PKT.
 const tz=normalizeTimezone(settings.timezone);
 const todayKey=zonedDayKey(new Date(),tz);
 const today=zonedDayStart(todayKey,tz);
 const d30=zonedDayStart(shiftDayKey(todayKey,-29),tz);
 const counted={storeId:sid,status:{notIn:['cancelled','refunded','returned','draft']}};
 const [todayAgg,todayOrders,sales30,unfulfilled,recent,products,totalProducts,stockProducts,events]=await Promise.all([
  prisma.order.aggregate({where:{...counted,createdAt:{gte:today}},_sum:{total:true}}).catch(()=>({_sum:{total:null}})),
  prisma.order.count({where:{...counted,createdAt:{gte:today}}}).catch(()=>0),
  prisma.order.aggregate({where:{...counted,createdAt:{gte:d30}},_sum:{total:true}}).catch(()=>({_sum:{total:null}})),
  prisma.order.count({where:{storeId:sid,status:{in:['pending','confirmed','ready_for_pickup']}}}).catch(()=>0),
  prisma.order.findMany({where:{storeId:sid},orderBy:[{createdAt:'desc'},{id:'desc'}],take:5,
   select:{id:true,number:true,name:true,status:true,total:true,createdAt:true}}).catch(()=>[]),
  // Buyable + findable only: a draft/hidden/scheduled product must not
  // make Home say "shoppers can order" or tick the setup checklist.
  prisma.product.count({where:{storeId:sid,...listedProductWhere()}}).catch(()=>0),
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
   settings.lowStockThreshold));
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
 const billing=(store.planStatus==='trialing'&&trialEnd&&trialEnd>Date.now()&&trialEnd-Date.now()<7*864e5
    ?`free month ends ${new Date(trialEnd).toLocaleDateString(undefined,{timeZone:tz})}`:'');
 // Live or not, why, and the one fix — mirrors the storefront gate
 // (legacy stores with no plan dates are not paused by the plan clock).
 const access=getPlanAccess(planRecordFromStore(store));
 const planGateApplies=store.planStatus==='paused'||!!store.trialStartedAt||!!store.currentPeriodEndsAt;
 const liveView=storeLiveView({slug:storeSlug,status:store.status,
  storeOpen:blobOk&&settings.storeOpen,planStatus:store.planStatus,
  planLive:planGateApplies?access.storefrontLive:true,
  planLevel:planGateApplies?access.level:'full',
  daysLeft:planGateApplies?access.daysLeft:null,graceDaysLeft:planGateApplies?access.graceDaysLeft:null,productCount:products,unpublishedCount:Math.max(0,totalProducts-products),
  paymentPending:!!store.paymentPending,
  /* next149: mirror the billing API gate (next146) — admin/staff
     Home card asks the owner instead of urging a plan tap. */
  canManagePlan:ctx.role==='owner'||(ctx.user as any).role==='OWNER'});
 // A way to pay = COD, bank with details, OR an online method actually
 // offered in a market with live keys (same rule as Settings > Payments).
 // Online-only sellers must not be told to enable a payment method.
 const payTruth=await (async()=>{try{
  const {businessCountry,markets,configured}=marketsFromSettings(settings);
  const active=markets.filter(m=>m.active!==false);
  const offered=new Set(active.flatMap(m=>m.paymentMethods));
  const statuses=await connectionStatuses(sid);
  const online=statuses.some(s=>offered.has(s.provider as any)&&PROVIDER_META[s.provider as keyof typeof PROVIDER_META]?.liveCheckout
   &&s.hasCredentials&&s.mode!=='test'&&!providerUnavailableReason(s.provider as any,businessCountry));
  // COD truth = Markets when configured (an active market must offer it),
  // legacy flag only for stores that never set markets up. Home must not
  // say "can pay" while Settings > Markets offers no COD anywhere.
  const cod=configured?active.some(m=>m.codEnabled&&m.paymentMethods.includes('cod' as any))
   :settings.codEnabled;
  const bank=configured?active.some(m=>m.paymentMethods.includes('bank_transfer' as any))
     &&!!String(settings.bankDetails||'').trim()
   :!!(settings.bankTransferEnabled&&String(settings.bankDetails||'').trim());
  return{online,cod,bank};
 }catch{return{online:false,cod:settings.codEnabled,
   bank:!!(settings.bankTransferEnabled&&String(settings.bankDetails||'').trim())}}})();
 const paymentReady=payTruth.cod||payTruth.bank||payTruth.online;
 // dec31-next121: staff Home linked into Settings/Billing/Analytics,
 // which bounce staff straight back home with no explanation.
 const admin=isOwnerAdmin(ctx.role);
 // Checklist: incomplete items only, each one tap to fix.
 const checklist=[
  ...(products===0&&!['Add a product','Publish a product'].includes(liveView.fixLabel||'')&&(admin||totalProducts===0)?[{label:totalProducts>0?'Publish a product':'Add a product',href:`${base}/products`}]:[]),
  ...(admin&&!String(store.description||'').trim()?[{label:'Add store description',href:`${base}/settings#gen-description`}]:[]),
  ...(admin&&!settings.email&&!settings.phone?[{label:'Add contact email / phone',href:`${base}/settings#gen-email`}]:[]),
  ...(admin&&!paymentReady?[{label:settings.bankTransferEnabled&&!String(settings.bankDetails||'').trim()
    ?'Add bank details':'Enable a payment method',href:`${base}/settings/payments`}]:[]),
 ];
 const setupDone=[products>0,!!String(store.description||'').trim(),
  !!(settings.email||settings.phone),paymentReady].filter(Boolean).length;
 const actions=[
  ...(unfulfilled>0?[{label:`Unfulfilled · ${unfulfilled}`,href:`${base}/orders`}]:[]),
  ...(low>0?[{label:`Low stock · ${low}`,href:`${base}/inventory?status=low`}]:[]),
  ...(admin&&billing?[{label:`Billing · ${billing}`,href:`${base}/settings/billing`}]:[]),
 ];
 const numbers=[
  {label:'Today sales',value:money(todayAgg._sum.total??0,settings.currency),href:''},
  {label:'Today orders',value:String(todayOrders),href:`${base}/orders`},
  {label:'Sales · 30 days',value:money(sales30._sum.total??0,settings.currency),href:''},
  {label:'Conversion · 30 days',value:conversion,href:admin?`${base}/analytics/funnel`:''},
 ];
 return <div className="seller-overview">
  <h1>Home</h1>
  <StoreLiveCard view={!admin&&liveView.fixHref?.includes('/settings')?{...liveView,fixLabel:null,fixHref:null}:liveView} storePath={`/s/${storeSlug}`} storeUrl={`${siteUrl()}/s/${storeSlug}`}/>
  {actions.length>0&&<nav className="so-actions" aria-label="Needs attention">
   {actions.map(a=><Link key={a.label} href={a.href} className="so-action">{a.label}</Link>)}
  </nav>}
  <div className="kpis so-numbers">
   {numbers.map(n=>n.href?<Link className="card kpi" key={n.label} href={n.href}
     aria-label={`${n.label}: ${n.value}. Open.`} style={{textDecoration:'none',color:'inherit',minHeight:44}}>
    <span className="muted">{n.label}</span><b>{n.value}</b></Link>
    :<div className="card kpi" key={n.label} style={{minHeight:44}}>
    <span className="muted">{n.label}</span><b>{n.value}</b></div>)}
  </div>
  <div className="card so-recent">
   <div className="so-cardhead"><h3>Recent orders</h3>
    <Link href={`${base}/orders`} className="so-link" style={{display:'inline-flex',alignItems:'center',minHeight:44}}>View all</Link></div>
   {recent.length===0?<p className="muted so-empty">No orders yet — share your store link, and new orders will appear here.</p>:
   <table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{recent.map(o=><tr key={o.id}>
    <td>{(o.status==='draft'||orderNextAction(o.status).label)
      ?<span style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:44}}>{o.number}</span>
      :<Link href={`${base}/orders/${o.id}`} className="so-link" style={{fontWeight:700,display:'inline-flex',alignItems:'center',minHeight:44}}>{o.number}</Link>}</td>
    <td data-label="Customer" style={{overflowWrap:'anywhere'}}>{o.name}</td><td><OrderStatusPill status={o.status}/>
     {(()=>{const n=o.status==='draft'?'Open to convert':orderNextAction(o.status).label;
       return n?<div><Link href={`${base}/orders/${o.id}`}
        style={{display:'inline-flex',alignItems:'center',minHeight:44,fontSize:13,fontWeight:800,color:'#4d7c0f'}}>Next: {n} →</Link></div>:null})()}</td>
    <td data-label="Total">{money(o.total,settings.currency)}</td><td data-label="Date">{o.createdAt.toLocaleDateString(undefined,{timeZone:tz})}</td></tr>)}</tbody></table>}
  </div>
  {checklist.length>0&&<div className="card so-setup" id="setup">
   <h3>{admin?`Setup · ${setupDone} of 4 done`:'Setup'}</h3>
   <p className="muted" style={{margin:'0 0 4px'}}>Finish these so customers can buy from you.</p>
   {checklist.map(c=><Link key={c.label} href={c.href} className="so-setup-row">
    <span>{c.label}</span><span aria-hidden="true">›</span></Link>)}
  </div>}
 </div>;
}
