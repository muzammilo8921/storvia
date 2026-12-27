import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// B2B basics: company (wholesale) accounts + price lists. Owner/admin only
// (wholesale pricing is sensitive); staff use them read-only via the POS till.
// POST {action:'createCompany'|'updateCompany'|'deleteCompany'|
//       'createPriceList'|'updatePriceList'|'deletePriceList', ...}
// A price list = percentOff + optional fixed per-product prices (fixed wins).
// Deleting a list/company never deletes orders (FKs are SetNull).

async function ctxOr403(slug:string){
 const ctx=await requireStore(slug);
 if(!ctx||!isOwnerAdmin(ctx.role))return null;
 return ctx;
}

async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await ctxOr403(slug);
 if(!ctx)return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const sid=ctx.store.id;
 const [companies,priceLists,products,openNet]=await Promise.all([
  (prisma as any).company.findMany({where:{storeId:sid},include:{priceList:{select:{id:true,name:true}},_count:{select:{orders:true,customers:true}}},orderBy:{name:'asc'},take:5000}),
  (prisma as any).priceList.findMany({where:{storeId:sid},include:{items:{include:{product:{select:{id:true,title:true,price:true}}},take:500}},orderBy:{name:'asc'},take:1000}),
  prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true,price:true,status:true},orderBy:{title:'asc'},take:500}),
  prisma.order.findMany({where:{storeId:sid,paymentMethod:'b2b_net',paymentStatus:'pending'} as any,
   select:{id:true,number:true,total:true,createdAt:true,companyId:true} as any,orderBy:{createdAt:'asc'},take:5000}),
 ]);
 return NextResponse.json({data:{companies,priceLists,products,openNetOrders:openNet}});
}

const Company=z.object({name:z.string().min(1).max(120),email:z.string().max(254).optional().default(''),
 phone:z.string().max(30).optional().default(''),taxId:z.string().max(60).optional().default(''),
 paymentTermsDays:z.number().int().min(0).max(365).optional().default(0),
 priceListId:z.string().max(100).nullable().optional()});
const PriceList=z.object({name:z.string().min(1).max(120),
 percentOff:z.number().min(0).max(100).optional().default(0),
 items:z.array(z.object({productId:z.string().min(1).max(100),price:z.number().min(0).max(100000000)})).max(500).optional().default([])});
const Body=z.object({action:z.enum(['createCompany','updateCompany','deleteCompany','createPriceList','updatePriceList','deletePriceList']),
 id:z.string().max(100).optional()}).passthrough();

