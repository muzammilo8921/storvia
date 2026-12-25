import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireOwner} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// Cmd-K platform search: stores, users, orders, products (owner only).
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const q=(new URL(req.url).searchParams.get('q')||'').trim().slice(0,80);
 if(q.length<2)return NextResponse.json({results:[]});
 const [stores,users,orders,products]=await Promise.all([
  prisma.store.findMany({where:{OR:[{name:{contains:q}},{slug:{contains:q}}]},take:6,select:{id:true,name:true,slug:true,plan:true,status:true}}),
  prisma.user.findMany({where:{OR:[{name:{contains:q}},{email:{contains:q}}]},take:6,select:{id:true,name:true,email:true,role:true}}),
  prisma.order.findMany({where:{OR:[{number:{contains:q}},{name:{contains:q}},{email:{contains:q}}]},take:6,orderBy:{createdAt:'desc'},select:{id:true,number:true,status:true,total:true,store:{select:{name:true}}}}),
  prisma.product.findMany({where:{title:{contains:q}},take:6,select:{id:true,title:true,status:true,store:{select:{name:true,slug:true}}}}),
 ]);
 const results=[
  ...stores.map(s=>({kind:'Store',label:s.name,sub:`/s/${s.slug} · ${s.plan} · ${s.status}`,href:`/owner/stores/${s.id}`})),
  ...users.map(u=>({kind:'User',label:u.name||u.email,sub:`${u.email} · ${u.role}`,href:'/owner/users'})),
  ...orders.map(o=>({kind:'Order',label:o.number,sub:`${o.store.name} · ${o.status} · Rs ${o.total}`,href:`/owner/orders?q=${encodeURIComponent(o.number)}`})),
  ...products.map(p=>({kind:'Product',label:p.title,sub:`${p.store.name} · ${p.status}`,href:`/owner/products?q=${encodeURIComponent(p.title)}`})),
 ];
 return NextResponse.json({results});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
