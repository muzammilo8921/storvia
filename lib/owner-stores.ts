import {prisma} from '@/lib/prisma';
import {parseJSON} from '@/lib/utils';
import {panelSearchWordVariants} from '@/lib/text-fold';
export const STORE_PAGE_SIZE=25;
export type StoreFilters={q:string;status:string;plan:string;sort:string;page:number;view:string};
export function parseStoreFilters(sp:Record<string,string|string[]|undefined>):StoreFilters{
 const g=(k:string)=>{const v=sp[k];return (Array.isArray(v)?v[0]:v||'').trim()};
 const sort=['newest','oldest','name','revenue','orders'].includes(g('sort'))?g('sort'):'newest';
 return{q:g('q').slice(0,120),status:['active','suspended'].includes(g('status'))?g('status'):'',plan:g('plan').slice(0,60),sort,page:Math.max(1,parseInt(g('page'))||1),view:['live','trial'].includes(g('view'))?g('view'):''};
}
export function storeWhere(f:StoreFilters):any{
 const where:any={};
 if(f.status)where.status=f.status;
 if(f.plan)where.plan=f.plan;
 if(f.q)where.AND=panelSearchWordVariants(f.q).map(vs=>({OR:vs.flatMap(v=>[
  {name:{contains:v,mode:'insensitive'}},{slug:{contains:v,mode:'insensitive'}},
  {category:{contains:v,mode:'insensitive'}},
  {owner:{email:{contains:v,mode:'insensitive'}}},
  {owner:{name:{contains:v,mode:'insensitive'}}},
 ])})); // dec31-next119
 return where;
}
/** Revenue per store via DB aggregation — never loads every order row. */
export async function revenueByStore(ids?:string[]){
 const rows=await prisma.order.groupBy({by:['storeId'],where:{status:{not:'cancelled'},...(ids?{storeId:{in:ids}}:{})},_sum:{total:true},_count:{_all:true}});
 return new Map(rows.map(r=>[r.storeId,{revenue:r._sum.total||0,paidOrders:r._count._all}]));
}
export const fmtDate=(d:Date)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
export function themeSummary(raw:string){const t=parseJSON<any>(raw,{});return{preset:t.preset||'custom',primary:t.primary||'',accent:t.accent||'',currency:t.currency||'Rs'}}
export function appList(raw:string):string[]{const a=parseJSON<any>(raw,[]);if(!Array.isArray(a))return[];return a.map((x:any)=>typeof x==='string'?x:(typeof x?.id==='string'?x.id:typeof x?.name==='string'?x.name:'')).filter((x:any)=>typeof x==='string'&&x)}
export function storeQueryString(f:StoreFilters,page:number){const p=new URLSearchParams();if(f.q)p.set('q',f.q);if(f.status)p.set('status',f.status);if(f.plan)p.set('plan',f.plan);if(f.sort!=='newest')p.set('sort',f.sort);if(f.view)p.set('view',f.view);if(page>1)p.set('page',String(page));const s=p.toString();return s?`?${s}`:''}
