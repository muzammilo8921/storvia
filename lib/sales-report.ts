// Sales reports CSV export (agent 73): aggregated reports over real orders.
// Revenue excludes cancelled orders (matches Analytics/Overview). Pure builders
// take plain order rows so they are unit-testable without the DB.
import {prisma} from '@/lib/prisma';
import {dayKey,type AnalyticsOrder} from '@/lib/store-analytics';

export const REPORT_TYPES=['summary','daily','products','customers','orders'] as const;
export type ReportType=typeof REPORT_TYPES[number];
export const parseReportType=(v:string|null|undefined):ReportType=>
 (REPORT_TYPES as readonly string[]).includes(v||'')?v as ReportType:'summary';

// Excel-safe cell: quote everything, double quotes, and neutralise spreadsheet
// formula injection (=,+,-,@,tab,CR prefixes in text cells get a leading ').
export {csvCell} from '@/lib/sanitize';
import {csvCell} from '@/lib/sanitize';
const row=(cells:unknown[])=>cells.map(csvCell).join(',');
const money2=(n:number)=>Math.round(n*100)/100;
const live=(o:AnalyticsOrder)=>o.status!=='cancelled';
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);

export function buildSalesReport(type:ReportType,orders:AnalyticsOrder[],
 meta:{store:string;from:string;to:string;currency:string}):string{
 const ok=orders.filter(live),cancelled=orders.length-ok.length;
 const revenue=sum(ok.map(o=>o.total));
 const head=[row(['Store',meta.store]),row(['Report',type]),
  row(['Period',`${meta.from} to ${meta.to}`]),row(['Currency',meta.currency]),
  row(['Generated',new Date().toISOString()]),''];
 if(type==='daily'){
  const byDay=new Map<string,AnalyticsOrder[]>();
  for(const o of ok){const k=dayKey(o.createdAt);
   byDay.set(k,[...(byDay.get(k)||[]),o]);}
  const lines=[row(['Date','Orders','Units','Subtotal','Discounts','Shipping','Tax','Revenue','Avg order value'])];
  for(const d of [...byDay.keys()].sort()){const os=byDay.get(d)!;
   const rev=sum(os.map(o=>o.total));
   lines.push(row([d,os.length,sum(os.flatMap(o=>o.items.map(i=>i.quantity))),
    money2(sum(os.map(o=>o.subtotal))),money2(sum(os.map(o=>o.discount))),
    money2(sum(os.map(o=>o.shipping))),money2(sum(os.map(o=>o.tax))),
    money2(rev),money2(os.length?rev/os.length:0)]));}
  lines.push(row(['TOTAL',ok.length,sum(ok.flatMap(o=>o.items.map(i=>i.quantity))),
   money2(sum(ok.map(o=>o.subtotal))),money2(sum(ok.map(o=>o.discount))),
   money2(sum(ok.map(o=>o.shipping))),money2(sum(ok.map(o=>o.tax))),
   money2(revenue),money2(ok.length?revenue/ok.length:0)]));
  return [...head,...lines].join('\r\n');}
 if(type==='products'){
  const m=new Map<string,{title:string;variant:string;qty:number;revenue:number;orders:Set<string>}>();
  for(const o of ok)for(const i of o.items){const k=`${i.title}\u0000${i.variant}`;
   const e=m.get(k)||{title:i.title,variant:i.variant,qty:0,revenue:0,orders:new Set<string>()};
   e.qty+=i.quantity;e.revenue+=i.price*i.quantity;e.orders.add(o.id);m.set(k,e);}
  const lines=[row(['Product','Variant','Units sold','Orders','Revenue','Share of revenue %'])];
  for(const e of [...m.values()].sort((a,b)=>b.revenue-a.revenue))
   lines.push(row([e.title,e.variant,e.qty,e.orders.size,money2(e.revenue),
    revenue?money2(e.revenue/revenue*100):0]));
  return [...head,...lines].join('\r\n');}
 if(type==='customers'){
  const m=new Map<string,{name:string;email:string;city:string;orders:number;spent:number;first:Date;last:Date}>();
  for(const o of ok){const k=o.email.toLowerCase();
   const e=m.get(k)||{name:o.name,email:o.email,city:o.city,orders:0,spent:0,first:o.createdAt,last:o.createdAt};
   e.orders++;e.spent+=o.total;if(o.city)e.city=o.city;
   if(o.createdAt<e.first)e.first=o.createdAt;if(o.createdAt>e.last)e.last=o.createdAt;m.set(k,e);}
  const lines=[row(['Customer','Email','City','Orders','Total spent','Avg order value','First order','Last order'])];
  for(const e of [...m.values()].sort((a,b)=>b.spent-a.spent))
   lines.push(row([e.name,e.email,e.city,e.orders,money2(e.spent),
    money2(e.spent/e.orders),dayKey(e.first),dayKey(e.last)]));
  return [...head,...lines].join('\r\n');}
 if(type==='orders'){
  const lines=[row(['Order','Date','Customer','Email','City','Status','Payment','Subtotal','Discount','Shipping','Tax','Total','Discount code','Items'])];
  for(const o of [...orders].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()))
   lines.push(row([o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
    o.paymentMethod,money2(o.subtotal),money2(o.discount),money2(o.shipping),
    money2(o.tax),money2(o.total),o.discountCode,
    o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')]));
  return [...head,...lines].join('\r\n');}
 // summary: KPIs + status / payment / city breakdowns in one file
 const breakdown=(key:(o:AnalyticsOrder)=>string)=>{
  const m=new Map<string,{orders:number;revenue:number}>();
  for(const o of ok){const k=key(o)||'Unknown';
   const e=m.get(k)||{orders:0,revenue:0};e.orders++;e.revenue+=o.total;m.set(k,e);}
  return [...m.entries()].sort((a,b)=>b[1].revenue-a[1].revenue);};
 const lines=[
  row(['Metric','Value']),
  row(['Revenue (excl. cancelled)',money2(revenue)]),
  row(['Orders',ok.length]),row(['Cancelled orders',cancelled]),
  row(['Cancellation rate %',orders.length?money2(cancelled/orders.length*100):0]),
  row(['Avg order value',money2(ok.length?revenue/ok.length:0)]),
  row(['Units sold',sum(ok.flatMap(o=>o.items.map(i=>i.quantity)))]),
  row(['Buying customers',new Set(ok.map(o=>o.email.toLowerCase())).size]),
  row(['Subtotal',money2(sum(ok.map(o=>o.subtotal)))]),
  row(['Discounts given',money2(sum(ok.map(o=>o.discount)))]),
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
