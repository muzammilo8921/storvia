// Store analytics: pure aggregation over real DB rows + one fetch helper.
// Money definition lives in lib/analytics-insights (shared counted-order
// predicate, net revenue, per-currency grouping — currencies never summed).
// Scalar money fields are the primary currency only (store currency when it
// has counted orders, else dominant); `byCurrency` lists every currency.
// Periods: preset range or custom from/to, bounded by store-timezone days
// (settings timezone, default Asia/Karachi); comparison: previous period,
// same period last year, or none.
import {prisma} from '@/lib/prisma';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {csvCell} from './sanitize';
import {isCountedOrder,netOrderRevenue,codSplit,refusalStats,topProductsDetailed,compareWindow,
 normalizeTimezone,normalizeCurrencyCode,orderCurrency,primaryCurrency,revenueByCurrency,inCurrency,
 zonedDayKey,zonedDayStart,shiftDayKey,dayKeyDiff,zonedParts,DEFAULT_TIMEZONE,
 type CompareMode,type CurrencyRevenue} from './analytics-insights';
export {parseCompare,type CompareMode} from './analytics-insights';

export type RangeKey='7'|'30'|'90'|'all';
export const RANGES:{key:RangeKey;label:string;days:number|null}[]=[
 {key:'7',label:'7 days',days:7},{key:'30',label:'30 days',days:30},
 {key:'90',label:'90 days',days:90},{key:'all',label:'All time',days:null}];
export const parseRange=(v:string|null|undefined):RangeKey=>
 (RANGES.some(r=>r.key===v)?v:'30') as RangeKey;

export type AnalyticsOrder={id:string;number:string;name:string;email:string;city:string;
 status:string;paymentMethod:string;paymentStatus?:string;subtotal:number;discount:number;shipping:number;
 tax:number;total:number;discountCode:string;giftCardCode?:string;promoDiscount?:number;shippingDiscount?:number;giftCardAmount?:number;createdAt:Date;refundedMinor?:number;currency?:string;
 items:{title:string;variant:string;price:number;quantity:number;productId?:string|null}[]};

export type AnalyticsOptions={compare?:CompareMode;from?:string;to?:string;
 sort?:'revenue'|'units';timezone?:string;currency?:string};

const DAY=86400000;
/** Store-timezone day key (default Asia/Karachi — never server-local). */
export const dayKey=(d:Date,timezone:string=DEFAULT_TIMEZONE)=>zonedDayKey(d,timezone);
const live=isCountedOrder;
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
/** Promotion given (excl. gift-card tender): split fields when present,
 *  legacy fallback = discount minus gift-only orders. */
export const promoGiven=(o:AnalyticsOrder)=>((o.promoDiscount||0)+(o.shippingDiscount||0)+(o.giftCardAmount||0))>0
 ? (o.promoDiscount||0)+(o.shippingDiscount||0)
 : (o.giftCardCode&&!o.discountCode?0:o.discount);
export const giftRedeemed=(o:AnalyticsOrder)=>(o.giftCardAmount||0)>0?o.giftCardAmount!
 : (o.giftCardCode&&!o.discountCode?o.discount:0);
export const pctChange=(cur:number,prev:number)=>prev===0?(cur===0?0:null):((cur-prev)/prev)*100;
const validDay=(s?:string)=>s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))?s:null;

/** Resolve the current window on store-timezone day boundaries:
 *  custom from/to wins over the preset range. */
export function analyticsWindow(range:RangeKey,opts:AnalyticsOptions={},now=new Date()){
 const tz=normalizeTimezone(opts.timezone);
 const from=validDay(opts.from),to=validDay(opts.to);
 if(from||to){
  const start=from?zonedDayStart(from,tz):new Date(0);
  const end=to?new Date(zonedDayStart(shiftDayKey(to,1),tz).getTime()-1):now;
  if(start<=end)return{start,end,custom:true,timezone:tz,
   days:Math.max(1,dayKeyDiff(from??dayKey(start,tz),to??dayKey(end,tz))+1)};}
 const days=RANGES.find(r=>r.key===range)!.days;
 const start=days?zonedDayStart(shiftDayKey(dayKey(now,tz),-(days-1)),tz):null;
 return{start,end:now,custom:false,days,timezone:tz};
}

