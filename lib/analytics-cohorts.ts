// Analytics cohorts (agent 72): monthly cohort retention + revenue/LTV.
// Pure aggregation over real DB rows. Cancelled orders never count.
// Store view: customers grouped by month of first (non-cancelled) order;
//   a cell = % of that cohort who ordered again in cohort-month + offset.
// Owner view: sellers grouped by signup month; a cell = % who were active
//   that month (created a store or received a non-cancelled order), value =
//   revenue earned by their stores that month.
import {prisma} from '@/lib/prisma';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {csvCell} from './sanitize';

export type CohortEvent={actor:string;at:Date;value:number};
export type CohortCell={offset:number;active:number;retention:number|null;orders:number;revenue:number;cumulativeLtv:number};
export type CohortRow={cohort:string;label:string;size:number;totalRevenue:number;ltv:number;repeatRate:number;cells:CohortCell[]};
export type CohortReport={generatedAt:string;months:number;maxOffset:number;rows:CohortRow[];
 summary:{actors:number;cohorts:number;avgRetention:Record<string,number|null>;repeatRate:number;totalRevenue:number;avgLtv:number}};

export const clampMonths=(v:unknown)=>{const n=Number(v);return [6,12,18,24].includes(n)?n:12;};
const monthIdx=(d:Date)=>d.getFullYear()*12+d.getMonth();
const monthKey=(idx:number)=>`${Math.floor(idx/12)}-${String(idx%12+1).padStart(2,'0')}`;
const monthLabel=(idx:number)=>new Date(Math.floor(idx/12),idx%12,1)
 .toLocaleDateString(undefined,{month:'short',year:'numeric'});

/** events must include each actor's first event (it defines their cohort).
 *  seedActors optionally adds actors with no events (e.g. signups who never
 *  sold) so cohort size/retention denominators stay honest. */
export function computeCohorts(events:CohortEvent[],months=12,now=new Date(),
 seedActors:{actor:string;at:Date}[]=[]):CohortReport{
 const nowIdx=monthIdx(now),firstIdx=nowIdx-months+1;
 const cohortOf=new Map<string,number>();
 for(const s of seedActors){const i=monthIdx(s.at);if(!cohortOf.has(s.actor))cohortOf.set(s.actor,i);}
 for(const e of events){const i=monthIdx(e.at),cur=cohortOf.get(e.actor);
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
  const off=monthIdx(e.at)-c;if(off<0)continue;
  const a=agg(c);a.totalRevenue+=e.value;
  let cell=a.cells.get(off);
  if(!cell){cell={actors:new Set(),orders:0,revenue:0};a.cells.set(off,cell);}
  cell.actors.add(e.actor);cell.orders++;cell.revenue+=e.value;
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
 return {generatedAt:now.toISOString(),months,maxOffset:months-1,rows,
  summary:{actors,cohorts:rows.length,
   avgRetention:{m0:avgAt(0),m1:avgAt(1),m2:avgAt(2),m3:avgAt(3),m6:avgAt(6),m12:avgAt(12)},
   repeatRate:actors?rows.reduce((x,r)=>x+r.repeatRate*r.size,0)/actors:0,
   totalRevenue,avgLtv:actors?totalRevenue/actors:0}};
}

/** Store customer cohorts. Fetches all non-cancelled orders (first order
 *  defines cohort, so no date filter — window applied in computeCohorts). */
export async function getStoreCustomerCohorts(storeId:string,monthsInput:unknown=12){
 const months=clampMonths(monthsInput);
 await ensureDashboardSchemaSafe('store-cohorts');
 const orders=await prisma.order.findMany({where:{storeId,status:{not:'cancelled'}},
  select:{email:true,total:true,createdAt:true},orderBy:{createdAt:'asc'}}).catch(()=>[]);
 return computeCohorts(orders.map(o=>({actor:o.email.toLowerCase().trim(),at:o.createdAt,value:o.total})),months);
}

/** Owner seller cohorts: signup month = cohort; activity = store created or
 *  order received in one of their stores; value = that order's total. */
export async function getPlatformSellerCohorts(monthsInput:unknown=12){
 const months=clampMonths(monthsInput);
 await ensureDashboardSchemaSafe('platform-cohorts');
 const [users,stores,orders]=await Promise.all([
  prisma.user.findMany({select:{id:true,createdAt:true}}).catch(()=>[]),
  prisma.store.findMany({select:{id:true,ownerId:true,createdAt:true}}).catch(()=>[]),
  prisma.order.findMany({where:{status:{not:'cancelled'}},
   select:{storeId:true,total:true,createdAt:true}}).catch(()=>[]),
 ]);
 const ownerOf=new Map(stores.map(s=>[s.id,s.ownerId]));
 const events:CohortEvent[]=[
  ...stores.map(s=>({actor:s.ownerId,at:s.createdAt,value:0})),
  ...orders.flatMap(o=>{const owner=ownerOf.get(o.storeId);
   return owner?[{actor:owner,at:o.createdAt,value:o.total}]:[];}),
 ];
 return computeCohorts(events,months,new Date(),
  users.map(u=>({actor:u.id,at:u.createdAt})));
}

export function cohortsCsv(report:CohortReport){
 const head=['Cohort','Size','Total revenue','LTV per actor','Repeat %',
  ...Array.from({length:report.months},(_,i)=>`M${i} retention %`),
  ...Array.from({length:report.months},(_,i)=>`M${i} revenue`)];
 const rows=report.rows.map(r=>[r.cohort,r.size,r.totalRevenue.toFixed(2),r.ltv.toFixed(2),
  r.repeatRate.toFixed(1),
  ...r.cells.map(c=>c.retention===null?'':c.retention.toFixed(1)),
  ...r.cells.map(c=>c.revenue.toFixed(2))].map(csvCell).join(','));
 return [head.map(csvCell).join(','),...rows].join('\n');
}
