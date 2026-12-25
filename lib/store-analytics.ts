// Store analytics: pure aggregation over real DB rows + one fetch helper.
// Money definition lives in lib/analytics-insights (counted = not
// cancelled/refunded/returned/refused; booked vs confirmed vs collected).
// Periods: preset range or custom from/to; comparison: previous equal-length
// period, same period last year, or none (parity 14 A4/A5).
import {prisma} from '@/lib/prisma';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {csvCell} from './sanitize';
import {isCountedOrder,netOrderRevenue,codSplit,refusalStats,topProductsDetailed,compareWindow,
 type CompareMode} from './analytics-insights';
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
 sort?:'revenue'|'units'};

const DAY=86400000;
export const dayKey=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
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

/** Resolve the current window: custom from/to wins over the preset range. */
export function analyticsWindow(range:RangeKey,opts:AnalyticsOptions={},now=new Date()){
 const from=validDay(opts.from),to=validDay(opts.to);
 if(from||to){
  const start=from?new Date(`${from}T00:00:00`):new Date(0);
  const end=to?new Date(`${to}T23:59:59.999`):now;
  if(start<=end)return{start,end,custom:true,
   days:Math.max(1,Math.round((end.getTime()-start.getTime())/DAY))};}
 const days=RANGES.find(r=>r.key===range)!.days;
 const start=days?new Date(now.getTime()-(days-1)*DAY):null;
 if(start)start.setHours(0,0,0,0);
 return{start,end:now,custom:false,days};
}

function totals(orders:AnalyticsOrder[]){
 const ok=orders.filter(live);
 const revenue=sum(ok.map(o=>netOrderRevenue(o)));
 const split=codSplit(orders);
 return {revenue,orders:ok.length,allOrders:orders.length,
  cancelled:orders.filter(o=>o.status==='cancelled').length,
  returned:orders.filter(o=>o.status==='returned'||o.status==='refused').length,
  refunded:orders.filter(o=>o.status==='refunded').length,
  delivered:orders.filter(o=>o.status==='delivered').length,
  pending:ok.filter(o=>o.status==='pending').length,
  bookedRevenue:split.bookedRevenue,confirmedRevenue:split.confirmedRevenue,
  collectedRevenue:split.collectedRevenue,
  aov:ok.length?revenue/ok.length:0,
  units:sum(ok.flatMap(o=>o.items.map(i=>i.quantity))),
  discounts:sum(ok.map(promoGiven)),giftRedeemed:sum(ok.map(giftRedeemed)),shipping:sum(ok.map(o=>o.shipping)),
  // Refunds already netted out of revenue, shown so the breakdown adds up.
  refundedAmount:sum(orders.map(o=>Math.max(0,o.refundedMinor||0)/
    10**(['JPY','KRW','VND'].includes((o.currency||'PKR').toUpperCase())?0:2))),
  tax:sum(ok.map(o=>o.tax)),subtotal:sum(ok.map(o=>o.subtotal)),
  customers:new Set(ok.map(o=>o.email.toLowerCase())).size};
}

function breakdown(orders:AnalyticsOrder[],key:(o:AnalyticsOrder)=>string){
 const m=new Map<string,{label:string;orders:number;revenue:number}>();
 for(const o of orders.filter(live)){const k=key(o)||'—';
  const e=m.get(k)||{label:k,orders:0,revenue:0};e.orders++;e.revenue+=netOrderRevenue(o);m.set(k,e);}
 return [...m.values()].sort((a,b)=>b.revenue-a.revenue);
}

const repeatRateOf=(orders:AnalyticsOrder[])=>{
 const m=new Map<string,number>();
 for(const o of orders.filter(live))m.set(o.email.toLowerCase(),(m.get(o.email.toLowerCase())||0)+1);
 const repeat=[...m.values()].filter(n=>n>1).length;
 return{rate:m.size?repeat/m.size*100:0,repeat,customers:m.size};};