function totals(orders:AnalyticsOrder[],currency:string){
 const ok=orders.filter(live);
 const okPrimary=inCurrency(ok,currency);
 const revenue=sum(okPrimary.map(o=>netOrderRevenue(o)));
 const split=codSplit(orders,{currency});
 return {currency,byCurrency:revenueByCurrency(orders) as CurrencyRevenue[],
  revenue,orders:ok.length,primaryOrders:okPrimary.length,allOrders:orders.length,
  cancelled:orders.filter(o=>o.status==='cancelled').length,
  returned:orders.filter(o=>o.status==='returned'||o.status==='refused').length,
  refunded:orders.filter(o=>o.status==='refunded').length,
  delivered:orders.filter(o=>o.status==='delivered').length,
  pending:ok.filter(o=>o.status==='pending').length,
  bookedRevenue:split.bookedRevenue,confirmedRevenue:split.confirmedRevenue,
  collectedRevenue:split.collectedRevenue,
  aov:okPrimary.length?revenue/okPrimary.length:0,
  units:sum(ok.flatMap(o=>o.items.map(i=>i.quantity))),
  discounts:sum(okPrimary.map(promoGiven)),giftRedeemed:sum(okPrimary.map(giftRedeemed)),
  shipping:sum(okPrimary.map(o=>o.shipping)),
  // Refunds already netted out of revenue, shown so the breakdown adds up.
  refundedAmount:sum(inCurrency(orders,currency).map(o=>Math.max(0,o.refundedMinor||0)/
    10**(['JPY','KRW','VND'].includes(orderCurrency(o))?0:2))),
  tax:sum(okPrimary.map(o=>o.tax)),subtotal:sum(okPrimary.map(o=>o.subtotal)),
  customers:new Set(ok.map(o=>o.email.toLowerCase())).size};
}

/** Breakdown rows are per label AND currency — never summed across currencies. */
function breakdown(orders:AnalyticsOrder[],key:(o:AnalyticsOrder)=>string){
 const m=new Map<string,{label:string;currency:string;orders:number;revenue:number}>();
 for(const o of orders.filter(live)){const k=key(o)||'—',c=orderCurrency(o);
  const e=m.get(`${k}|${c}`)||{label:k,currency:c,orders:0,revenue:0};
  e.orders++;e.revenue+=netOrderRevenue(o);m.set(`${k}|${c}`,e);}
 return [...m.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||b.revenue-a.revenue);
}

const repeatRateOf=(orders:AnalyticsOrder[])=>{
 const m=new Map<string,number>();
 for(const o of orders.filter(live))m.set(o.email.toLowerCase(),(m.get(o.email.toLowerCase())||0)+1);
 const repeat=[...m.values()].filter(n=>n>1).length;
 return{rate:m.size?repeat/m.size*100:0,repeat,customers:m.size};};

