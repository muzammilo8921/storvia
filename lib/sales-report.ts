// Sales reports CSV export: aggregated reports over real orders.
// Revenue = counted orders only at net revenue (the one definition in
// lib/analytics-insights, shared with Analytics, funnel and cohorts),
// grouped by currency — currencies are never summed together. Daily rows
// use store-timezone days (default Asia/Karachi). Pure builders take plain
// order rows, unit-testable w/o DB.
import {prisma} from '@/lib/prisma';
import {dayKey,promoGiven,giftRedeemed,type AnalyticsOrder} from '@/lib/store-analytics';
import {isCountedOrder,codSplit,refusalStats,topProductsDetailed,netOrderRevenue,
 primaryCurrency,revenueByCurrency,orderCurrency,inCurrency,normalizeTimezone,
 zonedDayStart,shiftDayKey} from '@/lib/analytics-insights';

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
 meta:{store:string;from:string;to:string;currency:string;timezone?:string}):string{
 const tz=normalizeTimezone(meta.timezone);
 const ok=orders.filter(live),cancelled=orders.filter(o=>o.status==='cancelled').length;
 const currency=primaryCurrency(ok,meta.currency);
 const byCurrency=revenueByCurrency(ok);
 const currencies=byCurrency.length?byCurrency.map(e=>e.currency):[currency];
 const head=[row(['Store',meta.store]),row(['Report',type]),
  row(['Period',`${meta.from} to ${meta.to}`]),row(['Timezone',tz]),
  row(['Currency (primary)',currency]),
  ...byCurrency.map(e=>row([`Revenue (${e.currency})`,money2(e.revenue),`${e.orders} counted orders`])),
  row(['Generated',new Date().toISOString()]),''];
 if(type==='daily'){
  const byDay=new Map<string,AnalyticsOrder[]>();
  for(const o of ok){const k=`${dayKey(o.createdAt,tz)}|${orderCurrency(o)}`;
   byDay.set(k,[...(byDay.get(k)||[]),o]);}
  const lines=[row(['Date','Currency','Orders','Units','Subtotal','Discounts','Shipping','Tax','Revenue','Avg order value'])];
  for(const k of [...byDay.keys()].sort()){const os=byDay.get(k)!;
   const [date,cur]=k.split('|');
   const rev=sum(os.map(o=>netOrderRevenue(o as any)));
   lines.push(row([date,cur,os.length,sum(os.flatMap(o=>o.items.map(i=>i.quantity))),
    money2(sum(os.map(o=>o.subtotal))),money2(sum(os.map(promoGiven))),
    money2(sum(os.map(o=>o.shipping))),money2(sum(os.map(o=>o.tax))),
    money2(rev),money2(os.length?rev/os.length:0)]));}
  for(const cur of currencies){const os=inCurrency(ok,cur);
   const rev=sum(os.map(o=>netOrderRevenue(o as any)));
   lines.push(row(['TOTAL',cur,os.length,sum(os.flatMap(o=>o.items.map(i=>i.quantity))),
    money2(sum(os.map(o=>o.subtotal))),money2(sum(os.map(promoGiven))),
    money2(sum(os.map(o=>o.shipping))),money2(sum(os.map(o=>o.tax))),
    money2(rev),money2(os.length?rev/os.length:0)]));}
  return [...head,...lines].join('\r\n');}
 if(type==='products'){
  const lines=[row(['Product','Variant','Currency','Units sold','Orders','Revenue','Share of product revenue %','Avg price','Returned units (all variants)'])];
  for(const cur of currencies)
   for(const p of topProductsDetailed(orders,[],{limit:Number.MAX_SAFE_INTEGER,currency:cur}))
    for(const v of (p.variants.length?p.variants:[{variant:'',qty:p.qty,revenue:p.revenue}]))
     lines.push(row([p.title,v.variant,cur,v.qty,p.orders,money2(v.revenue),
      money2(p.sharePct*(p.revenue?v.revenue/p.revenue:0)),
      money2(v.qty?v.revenue/v.qty:0),p.returnedQty]));
  return [...head,...lines].join('\r\n');}
 if(type==='payments'){
  const lines=[row(['Payment','Currency','Orders (counted)','All orders','Revenue (booked)','Share %','Avg order value','Pending','Confirmed revenue','Collected revenue','Delivered','Returned/refused','Cancelled','Refusal rate % (of resolved)'])];
  for(const cur of currencies){const split=codSplit(orders,{currency:cur});
   lines.push(...[split.cod,split.prepaid].map(x=>row([x.label,cur,x.orders,x.allOrders,money2(x.revenue),
     money2(x.sharePct),money2(x.aov),x.pending,money2(x.confirmedRevenue),
     money2(x.collectedRevenue),x.delivered,x.returned,x.cancelled,
     x.refusalRate===null?'':money2(x.refusalRate)])));}
  lines.push('',row(['By method','Currency','Orders','Revenue','Share %']));
  for(const cur of currencies)
   lines.push(...codSplit(orders,{currency:cur}).byMethod
    .filter(m=>m.currency===cur)
    .map(m=>row([m.method,cur,m.orders,money2(m.revenue),money2(m.sharePct)])));
  lines.push('');
  for(const cur of currencies){const split=codSplit(orders,{currency:cur});
   lines.push(row([`Booked revenue (${cur}, counted, incl. pending COD)`,money2(split.bookedRevenue)]),
    row([`Confirmed revenue (${cur}, confirmed/shipped/delivered)`,money2(split.confirmedRevenue)]),
    row([`Collected revenue (${cur}, paid or delivered)`,money2(split.collectedRevenue)]));}
  return [...head,...lines].join('\r\n');}
 if(type==='refusals'){
  const r=refusalStats(orders,{currency});
  const lines=[row(['Metric','Value']),
   row(['Returned/refused orders',r.returned]),row(['Delivered orders',r.delivered]),
   row(['In transit (shipped)',r.inTransit]),
   row(['Refusal rate % (returned / delivered+returned)',r.refusalRate===null?'':money2(r.refusalRate)]),
   row(['Return rate % (returned / all orders)',r.returnRate===null?'':money2(r.returnRate)]),
   row(['COD refusal rate %',r.codRefusalRate===null?'':money2(r.codRefusalRate)]),
   row(['Prepaid refusal rate %',r.prepaidRefusalRate===null?'':money2(r.prepaidRefusalRate)]),
   ...r.lostByCurrency.map(e=>row([`Lost revenue (${e.currency}, returned totals minus kept remainder)`,money2(e.lostRevenue)])),
   '',
   row(['City','Delivered','Returned/refused','Refusal rate %']),
   ...r.byCity.map(c=>row([c.city,c.delivered,c.returned,c.refusalRate===null?'':money2(c.refusalRate)])),'',
   row(['Most returned product','Currency','Returned units','Orders','Value']),
   ...currencies.flatMap(cur=>refusalStats(orders,{currency:cur}).topProducts
    .map(p=>row([p.title,cur,p.qty,p.orders,money2(p.value)])))];
  return [...head,...lines].join('\r\n');}
 if(type==='customers'){
  const m=new Map<string,{name:string;email:string;city:string;currency:string;orders:number;spent:number;first:Date;last:Date}>();
  for(const o of ok){const cur=orderCurrency(o),k=`${o.email.toLowerCase()}|${cur}`;
   const e=m.get(k)||{name:o.name,email:o.email,city:o.city,currency:cur,orders:0,spent:0,first:o.createdAt,last:o.createdAt};
   e.orders++;e.spent+=netOrderRevenue(o as any);if(o.city)e.city=o.city;
   if(o.createdAt<e.first)e.first=o.createdAt;if(o.createdAt>e.last)e.last=o.createdAt;m.set(k,e);}
  const lines=[row(['Customer','Email','City','Currency','Orders','Total spent','Avg order value','First order','Last order'])];
  for(const e of [...m.values()].sort((a,b)=>b.orders-a.orders||a.currency.localeCompare(b.currency)||b.spent-a.spent))
   lines.push(row([e.name,e.email,e.city,e.currency,e.orders,money2(e.spent),
    money2(e.spent/e.orders),dayKey(e.first,tz),dayKey(e.last,tz)]));
  return [...head,...lines].join('\r\n');}
 if(type==='orders'){
  const lines=[row(['Order','Date','Customer','Email','City','Status','Payment','Payment status','Currency','Subtotal','Discount','Shipping','Tax','Total','Discount code','Items'])];
  for(const o of [...orders].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()))
   lines.push(row([o.number,o.createdAt.toISOString(),o.name,o.email,o.city,o.status,
    o.paymentMethod,o.paymentStatus||'',orderCurrency(o),money2(o.subtotal),money2(o.discount),money2(o.shipping),
    money2(o.tax),money2(o.total),o.discountCode,
    o.items.map(i=>`${i.title}${i.variant?` (${i.variant})`:''} x${i.quantity}`).join('; ')]));
  return [...head,...lines].join('\r\n');}
 // summary: KPIs + status / payment / city breakdowns in one file
 const breakdown=(key:(o:AnalyticsOrder)=>string)=>{
  const m=new Map<string,{label:string;currency:string;orders:number;revenue:number}>();
  for(const o of ok){const k=key(o)||'Unknown',cur=orderCurrency(o);
   const e=m.get(`${k}|${cur}`)||{label:k,currency:cur,orders:0,revenue:0};
   e.orders++;e.revenue+=netOrderRevenue(o as any);m.set(`${k}|${cur}`,e);}
  return [...m.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||b.revenue-a.revenue);};
 const refusal=refusalStats(orders,{currency});
 const lines=[row(['Metric','Value'])];
 for(const cur of currencies){const os=inCurrency(ok,cur);
  const rev=sum(os.map(o=>netOrderRevenue(o as any)));
  const split=codSplit(orders,{currency:cur});
  lines.push(
   row([`Revenue (${cur}, counted net)`,money2(rev)]),
   row([`Confirmed revenue (${cur})`,money2(split.confirmedRevenue)]),
   row([`Collected revenue (${cur}, paid or delivered)`,money2(split.collectedRevenue)]),
   row([`COD revenue (${cur})`,money2(split.cod.revenue)]),
   row([`COD share % (${cur})`,money2(split.cod.sharePct)]),
   row([`Prepaid revenue (${cur})`,money2(split.prepaid.revenue)]),
   row([`Avg order value (${cur})`,money2(os.length?rev/os.length:0)]),
   row([`Subtotal (${cur})`,money2(sum(os.map(o=>o.subtotal)))]),
   row([`Discounts given (${cur})`,money2(sum(os.map(promoGiven)))]),
   row([`Gift cards redeemed (${cur})`,money2(sum(os.map(giftRedeemed)))]),
   row([`Shipping collected (${cur})`,money2(sum(os.map(o=>o.shipping)))]),
   row([`Tax collected (${cur})`,money2(sum(os.map(o=>o.tax)))]));}
 lines.push(
  row(['Refusal rate % (returned / delivered+returned)',refusal.refusalRate===null?'':money2(refusal.refusalRate)]),
  row(['Orders (counted)',ok.length]),row(['Cancelled orders',cancelled]),
  row(['Cancellation rate %',orders.length?money2(cancelled/orders.length*100):0]),
  row(['Units sold',sum(ok.flatMap(o=>o.items.map(i=>i.quantity)))]),
  row(['Buying customers',new Set(ok.map(o=>o.email.toLowerCase())).size]),'',
  row(['By status','Currency','Orders','Revenue']),
  ...breakdown(o=>o.status).map(e=>row([e.label,e.currency,e.orders,money2(e.revenue)])),'',
  row(['By payment method','Currency','Orders','Revenue']),
  ...breakdown(o=>o.paymentMethod).map(e=>row([e.label,e.currency,e.orders,money2(e.revenue)])),'',
  row(['By city','Currency','Orders','Revenue']),
  ...breakdown(o=>o.city).map(e=>row([e.label,e.currency,e.orders,money2(e.revenue)])));
 return [...head,...lines].join('\r\n');
}