export function computeAnalytics(all:AnalyticsOrder[],range:RangeKey,now=new Date(),
 opts:AnalyticsOptions={}){
 const win=analyticsWindow(range,opts,now);
 const {start,end}=win;
 const compare:CompareMode=start?(opts.compare??'prev'):'none';
 const cmp=compareWindow(start,end,compare);
 const cur=all.filter(o=>(!start||o.createdAt>=start)&&o.createdAt<=end);
 const prev=cmp?all.filter(o=>o.createdAt>=cmp.start&&o.createdAt<=cmp.end):[];
 const t=totals(cur),p=totals(prev);
 const days=win.days;
 // daily series (bucketed to max ~90 points via step)
 const oldest=cur.length?Math.min(...cur.map(o=>o.createdAt.getTime())):end.getTime();
 const spanDays=start?Math.max(1,Math.ceil((end.getTime()-start.getTime())/DAY))
  :Math.max(1,Math.ceil((end.getTime()-oldest)/DAY)+1);
 const step=Math.max(1,Math.ceil(spanDays/90));
 const series:{date:string;revenue:number;orders:number}[]=[];
 const byDay=new Map<string,{revenue:number;orders:number}>();
 for(const o of cur.filter(live)){const k=dayKey(o.createdAt);
  const e=byDay.get(k)||{revenue:0,orders:0};e.revenue+=netOrderRevenue(o);e.orders++;byDay.set(k,e);}
 const seriesStart=start??new Date(end.getTime()-(spanDays-1)*DAY);
 for(let i=0;i<spanDays;i+=step){const d=new Date(seriesStart.getTime()+i*DAY);
  let revenue=0,orders=0;
  for(let j=0;j<step;j++){const e=byDay.get(dayKey(new Date(d.getTime()+j*DAY)));
   if(e){revenue+=e.revenue;orders+=e.orders;}}
  series.push({date:dayKey(d),revenue,orders});}
 // top products (share/variant/returns/vs-compare) + customers
 const topProducts=topProductsDetailed(cur,prev,{limit:10,sort:opts.sort});
 const topProductsByUnits=topProductsDetailed(cur,prev,{limit:10,sort:'units'});
 const cust=new Map<string,{name:string;email:string;orders:number;spent:number;last:Date}>();
 for(const o of cur.filter(live)){const k=o.email.toLowerCase();
  const e=cust.get(k)||{name:o.name,email:o.email,orders:0,spent:0,last:o.createdAt};
  e.orders++;e.spent+=netOrderRevenue(o);if(o.createdAt>e.last)e.last=o.createdAt;cust.set(k,e);}
 const topCustomers=[...cust.values()].sort((a,b)=>b.spent-a.spent).slice(0,10);
 const rep=repeatRateOf(cur),repPrev=repeatRateOf(prev);
 const refusal=refusalStats(cur),refusalPrev=refusalStats(prev);
 const split=codSplit(cur),splitPrev=codSplit(prev);
 const cancelRate=t.allOrders?t.cancelled/t.allOrders*100:0;
 const cancelRatePrev=p.allOrders?p.cancelled/p.allOrders*100:0;
 const weekday=Array.from({length:7},(_,i)=>({day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i],revenue:0,orders:0}));
 const hour=Array.from({length:24},(_,i)=>({hour:i,orders:0,revenue:0}));
 for(const o of cur.filter(live)){const w=weekday[o.createdAt.getDay()];w.revenue+=netOrderRevenue(o);w.orders++;
  const h=hour[o.createdAt.getHours()];h.orders++;h.revenue+=netOrderRevenue(o);}
 const hasCompare=!!cmp;
 return {range,days,custom:win.custom,
  period:{from:start?dayKey(start):null,to:dayKey(end)},
  compare,compareLabel:cmp?cmp.label:null,
  comparePeriod:cmp?{from:dayKey(cmp.start),to:dayKey(cmp.end)}:null,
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

export async function getStoreAnalytics(storeId:string,range:RangeKey,opts:AnalyticsOptions={}){
 const now=new Date();
 const win=analyticsWindow(range,opts,now);
 const cmp=compareWindow(win.start,win.end,win.start?(opts.compare??'prev'):'none');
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
    shippingDiscount:0,giftCardAmount:0,refundedMinor:0,currency:'',...o}));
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
 const a=computeAnalytics(orders,range,now,opts);
 return {...a,extra:{products,newCustomers:customers,subscribers,degraded,
  reviewAvg:reviews?._avg?.rating??null,reviewCount:reviews?._count??0,lowStock,
  abandonedCount:abandoned.length,abandonedValue:sum(abandoned.filter(x=>!x.recovered).map(x=>x.total)),
  recoveredCount:abandoned.filter(x=>x.recovered).length,
  courierFees:courier?._sum?.fee??0,courierBookings:courier?._count??0}};
}

export function ordersCsv(orders:AnalyticsOrder[]){
 const head=['Order','Date','Customer','Email','City','Status','Payment','Payment status','Subtotal','Discount','Shipping','Tax','Total','Refunded','Net','Discount code','Items'];
 const rows=orders.map(o=>[o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
  o.paymentMethod,o.paymentStatus||'',o.subtotal,o.discount,o.shipping,o.tax,o.total,(o.refundedMinor||0)/10**(['JPY','KRW','VND'].includes((o.currency||'PKR').toUpperCase())?0:2),netOrderRevenue(o),o.discountCode,
  o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')].map(csvCell).join(','));
 return [head.map(csvCell).join(','),...rows].join('\n');
}