export function computeAnalytics(all:AnalyticsOrder[],range:RangeKey,now=new Date(),
 opts:AnalyticsOptions={}){
 const tz=normalizeTimezone(opts.timezone);
 const win=analyticsWindow(range,opts,now);
 const {start,end}=win;
 const compare:CompareMode=start?(opts.compare??'prev'):'none';
 const cmp=compareWindow(start,end,compare,tz);
 const cur=all.filter(o=>(!start||o.createdAt>=start)&&o.createdAt<=end);
 const prev=cmp?all.filter(o=>o.createdAt>=cmp.start&&o.createdAt<=cmp.end):[];
 // One primary currency for the whole report (incl. comparison period).
 const currency=primaryCurrency(cur,opts.currency);
 const t=totals(cur,currency),p=totals(prev,currency);
 const days=win.days;
 // Daily series on store-timezone days (bucketed to max ~90 points via step).
 // `revenue` is primary-currency; byCurrency carries every currency per point.
 const endKey=dayKey(end,tz);
 const oldestKey=cur.length?dayKey(new Date(Math.min(...cur.map(o=>o.createdAt.getTime()))),tz):endKey;
 const startKey=start?dayKey(start,tz):oldestKey;
 const spanDays=Math.max(1,dayKeyDiff(startKey,endKey)+1);
 const step=Math.max(1,Math.ceil(spanDays/90));
 const byDay=new Map<string,{orders:number;byCurrency:Map<string,{currency:string;orders:number;revenue:number}>}>();
 for(const o of cur.filter(live)){const k=dayKey(o.createdAt,tz),c=orderCurrency(o);
  const e=byDay.get(k)||{orders:0,byCurrency:new Map()};e.orders++;
  const ce=e.byCurrency.get(c)||{currency:c,orders:0,revenue:0};
  ce.orders++;ce.revenue+=netOrderRevenue(o);e.byCurrency.set(c,ce);byDay.set(k,e);}
 const series:{date:string;revenue:number;orders:number;byCurrency:CurrencyRevenue[]}[]=[];
 for(let i=0;i<spanDays;i+=step){
  const merged=new Map<string,{currency:string;orders:number;revenue:number}>();
  let orders=0;
  for(let j=0;j<step&&i+j<spanDays;j++){
   const e=byDay.get(shiftDayKey(startKey,i+j));if(!e)continue;orders+=e.orders;
   for(const ce of e.byCurrency.values()){
    const me=merged.get(ce.currency)||{currency:ce.currency,orders:0,revenue:0};
    me.orders+=ce.orders;me.revenue+=ce.revenue;merged.set(ce.currency,me);}}
  const byCurrency=[...merged.values()]
   .map(e=>({...e,aov:e.orders?e.revenue/e.orders:0}))
   .sort((a,b)=>b.orders-a.orders||a.currency.localeCompare(b.currency));
  series.push({date:shiftDayKey(startKey,i),
   revenue:merged.get(currency)?.revenue||0,orders,byCurrency});}
 // Top products (primary currency) + customers (per email AND currency,
 // ranked by order count so amounts are never compared across currencies).
 const topProducts=topProductsDetailed(cur,prev,{limit:10,sort:opts.sort,currency});
 const topProductsByUnits=topProductsDetailed(cur,prev,{limit:10,sort:'units',currency});
 const cust=new Map<string,{name:string;email:string;currency:string;orders:number;spent:number;last:Date}>();
 for(const o of cur.filter(live)){const c=orderCurrency(o),k=`${o.email.toLowerCase()}|${c}`;
  const e=cust.get(k)||{name:o.name,email:o.email,currency:c,orders:0,spent:0,last:o.createdAt};
  e.orders++;e.spent+=netOrderRevenue(o);if(o.createdAt>e.last)e.last=o.createdAt;cust.set(k,e);}
 const topCustomers=[...cust.values()]
  .sort((a,b)=>b.orders-a.orders||(a.currency===b.currency?b.spent-a.spent:a.currency.localeCompare(b.currency)))
  .slice(0,10);
 const rep=repeatRateOf(cur),repPrev=repeatRateOf(prev);
 const refusal=refusalStats(cur,{currency}),refusalPrev=refusalStats(prev,{currency});
 const split=codSplit(cur,{currency}),splitPrev=codSplit(prev,{currency});
 const cancelRate=t.allOrders?t.cancelled/t.allOrders*100:0;
 const cancelRatePrev=p.allOrders?p.cancelled/p.allOrders*100:0;
 const weekday=Array.from({length:7},(_,i)=>({day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i],currency,revenue:0,orders:0}));
 const hour=Array.from({length:24},(_,i)=>({hour:i,currency,orders:0,revenue:0}));
 for(const o of cur.filter(live)){const parts=zonedParts(o.createdAt,tz);
  const w=weekday[parts.weekday];w.orders++;
  const h=hour[parts.hour];h.orders++;
  if(orderCurrency(o)===currency){w.revenue+=netOrderRevenue(o);h.revenue+=netOrderRevenue(o);}}
 const hasCompare=!!cmp;
 return {range,days,custom:win.custom,timezone:tz,currency,byCurrency:t.byCurrency,
  period:{from:start?dayKey(start,tz):null,to:dayKey(end,tz)},
  compare,compareLabel:cmp?cmp.label:null,
  comparePeriod:cmp?{from:dayKey(cmp.start,tz),to:dayKey(cmp.end,tz)}:null,
  totals:t,previous:p,
  change:hasCompare?{revenue:pctChange(t.revenue,p.revenue),orders:pctChange(t.orders,p.orders),
   aov:pctChange(t.aov,p.aov),units:pctChange(t.units,p.units),customers:pctChange(t.customers,p.customers),
   collectedRevenue:pctChange(t.collectedRevenue,p.collectedRevenue),
   codSharePp:split.cod.sharePct-splitPrev.cod.sharePct,
   repeatRatePp:rep.rate-repPrev.rate,cancelRatePp:cancelRate-cancelRatePrev,
   refusalRatePp:refusal.refusalRate!==null&&refusalPrev.refusalRate!==null
    ?refusal.refusalRate-refusalPrev.refusalRate:null}
   :{revenue:null,orders:null,aov:null,units:null,customers:null,collectedRevenue:null,
     codSharePp:null,repeatRatePp:null,cancelRatePp:null,refusalRatePp:null},
  series,topProducts,topProductsByUnits,topCustomers,
  codSplit:split,previousCodSplit:splitPrev,refusal,previousRefusal:refusalPrev,
  repeatRate:rep.rate,repeatCustomers:rep.repeat,
  cancelRate,
  byStatus:breakdown(cur,o=>o.status),
  statusCounts:Object.entries(cur.reduce<Record<string,number>>((m,o)=>{m[o.status]=(m[o.status]||0)+1;return m;},{}))
   .map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count),
  byPayment:breakdown(cur,o=>o.paymentMethod),
  byCity:breakdown(cur,o=>o.city||'Unknown').slice(0,8),
  byDiscount:breakdown(cur.filter(o=>o.discountCode),o=>o.discountCode).slice(0,8),
  weekday,hour,ordersInRange:cur};
}

