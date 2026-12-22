import {prisma} from './prisma';
import {parseJSON} from './utils';

/** "My stores" list (Agent 26): every store the signed-in user owns or is
 * staff on (invited/active), enriched for the /dashboard picker. Never
 * returns raw theme/sections/settings/apps blobs — only display fields. */
import type {MyStore} from './my-stores-shared';

const hex=(v:any,f:string)=>/^#[0-9a-fA-F]{3,8}$/.test(String(v||''))?String(v):f;

export async function getMyStores(user:{id:string;email:string}):Promise<MyStore[]>{
 const stores=await prisma.store.findMany({
  where:{OR:[{ownerId:user.id},{staff:{some:{email:user.email,status:{in:['invited','active']}}}}]},
  orderBy:{updatedAt:'desc'},
  select:{id:true,ownerId:true,name:true,slug:true,category:true,description:true,status:true,plan:true,theme:true,createdAt:true,updatedAt:true,
   staff:{where:{email:user.email},select:{role:true,status:true},take:1},
   _count:{select:{products:true,orders:true,customers:true}}},
 });
 if(!stores.length)return[];
 const ids=stores.map(s=>s.id);
 const [rev,pending]=await Promise.all([
  prisma.order.groupBy({by:['storeId'],where:{storeId:{in:ids},status:{not:'cancelled'}},_sum:{total:true}}).catch(()=>[] as any[]),
  prisma.order.groupBy({by:['storeId'],where:{storeId:{in:ids},status:'pending'},_count:{_all:true}}).catch(()=>[] as any[]),
 ]);
 const revBy=new Map(rev.map((r:any)=>[r.storeId,Number(r._sum?.total||0)]));
 const pendBy=new Map(pending.map((r:any)=>[r.storeId,Number(r._count?._all||0)]));
 return stores.map(s=>{
  const t:any=parseJSON<any>(s.theme,{})||{};
  const mine=s.ownerId===user.id;
  return{id:s.id,name:s.name,slug:s.slug,category:s.category||'General',description:s.description||'',
   status:s.status||'active',plan:(s.plan||'free').toLowerCase(),role:mine?'owner':'staff',
   staffRole:mine?null:(s.staff[0]?.role||'staff'),
   themePreset:String(t.preset||'minimal'),accent:hex(t.accent,'#6d28d9'),currency:String(t.currency||'Rs'),
   products:s._count.products,orders:s._count.orders,pendingOrders:pendBy.get(s.id)||0,
   customers:s._count.customers,revenue:revBy.get(s.id)||0,
   createdAt:s.createdAt.toISOString(),updatedAt:s.updatedAt.toISOString(),
   dashboardUrl:`/dashboard/${s.slug}`,storefrontUrl:`/s/${s.slug}`};
 });
}


export {summarizeMyStores,filterMyStores} from './my-stores-shared';
export type {MyStore,MyStoresSummary,MyStoreQuery} from './my-stores-shared';