async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await ctxOr403(slug);
 if(!ctx)return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const raw=await readJsonCapped(req,1048576);
 const head=Body.safeParse(raw);
 if(!head.success)return NextResponse.json({error:'Invalid action.'},{status:400});
 const {action,id}=head.data,sid=ctx.store.id;
 const bad=(m:string,s=400)=>NextResponse.json({error:m},{status:s});

 // Every referenced price list / product must belong to this store.
 const ownList=async(listId?:string|null)=>{
  if(!listId)return null;
  const l=await (prisma as any).priceList.findFirst({where:{id:listId,storeId:sid},select:{id:true}});
  return l?l.id:undefined; // undefined = foreign/missing
 };
 const validItems=async(items:{productId:string,price:number}[])=>{
  const ids=[...new Set(items.map(i=>i.productId))];
  if(!ids.length)return [];
  const found=await prisma.product.findMany({where:{id:{in:ids},storeId:sid},select:{id:true}});
  if(found.length!==ids.length)return null;
  const seen=new Map<string,number>();for(const i of items)seen.set(i.productId,i.price);
  return [...seen].map(([productId,price])=>({productId,price}));
 };

 try{
  if(action==='createCompany'||action==='updateCompany'){
   const p=Company.safeParse(raw);if(!p.success)return bad('Check company details.');
   if(p.data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.data.email))return bad('Company email looks invalid.');
   const priceListId=await ownList(p.data.priceListId);
   if(priceListId===undefined)return bad('Price list not found in this store.',404);
   const data={name:p.data.name,email:p.data.email.toLowerCase(),phone:p.data.phone,taxId:p.data.taxId,
    paymentTermsDays:p.data.paymentTermsDays,priceListId:priceListId||null};
   if(action==='createCompany'){
    // Cap under lock: creates were unbounded while GET reads take:5000
    // (rows past the cap invisible + unbounded storage per store).
    const c=await prisma.$transaction(async(tx:any)=>{
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'b2b:'+sid}))`;
     if(await tx.company.count({where:{storeId:sid}})>=5000)
      throw Object.assign(new Error('cap'),{code:'B2B_CAP'});
     return tx.company.create({data:{storeId:sid,...data}});
    }).catch((e:any)=>{if(e?.code==='B2B_CAP')return null;throw e});
    if(!c)return bad('Company limit reached (5000). Delete one first.',409);
    await logActivity(ctx.user.email,'b2b.company.create',`${slug} ${c.name}`);
    return NextResponse.json({ok:true,data:c});
   }
   if(!id)return bad('Missing company id.');
   const r=await (prisma as any).company.updateMany({where:{id,storeId:sid},data});
   if(!r.count)return bad('Company not found.',404);
   return NextResponse.json({ok:true});
  }
  if(action==='deleteCompany'){
   if(!id)return bad('Missing company id.');
   const r=await (prisma as any).company.deleteMany({where:{id,storeId:sid}});
   if(!r.count)return bad('Company not found.',404);
   await logActivity(ctx.user.email,'b2b.company.delete',`${slug} ${id}`);
   return NextResponse.json({ok:true});
  }
  if(action==='createPriceList'||action==='updatePriceList'){
   const p=PriceList.safeParse(raw);if(!p.success)return bad('Check price list details.');
   const items=await validItems(p.data.items);
   if(!items)return bad('A product in the list is not in this store.',404);
   if(action==='createPriceList'){
    const list=await prisma.$transaction(async(tx:any)=>{
     await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'b2b:'+sid}))`;
     if(await tx.priceList.count({where:{storeId:sid}})>=1000)
      throw Object.assign(new Error('cap'),{code:'B2B_CAP'});
     return tx.priceList.create({data:{storeId:sid,name:p.data.name,
      percentOff:p.data.percentOff,items:{create:items}},include:{items:true}});
    }).catch((e:any)=>{if(e?.code==='B2B_CAP')return null;throw e});
    if(!list)return bad('Price list limit reached (1000). Delete one first.',409);
    await logActivity(ctx.user.email,'b2b.pricelist.create',`${slug} ${list.name}`);
    return NextResponse.json({ok:true,data:list});
   }
   if(!id)return bad('Missing price list id.');
   const existing=await (prisma as any).priceList.findFirst({where:{id,storeId:sid},select:{id:true}});
   if(!existing)return bad('Price list not found.',404);
   await prisma.$transaction(async(tx:any)=>{
    // Serialize item replacement per list: parallel updates interleaved
    // deleteMany/createMany into duplicate/mixed item sets.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'b2b-list:'+id}))`;
    const still=await tx.priceList.findFirst({where:{id,storeId:sid},select:{id:true}});
    if(!still)throw Object.assign(new Error('gone'),{code:'B2B_GONE'});
    await tx.priceList.update({where:{id},data:{name:p.data.name,percentOff:p.data.percentOff}});
    await tx.priceListItem.deleteMany({where:{priceListId:id}});
    if(items.length)await tx.priceListItem.createMany({data:items.map(i=>({priceListId:id,...i}))});
   });
   return NextResponse.json({ok:true});
  }
  // deletePriceList
  if(!id)return bad('Missing price list id.');
  const r=await (prisma as any).priceList.deleteMany({where:{id,storeId:sid}});
  if(!r.count)return bad('Price list not found.',404);
  await logActivity(ctx.user.email,'b2b.pricelist.delete',`${slug} ${id}`);
  return NextResponse.json({ok:true});
 }catch(e:any){if(e?.code==='B2B_GONE')return bad('Price list not found.',404);
  return bad('Could not save. Try again.',500);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
