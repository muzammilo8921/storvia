// Analytics cohorts: monthly cohort retention + revenue/LTV.
// Pure aggregation over real DB rows. Only counted orders count (shared
// predicate in lib/analytics-insights), at net revenue, grouped by currency
// (scalar revenue/LTV is the primary currency only). Months are store-
// timezone months (owner view: Asia/Karachi default).
// Store view: customers grouped by month of first counted order;
//   a cell = % of that cohort who ordered again in cohort-month + offset.
// Owner view: sellers grouped by signup month; a cell = % who were active
//   that month (created a store or received a counted order), value =
//   net revenue earned by their stores that month.
import {prisma} from '@/lib/prisma';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {csvCell} from './sanitize';
import {isCountedOrder,netOrderRevenue,normalizeCurrencyCode,normalizeTimezone,
 zonedMonthIndex,DEFAULT_TIMEZONE,type CurrencyRevenue} from './analytics-insights';
import {storeAnalyticsSettings} from './store-analytics';

export type CohortEvent={actor:string;at:Date;value:number;currency?:string};
export type CohortCell={offset:number;active:number;retention:number|null;orders:number;revenue:number;cumulativeLtv:number};
export type CohortRow={cohort:string;label:string;size:number;totalRevenue:number;ltv:number;repeatRate:number;cells:CohortCell[]};
export type CohortReport={generatedAt:string;months:number;maxOffset:number;rows:CohortRow[];
 timezone:string;currency:string;byCurrency:CurrencyRevenue[];
 summary:{actors:number;cohorts:number;avgRetention:Record<string,number|null>;repeatRate:number;totalRevenue:number;avgLtv:number}};

export const clampMonths=(v:unknown)=>{const n=Number(v);return [6,12,18,24].includes(n)?n:12;};
const monthIdx=(d:Date,tz:string)=>zonedMonthIndex(d,tz);
const monthKey=(idx:number)=>`${Math.floor(idx/12)}-${String(idx%12+1).padStart(2,'0')}`;
const monthLabel=(idx:number)=>new Date(Math.floor(idx/12),idx%12,1)
 .toLocaleDateString(undefined,{month:'short',year:'numeric'});

/** events must include each actor's first event (it defines their cohort).
 *  seedActors optionally adds actors with no events (e.g. signups who never
 *  sold) so cohort size/retention denominators stay honest. */
