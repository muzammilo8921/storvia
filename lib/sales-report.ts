// Sales reports CSV export: aggregated reports over real orders.
// Revenue = counted orders only (not cancelled/refunded/returned/refused —
// the one definition in lib/analytics-insights, shared with Analytics and
// the funnel). Pure builders take plain order rows, unit-testable w/o DB.
import {prisma} from '@/lib/prisma';
import {dayKey,promoGiven,giftRedeemed,type AnalyticsOrder} from '@/lib/store-analytics';
import {isCountedOrder,codSplit,refusalStats,topProductsDetailed,netOrderRevenue} from '@/lib/analytics-insights';

export const REPORT_TYPES=['summary','daily','products','customers','orders','payments','refusals'] as const;
export type ReportType=typeof REPORT_TYPES[number];
export const parseReportType=(v:string|null|undefined):ReportType=>
 (REPORT_TYPES as readonly string[]).includes(v||'')?v as ReportType:'summary';

// Excel-safe cell: quote everything, double quotes, and neutralise spreadsheet
// formula injection (=,+,-,@,tab,CR prefixes in text cells get a leading ').
export {csvCell} from '@/lib/sanitize';
import {csvCell} from '@/lib/sanitize';
const row=(cells:unknown[])=>cells.map(csvCell).join(',');
const money2=(n:number)=>Math.round(n*100)/100;
const live=isCountedOrder;
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);