/** Store timezone + currency from settings JSON (defaults Asia/Karachi/PKR). */
export async function storeAnalyticsSettings(storeId:string,
 opts:{timezone?:string;currency?:string}={}){
 if(opts.timezone&&opts.currency)
  return{timezone:normalizeTimezone(opts.timezone),currency:normalizeCurrencyCode(opts.currency)};
 const store=await prisma.store.findUnique({where:{id:storeId},select:{settings:true}})
  .catch(()=>null);
 let parsed:any={};try{parsed=JSON.parse(store?.settings||'{}')}catch{/* defaults */}
 return{timezone:normalizeTimezone(opts.timezone??parsed.timezone),
  currency:normalizeCurrencyCode(opts.currency??parsed.currency)};
}

export async function getStoreAnalytics(storeId:string,range:RangeKey,opts:AnalyticsOptions={}){
 const now=new Date();
 const settings=await storeAnalyticsSettings(storeId,opts);
 const fullOpts={...opts,...settings};
 const win=analyticsWindow(range,fullOpts,now);
 const cmp=compareWindow(win.start,win.end,win.start?(opts.compare??'prev'):'none',settings.timezone);
 const since=cmp?cmp.start:win.start??undefined; // current + comparison period
 // Live DB can lag the Prisma schema (non-fatal db-push on Vercel): heal
 // missing columns first, then read with a NARROW select (never full-row
 // include) so one lagging column cannot 500 the whole analytics page.
 await ensureDashboardSchemaSafe('store-analytics');
 const where={storeId,...(since?{createdAt:{gte:since,lte:win.end}}:{})};
 const itemSelect={select:{title:true,variant:true,price:true,quantity:true,productId:true}};
 let degraded=false;
 const orders:AnalyticsOrder[]=await prisma.order.findMany({where,
   orderBy:{createdAt:'desc'},
   select:{id:true,number:true,name:true,email:true,city:true,status:true,
    paymentMethod:true,paymentStatus:true,subtotal:true,discount:true,
    shipping:true,tax:true,total:true,discountCode:true,giftCardCode:true,
    promoDiscount:true,shippingDiscount:true,giftCardAmount:true,
    refundedMinor:true,currency:true,createdAt:true,items:itemSelect}})
  .catch(async(e)=>{
   // Newer split/refund columns still missing (DDL blocked): fall back to
   // the legacy core columns and default the rest — degraded, not dead.
   console.error('[store-analytics] narrow order select failed, legacy fallback:',
    e instanceof Error?e.message:e);
   degraded=true;
   const rows=await prisma.order.findMany({where,orderBy:{createdAt:'desc'},
    select:{id:true,number:true,name:true,email:true,city:true,status:true,
     paymentMethod:true,subtotal:true,discount:true,shipping:true,tax:true,
     total:true,discountCode:true,createdAt:true,items:itemSelect}})
    .catch((e2)=>{console.error('[store-analytics] legacy order select failed:',
     e2 instanceof Error?e2.message:e2);return[] as any[]});
   return rows.map((o:any)=>({paymentStatus:'',giftCardCode:'',promoDiscount:0,
    shippingDiscount:0,giftCardAmount:0,refundedMinor:0,currency:settings.currency,...o}));
  }) as AnalyticsOrder[];
 const [products,customers,subscribers,reviews,abandoned,lowStock,courier]=await Promise.all([
  prisma.product.count({where:{storeId}}).catch(()=>{degraded=true;return 0}),
  prisma.customer.count({where:{storeId,...(win.start?{createdAt:{gte:win.start,lte:win.end}}:{})}})
   .catch(()=>{degraded=true;return 0}),
  prisma.subscriber.count({where:{storeId}}).catch(()=>{degraded=true;return 0}),
  prisma.review.aggregate({where:{storeId},_avg:{rating:true},_count:true}).catch(()=>{degraded=true;return null}),
  prisma.abandonedCart.findMany({where:{storeId},select:{total:true,recovered:true}}).catch(()=>{degraded=true;return[]}),
  prisma.product.count({where:{storeId,status:'active',stock:{lte:5}}}).catch(()=>{degraded=true;return 0}),
  // Courier fees the seller recorded on bookings in this window (cancelled
  // bookings excluded). This is a cost, never part of revenue.
  (prisma as any).courierBooking.aggregate({where:{storeId,status:{not:'cancelled'},
    ...(win.start?{createdAt:{gte:win.start,lte:win.end}}:{createdAt:{lte:win.end}})},
    _sum:{fee:true},_count:true}).catch(()=>{degraded=true;return null}),
 ]);
 const a=computeAnalytics(orders,range,now,fullOpts);
 // Abandoned-cart totals and courier fees carry no currency column; they are
 // recorded in the store currency, so they are labelled with it in the UI.
 return {...a,extra:{products,newCustomers:customers,subscribers,degraded,
  currency:settings.currency,
  reviewAvg:reviews?._avg?.rating??null,reviewCount:reviews?._count??0,lowStock,
  abandonedCount:abandoned.length,abandonedValue:sum(abandoned.filter(x=>!x.recovered).map(x=>x.total)),
  recoveredCount:abandoned.filter(x=>x.recovered).length,
  courierFees:courier?._sum?.fee??0,courierBookings:courier?._count??0}};
}

export function ordersCsv(orders:AnalyticsOrder[]){
 const head=['Order','Date','Customer','Email','City','Status','Payment','Payment status','Currency','Subtotal','Discount','Shipping','Tax','Total','Refunded','Net','Discount code','Items'];
 const rows=orders.map(o=>[o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
  o.paymentMethod,o.paymentStatus||'',orderCurrency(o),o.subtotal,o.discount,o.shipping,o.tax,o.total,(o.refundedMinor||0)/10**(['JPY','KRW','VND'].includes(orderCurrency(o))?0:2),netOrderRevenue(o),o.discountCode,
  o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')].map(csvCell).join(','));
 return [head.map(csvCell).join(','),...rows].join('\n');
}