export function computeCohorts(events:CohortEvent[],months=12,now=new Date(),
 seedActors:{actor:string;at:Date}[]=[],opts:{timezone?:string;currency?:string}={}):CohortReport{
 const tz=normalizeTimezone(opts.timezone);
 // Primary currency: preferred when present, else dominant by event count.
 const curCounts=new Map<string,number>();
 for(const e of events)if(e.value!==0||e.currency){
  const c=normalizeCurrencyCode(e.currency,opts.currency||'PKR');
  curCounts.set(c,(curCounts.get(c)||0)+1);}
 const pref=opts.currency?normalizeCurrencyCode(opts.currency):null;
 const currency=pref&&curCounts.has(pref)?pref
  :[...curCounts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]
   ||pref||'PKR';
 const nowIdx=monthIdx(now,tz),firstIdx=nowIdx-months+1;
 const cohortOf=new Map<string,number>();
 for(const s of seedActors){const i=monthIdx(s.at,tz);if(!cohortOf.has(s.actor))cohortOf.set(s.actor,i);}
 for(const e of events){const i=monthIdx(e.at,tz),cur=cohortOf.get(e.actor);
  if(cur===undefined||i<cur)cohortOf.set(e.actor,i);}
 type Agg={size:number;cells:Map<number,{actors:Set<string>;orders:number;revenue:number}>;
  actorsWithRepeat:Set<string>;totalRevenue:number};
 const byCohort=new Map<number,Agg>();
 const agg=(idx:number)=>{let a=byCohort.get(idx);
  if(!a){a={size:0,cells:new Map(),actorsWithRepeat:new Set(),totalRevenue:0};byCohort.set(idx,a);}return a;};
 for(const idx of cohortOf.values())if(idx>=firstIdx&&idx<=nowIdx)agg(idx).size++;
 const seenOffsets=new Map<string,Set<number>>();
 for(const e of events){
  const c=cohortOf.get(e.actor)!;if(c<firstIdx||c>nowIdx)continue;
  const off=monthIdx(e.at,tz)-c;if(off<0)continue;
  const a=agg(c);
  const value=normalizeCurrencyCode(e.currency,opts.currency||'PKR')===currency?e.value:0;
  a.totalRevenue+=value;
  let cell=a.cells.get(off);
  if(!cell){cell={actors:new Set(),orders:0,revenue:0};a.cells.set(off,cell);}
  cell.actors.add(e.actor);cell.orders++;cell.revenue+=value;
  const s=seenOffsets.get(e.actor)||new Set<number>();s.add(off);seenOffsets.set(e.actor,s);
  if(s.size>1)a.actorsWithRepeat.add(e.actor);
 }
 const rows:CohortRow[]=[];
 for(let idx=firstIdx;idx<=nowIdx;idx++){
  const a=byCohort.get(idx);if(!a||a.size===0)continue;
  const observable=nowIdx-idx;let cum=0;const cells:CohortCell[]=[];
  for(let off=0;off<months;off++){
   if(off>observable){cells.push({offset:off,active:0,retention:null,orders:0,revenue:0,cumulativeLtv:cum});continue;}
   const cell=a.cells.get(off);cum+=(cell?.revenue||0)/a.size;
   cells.push({offset:off,active:cell?.actors.size||0,
    retention:a.size?(cell?.actors.size||0)/a.size*100:0,
    orders:cell?.orders||0,revenue:cell?.revenue||0,cumulativeLtv:cum});
  }
  rows.push({cohort:monthKey(idx),label:monthLabel(idx),size:a.size,
   totalRevenue:a.totalRevenue,ltv:a.size?a.totalRevenue/a.size:0,
   repeatRate:a.size?a.actorsWithRepeat.size/a.size*100:0,cells});
 }
 // Pooled (size-weighted) retention: sum of active / sum of cohort sizes over
 // cohorts old enough to observe this offset. A plain mean of per-cohort %
 // would let a 1-actor cohort at 100% outweigh a 99-actor cohort at 0%.
 const avgAt=(off:number)=>{let active=0,base=0;
  for(const r of rows){const cell=r.cells[off];
   if(!cell||cell.retention===null)continue;active+=cell.active;base+=r.size;}
  return base?active/base*100:null;};
 const actors=rows.reduce((x,r)=>x+r.size,0);
 const totalRevenue=rows.reduce((x,r)=>x+r.totalRevenue,0);
 const byMap=new Map<string,{currency:string;orders:number;revenue:number}>();
 for(const e of events){
  const c=cohortOf.get(e.actor)!;if(c<firstIdx||c>nowIdx)continue;
  if(e.value===0&&!e.currency)continue; // store-created activity, not revenue
  const code=normalizeCurrencyCode(e.currency,opts.currency||'PKR');
  const x=byMap.get(code)||{currency:code,orders:0,revenue:0};
  x.orders++;x.revenue+=e.value;byMap.set(code,x);}
 const byCurrency=[...byMap.values()]
  .map(x=>({...x,aov:x.orders?x.revenue/x.orders:0}))
  .sort((a,b)=>b.orders-a.orders||a.currency.localeCompare(b.currency));
 return {generatedAt:now.toISOString(),months,maxOffset:months-1,rows,
  timezone:tz,currency,byCurrency,
  summary:{actors,cohorts:rows.length,
   avgRetention:{m0:avgAt(0),m1:avgAt(1),m2:avgAt(2),m3:avgAt(3),m6:avgAt(6),m12:avgAt(12)},
   repeatRate:actors?rows.reduce((x,r)=>x+r.repeatRate*r.size,0)/actors:0,
   totalRevenue,avgLtv:actors?totalRevenue/actors:0}};
}

