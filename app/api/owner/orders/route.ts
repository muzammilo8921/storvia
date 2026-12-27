import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {csvCell} from '@/lib/sanitize';import {requireOwner,logActivity} from '@/lib/auth';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
const STATUSES=['pending','confirmed','shipped','delivered','cancelled'];
// Shared filter builder (also mirrored by app/owner/orders/page.tsx)
function ownerOrderWhere(sp:URLSearchParams){
 const where:any={};
 const status=sp.get('status')||'';if(STATUSES.includes(status))where.status=status;
 const store=sp.get('store')||'';if(store)where.store={slug:store};
 const q=(sp.get('q')||'').trim().slice(0,120);
 if(q)where.OR=[{number:{contains:q}},{name:{contains:q}},{email:{contains:q}},{phone:{contains:q}},{city:{contains:q}}];
 const days=Number(sp.get('days')||0);
 if([1,7,30,90].includes(days))where.createdAt={gte:new Date(Date.now()-days*86400_000)};
 return where;
}
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const sp=new URL(req.url).searchParams;const where=ownerOrderWhere(sp);
 const orders=await prisma.order.findMany({where,orderBy:{createdAt:'desc'},take:5000,
  include:{store:{select:{name:true,slug:true,owner:{select:{email:true}}}},items:true}});
 if(sp.get('format')==='csv'){
  const head=['number','date','store','store_slug','store_owner','customer','email','phone','city','status','payment','items','subtotal','discount','shipping','tax','total'];
  const rows=orders.map(o=>[o.number,o.createdAt.toISOString(),o.store.name,o.store.slug,o.store.owner.email,o.name,o.email,o.phone,o.city,o.status,o.paymentMethod,
   o.items.map(i=>`${i.title}${i.variant?' ('+i.variant+')':''} x${i.quantity}`).join('; '),o.subtotal,o.discount,o.shipping,o.tax,o.total].map(csvCell).join(','));
  return csvDownloadResponse([head.join(','),...rows].join('\n'), `storvia-orders-${new Date().toISOString().slice(0,10)}.csv`);
 }
 const live=orders.filter(o=>o.status!=='cancelled');
 return NextResponse.json({count:orders.length,gmv:live.reduce((a,o)=>a+o.total,0),
  orders:orders.map(o=>({id:o.id,number:o.number,store:o.store.name,storeSlug:o.store.slug,storeOwner:o.store.owner.email,
   customer:o.name,email:o.email,phone:o.phone,city:o.city,status:o.status,paymentMethod:o.paymentMethod,
   items:o.items.reduce((a,i)=>a+i.quantity,0),total:o.total,createdAt:o.createdAt}))});
}
const Patch=z.object({id:z.string().min(1).max(100),status:z.enum(['pending','confirmed','shipped','delivered','cancelled'])});
async function PATCHHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=Patch.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid order or status.'},{status:400});
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(owner);
 if(stale)return NextResponse.json({error:stale.error},{status:stale.status});
 const order=await prisma.order.findUnique({where:{id:p.data.id},select:{number:true,status:true,store:{select:{slug:true}}}});
 if(!order)return NextResponse.json({error:'Order not found.'},{status:404});
 // Money-terminal / seller-internal states are not owner-correctable
 // here: refunded/returned/partially_refunded/draft orders must not be
 // resurrected to pending/delivered by this select (stock, gift-card
 // and refund ledgers would no longer match the status).
 if(!STATUSES.includes(order.status))
  return NextResponse.json({error:`This order is ${order.status} and cannot change status here.`},{status:409});
 // CAS on the status read: a concurrent seller refund/cancel wins
 // instead of being overwritten by a stale owner select.
 const r=await prisma.order.updateMany({where:{id:p.data.id,status:order.status},data:{status:p.data.status}});
 if(!r.count)return NextResponse.json({error:'Order status changed just now. Reload and try again.'},{status:409});
 await logActivity(owner.email,'owner.order.status',`${order.number} @${order.store.slug}: ${order.status} -> ${p.data.status}`);
 return NextResponse.json({ok:true,number:order.number,status:p.data.status});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const PATCH=jsonRoute(PATCHHandler);