// Resolve ?range=7|30|90|all or explicit ?from=YYYY-MM-DD&to=YYYY-MM-DD
// (inclusive), on store-timezone day boundaries.
export function parsePeriod(sp:URLSearchParams,now=new Date(),timezone?:string){
 const tz=normalizeTimezone(timezone);
 const valid=(s:string|null)=>s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))?s:null;
 const from=valid(sp.get('from')),to=valid(sp.get('to'));
 if(from||to){
  const start=from?zonedDayStart(from,tz):new Date(0);
  const end=to?new Date(zonedDayStart(shiftDayKey(to,1),tz).getTime()-1):now;
  if(start>end)return null;
  return {start,end,label:`${from||'beginning'}_${to||dayKey(now,tz)}`,
   fromLabel:from||'beginning',toLabel:to||dayKey(now,tz)};}
 const range=sp.get('range');
 const days=range==='all'?null:([7,30,90].includes(Number(range))?Number(range):30);
 const start=days?zonedDayStart(shiftDayKey(dayKey(now,tz),-(days-1)),tz):new Date(0);
 return {start,end:now,label:days?`last-${days}-days`:'all-time',
  fromLabel:days?dayKey(start,tz):'beginning',toLabel:dayKey(now,tz)};}

export async function salesReportCsv(store:{id:string;name:string},type:ReportType,
 period:NonNullable<ReturnType<typeof parsePeriod>>,currency:string,timezone?:string){
 const orders=await prisma.order.findMany({
  where:{storeId:store.id,createdAt:{gte:period.start,lte:period.end}},
  orderBy:{createdAt:'desc'},include:{items:true}});
 // BOM so Excel opens UTF-8 (Urdu names etc.) correctly.
 return '\uFEFF'+buildSalesReport(type,orders as AnalyticsOrder[],
  {store:store.name,from:period.fromLabel,to:period.toLabel,currency,timezone});}
