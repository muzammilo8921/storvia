// Store analytics (agent 70): pure aggregation over real DB rows + one fetch helper.
// Revenue excludes cancelled/refunded/returned orders everywhere.
import {prisma} from '@/lib/prisma';
import {csvCell} from './sanitize';

export type RangeKey='7'|'30'|'90'|'all';
export const RANGES:{key:RangeKey;label:string;days:number|null}[]=[
 {key:'7',label:'7 days',days:7},{key:'30',label:'30 days',days:30},
 {key:'90',label:'90 days',days:90},{key:'all',label:'All time',days:null}];
export const parseRange=(v:string|null|undefined):RangeKey=>
 (RANGES.some(r=>r.key===v)?v:'30') as RangeKey;

export type AnalyticsOrder={id:string;number:string;name:string;email:string;city:string;
 status:string;paymentMethod:string;subtotal:number;discount:number;shipping:number;
 tax:number;total:number;discountCode:string;createdAt:Date;
 items:{title:string;variant:string;price:number;quantity:number}[]};

const DAY=86400000;
export const dayKey=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const live=(o:AnalyticsOrder)=>!['cancelled','refunded','returned'].includes(o.status);
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
export const pctChange=(cur:number,prev:number)=>prev===0?(cur===0?0:null):((cur-prev)/prev)*100;

function totals(orders:AnalyticsOrder[]){
 const ok=orders.filter(live);
 const revenue=sum(ok.map(o=>o.total));
 return {revenue,orders:ok.length,allOrders:orders.length,
  cancelled:orders.filter(o=>o.status==='cancelled').length,
  aov:ok.length?revenue/ok.length:0,
  units:sum(ok.flatMap(o=>o.items.map(i=>i.quantity))),
  discounts:sum(ok.map(o=>o.discount)),shipping:sum(ok.map(o=>o.shipping)),
  tax:sum(ok.map(o=>o.tax)),subtotal:sum(ok.map(o=>o.subtotal)),
  customers:new Set(ok.map(o=>o.email.toLowerCase())).size};
}

function breakdown(orders:AnalyticsOrder[],key:(o:AnalyticsOrder)=>string){
 const m=new Map<string,{label:string;orders:number;revenue:number}>();
 for(const o of orders.filter(live)){const k=key(o)||'—';
  const e=m.get(k)||{label:k,orders:0,revenue:0};e.orders++;e.revenue+=o.total;m.set(k,e);}
 return [...m.values()].sort((a,b)=>b.revenue-a.revenue);
}