export function buildSalesReport(type:ReportType,orders:AnalyticsOrder[],
 meta:{store:string;from:string;to:string;currency:string}):string{
 const ok=orders.filter(live),cancelled=orders.filter(o=>o.status==='cancelled').length;
 const revenue=sum(ok.map(o=>netOrderRevenue(o as any)));
 const head=[row(['Store',meta.store]),row(['Report',type]),
  row(['Period',`${meta.from} to ${meta.to}`]),row(['Currency',meta.currency]),
  row(['Generated',new Date().toISOString()]),''];
 if(type==='daily'){
  const byDay=new Map<string,AnalyticsOrder[]>();
  for(const o of ok){const k=dayKey(o.createdAt);
   byDay.set(k,[...(byDay.get(k)||[]),o]);}
  const lines=[row(['Date','Orders','Units','Subtotal','Discounts','Shipping','Tax','Revenue','Avg order value'])];
  for(const d of [...byDay.keys()].sort()){const os=byDay.get(d)!;
   const rev=sum(os.map(o=>netOrderRevenue(o as any)));
   lines.push(row([d,os.length,sum(os.flatMap(o=>o.items.map(i=>i.quantity))),
    money2(sum(os.map(o=>o.subtotal))),money2(sum(os.map(promoGiven))),
    money2(sum(os.map(o=>o.shipping))),money2(sum(os.map(o=>o.tax))),
    money2(rev),money2(os.length?rev/os.length:0)]));}
  lines.push(row(['TOTAL',ok.length,sum(ok.flatMap(o=>o.items.map(i=>i.quantity))),
   money2(sum(ok.map(o=>o.subtotal))),money2(sum(ok.map(promoGiven))),
   money2(sum(ok.map(o=>o.shipping))),money2(sum(ok.map(o=>o.tax))),
   money2(revenue),money2(ok.length?revenue/ok.length:0)]));
  return [...head,...lines].join('\r\n');}
 if(type==='products'){
  const lines=[row(['Product','Variant','Units sold','Orders','Revenue','Share of product revenue %','Avg price','Returned units (all variants)'])];
  for(const p of topProductsDetailed(orders,[],{limit:Number.MAX_SAFE_INTEGER}))
   for(const v of (p.variants.length?p.variants:[{variant:'',qty:p.qty,revenue:p.revenue}]))
    lines.push(row([p.title,v.variant,v.qty,p.orders,money2(v.revenue),
     money2(p.sharePct*(p.revenue?v.revenue/p.revenue:0)),
     money2(v.qty?v.revenue/v.qty:0),p.returnedQty]));
  return [...head,...lines].join('\r\n');}
 if(type==='payments'){
  const split=codSplit(orders);
  const lines=[row(['Payment','Orders (counted)','All orders','Revenue (booked)','Share %','Avg order value','Pending','Confirmed revenue','Collected revenue','Delivered','Returned/refused','Cancelled','Refusal rate % (of resolved)']),
   ...[split.cod,split.prepaid].map(x=>row([x.label,x.orders,x.allOrders,money2(x.revenue),
    money2(x.sharePct),money2(x.aov),x.pending,money2(x.confirmedRevenue),
    money2(x.collectedRevenue),x.delivered,x.returned,x.cancelled,
    x.refusalRate===null?'':money2(x.refusalRate)])),'',
   row(['By method','Orders','Revenue','Share %']),
   ...split.byMethod.map(m=>row([m.method,m.orders,money2(m.revenue),money2(m.sharePct)])),'',
   row(['Booked revenue (counted, incl. pending COD)',money2(split.bookedRevenue)]),
   row(['Confirmed revenue (confirmed/shipped/delivered)',money2(split.confirmedRevenue)]),
   row(['Collected revenue (paid or delivered)',money2(split.collectedRevenue)])];
  return [...head,...lines].join('\r\n');}
 if(type==='refusals'){
  const r=refusalStats(orders);
  const lines=[row(['Metric','Value']),
   row(['Returned/refused orders',r.returned]),row(['Delivered orders',r.delivered]),
   row(['In transit (shipped)',r.inTransit]),
   row(['Refusal rate % (returned / delivered+returned)',r.refusalRate===null?'':money2(r.refusalRate)]),
   row(['Return rate % (returned / all orders)',r.returnRate===null?'':money2(r.returnRate)]),
   row(['COD refusal rate %',r.codRefusalRate===null?'':money2(r.codRefusalRate)]),
   row(['Prepaid refusal rate %',r.prepaidRefusalRate===null?'':money2(r.prepaidRefusalRate)]),
   row(['Lost revenue (returned order totals)',money2(r.lostRevenue)]),'',
   row(['City','Delivered','Returned/refused','Refusal rate %']),
   ...r.byCity.map(c=>row([c.city,c.delivered,c.returned,c.refusalRate===null?'':money2(c.refusalRate)])),'',
   row(['Most returned product','Returned units','Orders','Value']),
   ...r.topProducts.map(p=>row([p.title,p.qty,p.orders,money2(p.value)]))];
  return [...head,...lines].join('\r\n');}
 if(type==='customers'){
  const m=new Map<string,{name:string;email:string;city:string;orders:number;spent:number;first:Date;last:Date}>();
  for(const o of ok){const k=o.email.toLowerCase();
   const e=m.get(k)||{name:o.name,email:o.email,city:o.city,orders:0,spent:0,first:o.createdAt,last:o.createdAt};
   e.orders++;e.spent+=netOrderRevenue(o as any);if(o.city)e.city=o.city;
   if(o.createdAt<e.first)e.first=o.createdAt;if(o.createdAt>e.last)e.last=o.createdAt;m.set(k,e);}
  const lines=[row(['Customer','Email','City','Orders','Total spent','Avg order value','First order','Last order'])];
  for(const e of [...m.values()].sort((a,b)=>b.spent-a.spent))
   lines.push(row([e.name,e.email,e.city,e.orders,money2(e.spent),
    money2(e.spent/e.orders),dayKey(e.first),dayKey(e.last)]));
  return [...head,...lines].join('\r\n');}
 if(type==='orders'){
  const lines=[row(['Order','Date','Customer','Email','City','Status','Payment','Payment status','Subtotal','Discount','Shipping','Tax','Total','Discount code','Items'])];
  for(const o of [...orders].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()))
   lines.push(row([o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
    o.paymentMethod,o.paymentStatus||'',money2(o.subtotal),money2(o.discount),money2(o.shipping),
    money2(o.tax),money2(o.total),o.discountCode,
    o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')]));
  return [...head,...lines].join('\r\n');}
 // summary: KPIs + status / payment / city breakdowns in one file
 const breakdown=(key:(o:AnalyticsOrder)=>string)=>{
  const m=new Map<string,{orders:number;revenue:number}>();
  for(const o of ok){const k=key(o)||'Unknown';
   const e=m.get(k)||{orders:0,revenue:0};e.orders++;e.revenue+=netOrderRevenue(o as any);m.set(k,e);}
  return [...m.entries()].sort((a,b)=>b[1].revenue-a[1].revenue);};
 const split=codSplit(orders),refusal=refusalStats(orders);
 const lines=[
  row(['Metric','Value']),
  row(['Revenue (counted: excl. cancelled/refunded/returned)',money2(revenue)]),
  row(['Confirmed revenue',money2(split.confirmedRevenue)]),
  row(['Collected revenue (paid or delivered)',money2(split.collectedRevenue)]),
  row(['COD revenue',money2(split.cod.revenue)]),
  row(['COD share %',money2(split.cod.sharePct)]),
  row(['Prepaid revenue',money2(split.prepaid.revenue)]),
  row(['Refusal rate % (returned / delivered+returned)',refusal.refusalRate===null?'':money2(refusal.refusalRate!)]),
  row(['Orders',ok.length]),row(['Cancelled orders',cancelled]),
  row(['Cancellation rate %',orders.length?money2(cancelled/orders.length*100):0]),
  row(['Avg order value',money2(ok.length?revenue/ok.length:0)]),
  row(['Units sold',sum(ok.flatMap(o=>o.items.map(i=>i.quantity)))]),
  row(['Buying customers',new Set(ok.map(o=>o.email.toLowerCase())).size]),
  row(['Subtotal',money2(sum(ok.map(o=>o.subtotal)))]),
  row(['Discounts given',money2(sum(ok.map(promoGiven)))]),
  row(['Gift cards redeemed',money2(sum(ok.map(giftRedeemed)))]),
  row(['Shipping collected',money2(sum(ok.map(o=>o.shipping)))]),
  row(['Tax collected',money2(sum(ok.map(o=>o.tax)))]),'',
  row(['By status','Orders','Revenue']),
  ...breakdown(o=>o.status).map(([k,e])=>row([k,e.orders,money2(e.revenue)])),'',
  row(['By payment method','Orders','Revenue']),
  ...breakdown(o=>o.paymentMethod).map(([k,e])=>row([k,e.orders,money2(e.revenue)])),'',
  row(['By city','Orders','Revenue']),
  ...breakdown(o=>o.city).map(([k,e])=>row([k,e.orders,money2(e.revenue)]))];
 return [...head,...lines].join('\r\n');
}

// Resolve ?range=7|30|90|all or explicit ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive).
export function parsePeriod(sp:URLSearchParams,now=new Date()){
 const valid=(s:string|null)=>s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))?s:null;
 const from=valid(sp.get('from')),to=valid(sp.get('to'));
 if(from||to){
  const start=from?new Date(`${from}T00:00:00`):new Date(0);
  const end=to?new Date(`${to}T23:59:59.999`):now;
  if(start>end)return null;
  return {start,end,label:`${from||'beginning'}_${to||dayKey(now)}`,
   fromLabel:from||'beginning',toLabel:to||dayKey(now)};}
 const range=sp.get('range');
 const days=range==='all'?null:([7,30,90].includes(Number(range))?Number(range):30);
 const start=days?new Date(now.getTime()-(days-1)*86400000):new Date(0);
 if(days)start.setHours(0,0,0,0);
 return {start,end:now,label:days?`last-${days}-days`:'all-time',
  fromLabel:days?dayKey(start):'beginning',toLabel:dayKey(now)};}

export async function salesReportCsv(store:{id:string;name:string},type:ReportType,
 period:NonNullable<ReturnType<typeof parsePeriod>>,currency:string){
 const orders=await prisma.order.findMany({
  where:{storeId:store.id,createdAt:{gte:period.start,lte:period.end}},
  orderBy:{createdAt:'desc'},include:{items:true}});
 // BOM so Excel opens UTF-8 (Urdu names etc.) correctly.
 return '\uFEFF'+buildSalesReport(type,orders as AnalyticsOrder[],
  {store:store.name,from:period.fromLabel,to:period.toLabel,currency});}
