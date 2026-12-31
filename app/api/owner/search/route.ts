import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireOwner} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
import {isPhoneOnlyEmail,maskPhone} from '@/lib/whatsapp-otp-shared'; // dec31-next117
import {panelSearchWordVariants} from '@/lib/text-fold'; // dec31-next119
export const dynamic='force-dynamic';
// Cmd-K platform search: stores, users, orders, products (owner only).
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const q=(new URL(req.url).searchParams.get('q')||'').trim().slice(0,80);
 if(q.length<2)return NextResponse.json({results:[]});
 // dec31-next119: any-order words, case-insensitive, phone/order
 // spellings — same matcher as the panel lists behind this search.
 const groups=panelSearchWordVariants(q);
 const anyOf=(fields:string[])=>({AND:groups.map(vs=>({OR:vs.flatMap(v=>
  fields.map(f=>({[f]:{contains:v,mode:'insensitive'}})))}))});
 const [stores,users,orders,products]=await Promise.all([
  prisma.store.findMany({where:anyOf(['name','slug']) as any,take:6,select:{id:true,name:true,slug:true,plan:true,status:true}}),
  // dec31-next117: reserved phone-only address must not match the
  // email leg (searching phone digits confirmed the full number)
  // nor display (it embeds the full phone; users API masks it).
  prisma.user.findMany({where:{AND:groups.map(vs=>({OR:vs.flatMap(v=>[
   {name:{contains:v,mode:'insensitive'}},
   {AND:[{email:{contains:v,mode:'insensitive'}},{NOT:{email:{endsWith:'@phone.storvia.invalid'}}}]},
  ])}))} as any,take:6,select:{id:true,name:true,email:true,phone:true,role:true} as any}),
  prisma.order.findMany({where:anyOf(['number','name','email','phone']) as any,take:6,orderBy:{createdAt:'desc'},select:{id:true,number:true,status:true,total:true,store:{select:{name:true}}}}),
  prisma.product.findMany({where:anyOf(['title','sku','slug']) as any,take:6,select:{id:true,title:true,status:true,store:{select:{name:true,slug:true}}}}),
 ]);
 const results=[
  ...stores.map(s=>({kind:'Store',label:s.name,sub:`/s/${s.slug} · ${s.plan} · ${s.status}`,href:`/owner/stores/${s.id}`})),
  ...(users as any[]).map(u=>{const shown=isPhoneOnlyEmail(u.email)?(u.phone?maskPhone(u.phone):''):u.email;
   return{kind:'User',label:u.name||shown,sub:`${shown} · ${u.role}`,href:'/owner/users'}}),
  ...orders.map(o=>({kind:'Order',label:o.number,sub:`${o.store.name} · ${o.status} · Rs ${o.total}`,href:`/owner/orders?q=${encodeURIComponent(o.number)}`})),
  ...products.map(p=>({kind:'Product',label:p.title,sub:`${p.store.name} · ${p.status}`,href:`/owner/products?q=${encodeURIComponent(p.title)}`})),
 ];
 return NextResponse.json({results});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