/** Store customer cohorts. Fetches all orders (first counted order defines
 *  cohort, so no date filter — window applied in computeCohorts). */
export async function getStoreCustomerCohorts(storeId:string,monthsInput:unknown=12,
 opts:{timezone?:string;currency?:string}={}){
 const months=clampMonths(monthsInput);
 const settings=await storeAnalyticsSettings(storeId,opts);
 await ensureDashboardSchemaSafe('store-cohorts');
 const orders=await prisma.order.findMany({where:{storeId},
  select:{email:true,status:true,total:true,refundedMinor:true,currency:true,createdAt:true},
  orderBy:{createdAt:'asc'}})
  .catch(async()=>(await prisma.order.findMany({where:{storeId},
   select:{email:true,status:true,total:true,createdAt:true},
   orderBy:{createdAt:'asc'}}).catch(()=>[]))
   .map((o:any)=>({refundedMinor:0,currency:settings.currency,...o})));
 return computeCohorts(orders.filter(isCountedOrder).map(o=>({
  actor:o.email.toLowerCase().trim(),at:o.createdAt,
  value:netOrderRevenue(o),currency:o.currency})),months,new Date(),[],settings);
}

/** Owner seller cohorts: signup month = cohort; activity = store created or
 *  counted order received in one of their stores; value = its net revenue. */
export async function getPlatformSellerCohorts(monthsInput:unknown=12,
 opts:{timezone?:string;currency?:string}={}){
 const months=clampMonths(monthsInput);
 await ensureDashboardSchemaSafe('platform-cohorts');
 const [users,stores,orders]=await Promise.all([
  prisma.user.findMany({select:{id:true,createdAt:true}}).catch(()=>[]),
  prisma.store.findMany({select:{id:true,ownerId:true,createdAt:true}}).catch(()=>[]),
  prisma.order.findMany({
   select:{storeId:true,status:true,total:true,refundedMinor:true,currency:true,createdAt:true}})
   .catch(async()=>(await prisma.order.findMany({
    select:{storeId:true,status:true,total:true,createdAt:true}}).catch(()=>[]))
    .map((o:any)=>({refundedMinor:0,currency:'PKR',...o}))),
 ]);
 const ownerOf=new Map(stores.map(s=>[s.id,s.ownerId]));
 const events:CohortEvent[]=[
  ...stores.map(s=>({actor:s.ownerId,at:s.createdAt,value:0})),
  ...orders.filter(isCountedOrder).flatMap(o=>{const owner=ownerOf.get(o.storeId);
   return owner?[{actor:owner,at:o.createdAt,value:netOrderRevenue(o),currency:o.currency}]:[];}),
 ];
 return computeCohorts(events,months,new Date(),
  users.map(u=>({actor:u.id,at:u.createdAt})),
  {timezone:opts.timezone||DEFAULT_TIMEZONE,currency:opts.currency});
}

export function cohortsCsv(report:CohortReport){
 const head=['Cohort','Size',`Total revenue (${report.currency})`,
  `LTV per actor (${report.currency})`,'Repeat %',
  ...Array.from({length:report.months},(_,i)=>`M${i} retention %`),
  ...Array.from({length:report.months},(_,i)=>`M${i} revenue (${report.currency})`)];
 const rows=report.rows.map(r=>[r.cohort,r.size,r.totalRevenue.toFixed(2),r.ltv.toFixed(2),
  r.repeatRate.toFixed(1),
  ...r.cells.map(c=>c.retention===null?'':c.retention.toFixed(1)),
  ...r.cells.map(c=>c.revenue.toFixed(2))].map(csvCell).join(','));
 const meta=[['Timezone',report.timezone],['Currency (primary)',report.currency],'',
  ['Currency','Orders (counted)','Revenue'],
  ...report.byCurrency.map(e=>[e.currency,e.orders,e.revenue.toFixed(2)]),''];
 return [...meta.map(r=>Array.isArray(r)?r.map(csvCell).join(','):r),
  head.map(csvCell).join(','),...rows].join('\n');
}
