import {prisma} from './prisma';
import {parseJSON} from './utils';
import {liveStaffRole} from './staff-roles';

/** "My stores" list (Agent 26): every store the signed-in user owns or is
 * staff on (invited/active), enriched for the /dashboard picker. Never
 * returns raw theme/sections/settings/apps blobs — only display fields. */
import type {MyStore} from './my-stores-shared';

const hex=(v:any,f:string)=>/^#[0-9a-fA-F]{3,8}$/.test(String(v||''))?String(v):f;

export async function getMyStores(user:{id:string;email:string;emailVerifiedAt?:unknown}):Promise<MyStore[]>{
 // dec31-next115: staff invites belong to a verified email only — an
 // unverified email claimed at WhatsApp signup must not list (counts/
 // revenue included) stores that invited that address. Impossible
 // sentinel keeps the query shape; owner rows match by id as before.
 const staffEmail=user.emailVerifiedAt?user.email:'\u0000unverified';
 const rows=await prisma.store.findMany({
  where:{OR:[{ownerId:user.id},{staff:{some:{email:staffEmail,status:{in:['invited','active']}}}}]},
  orderBy:{updatedAt:'desc'},
  select:{id:true,ownerId:true,name:true,slug:true,category:true,description:true,status:true,plan:true,theme:true,createdAt:true,updatedAt:true,
   staff:{where:{email:staffEmail},select:{role:true,status:true,inviteExpiresAt:true,suspendedAt:true},take:1},
   _count:{select:{products:true,orders:true,customers:true}}},
 });
 // An expired pending invite grants nothing (lib/auth requireStore marks
 // it 'expired' on first access) — it must not even list the store here,
 // where counts/revenue would leak to someone no longer invited.
 // dec29-next73: same for suspendedAt/corrupt-role rows (requireStore
 // denies them since next72; this list keyed on status alone).
 const stores=rows.filter(s=>s.ownerId===user.id||!!liveStaffRole(s.staff[0] as any));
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
   status:s.status||'unknown',plan:(s.plan||'free').toLowerCase(),role:mine?'owner':'staff',
   staffRole:mine?null:liveStaffRole(s.staff[0] as any),
   themePreset:String(t.preset||'minimal'),accent:hex(t.accent,'#6d28d9'),currency:String(t.currency||'Rs'),
   products:s._count.products,orders:s._count.orders,pendingOrders:pendBy.get(s.id)||0,
   customers:s._count.customers,revenue:revBy.get(s.id)||0,
   createdAt:s.createdAt.toISOString(),updatedAt:s.updatedAt.toISOString(),
   dashboardUrl:`/dashboard/${s.slug}`,storefrontUrl:`/s/${s.slug}`};
 });
}


export {summarizeMyStores,filterMyStores} from './my-stores-shared';
export type {MyStore,MyStoresSummary,MyStoreQuery} from './my-stores-shared';