export function computeAnalytics(all:AnalyticsOrder[],range:RangeKey,now=new Date()){
 const days=RANGES.find(r=>r.key===range)!.days;
 const start=days?new Date(now.getTime()-(days-1)*DAY):null;
 if(start)start.setHours(0,0,0,0);
 const cur=start?all.filter(o=>o.createdAt>=start):all;
 const prev=start?all.filter(o=>o.createdAt<start&&o.createdAt>=new Date(start.getTime()-days!*DAY)):[];
 const t=totals(cur),p=totals(prev);
 // daily series (capped: all-time buckets by day but max ~120 points via step)
 const spanDays=days??Math.max(1,Math.ceil((now.getTime()-(all.at(-1)?.createdAt.getTime()??now.getTime()))/DAY)+1);
 const step=Math.max(1,Math.ceil(spanDays/90));
 const series:{date:string;revenue:number;orders:number}[]=[];
 const byDay=new Map<string,{revenue:number;orders:number}>();
 for(const o of cur.filter(live)){const k=dayKey(o.createdAt);
  const e=byDay.get(k)||{revenue:0,orders:0};e.revenue+=o.total;e.orders++;byDay.set(k,e);}
 for(let i=spanDays-1;i>=0;i-=step){const d=new Date(now.getTime()-i*DAY);
  let revenue=0,orders=0;
  for(let j=0;j<step;j++){const e=byDay.get(dayKey(new Date(d.getTime()+j*DAY)));
   if(e){revenue+=e.revenue;orders+=e.orders;}}
  series.push({date:dayKey(d),revenue,orders});}
 // top products / customers
 const prod=new Map<string,{title:string;qty:number;revenue:number;orders:Set<string>}>();
 for(const o of cur.filter(live))for(const i of o.items){
  const e=prod.get(i.title)||{title:i.title,qty:0,revenue:0,orders:new Set()};
  e.qty+=i.quantity;e.revenue+=i.price*i.quantity;e.orders.add(o.id);prod.set(i.title,e);}
 const topProducts=[...prod.values()].map(e=>({title:e.title,qty:e.qty,revenue:e.revenue,orders:e.orders.size}))
  .sort((a,b)=>b.revenue-a.revenue).slice(0,10);
 const cust=new Map<string,{name:string;email:string;orders:number;spent:number;last:Date}>();
 for(const o of cur.filter(live)){const k=o.email.toLowerCase();
  const e=cust.get(k)||{name:o.name,email:o.email,orders:0,spent:0,last:o.createdAt};
  e.orders++;e.spent+=o.total;if(o.createdAt>e.last)e.last=o.createdAt;cust.set(k,e);}
 const topCustomers=[...cust.values()].sort((a,b)=>b.spent-a.spent).slice(0,10);
 const repeat=[...cust.values()].filter(c=>c.orders>1).length;
 const weekday=Array.from({length:7},(_,i)=>({day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i],revenue:0,orders:0}));
 const hour=Array.from({length:24},(_,i)=>({hour:i,orders:0,revenue:0}));
 for(const o of cur.filter(live)){const w=weekday[o.createdAt.getDay()];w.revenue+=o.total;w.orders++;
  const h=hour[o.createdAt.getHours()];h.orders++;h.revenue+=o.total;}
 return {range,days,totals:t,previous:p,
  change:{revenue:pctChange(t.revenue,p.revenue),orders:pctChange(t.orders,p.orders),
   aov:pctChange(t.aov,p.aov),units:pctChange(t.units,p.units),customers:pctChange(t.customers,p.customers)},
  series,topProducts,topCustomers,
  repeatRate:cust.size?repeat/cust.size*100:0,repeatCustomers:repeat,
  cancelRate:t.allOrders?t.cancelled/t.allOrders*100:0,
  byStatus:breakdown(cur,o=>o.status), // note: cancelled excluded from revenue rows below
  statusCounts:Object.entries(cur.reduce<Record<string,number>>((m,o)=>{m[o.status]=(m[o.status]||0)+1;return m;},{}))
   .map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count),
  byPayment:breakdown(cur,o=>o.paymentMethod),
  byCity:breakdown(cur,o=>o.city||'Unknown').slice(0,8),
  byDiscount:breakdown(cur.filter(o=>o.discountCode),o=>o.discountCode).slice(0,8),
  weekday,hour,ordersInRange:cur};
}

export async function getStoreAnalytics(storeId:string,range:RangeKey){
 const days=RANGES.find(r=>r.key===range)!.days;
 const since=days?new Date(Date.now()-(days*2)*DAY):undefined; // current + previous period
 const [orders,products,customers,subscribers,reviews,abandoned,lowStock]=await Promise.all([
  prisma.order.findMany({where:{storeId,...(since?{createdAt:{gte:since}}:{})},
   orderBy:{createdAt:'desc'},include:{items:true}}),
  prisma.product.count({where:{storeId}}),
  prisma.customer.count({where:{storeId,...(since?{createdAt:{gte:new Date(Date.now()-days!*DAY)}}:{})}}),
  prisma.subscriber.count({where:{storeId}}),
  prisma.review.aggregate({where:{storeId},_avg:{rating:true},_count:true}).catch(()=>null),
  prisma.abandonedCart.findMany({where:{storeId},select:{total:true,recovered:true}}).catch(()=>[]),
  prisma.product.count({where:{storeId,status:'active',stock:{lte:5}}}).catch(()=>0),
 ]);
 const a=computeAnalytics(orders as AnalyticsOrder[],range);
 return {...a,extra:{products,newCustomers:customers,subscribers,
  reviewAvg:reviews?._avg?.rating??null,reviewCount:reviews?._count??0,lowStock,
  abandonedCount:abandoned.length,abandonedValue:sum(abandoned.filter(x=>!x.recovered).map(x=>x.total)),
  recoveredCount:abandoned.filter(x=>x.recovered).length}};
}

export function ordersCsv(orders:AnalyticsOrder[]){
 const head=['Order','Date','Customer','Email','City','Status','Payment','Subtotal','Discount','Shipping','Tax','Total','Discount code','Items'];
 const rows=orders.map(o=>[o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
  o.paymentMethod,o.subtotal,o.discount,o.shipping,o.tax,o.total,o.discountCode,
  o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')].map(csvCell).join(','));
 return [head.map(csvCell).join(','),...rows].join('\n');
}
