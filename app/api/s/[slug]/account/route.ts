import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,verifyOtp,smtpConfigured} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {customerOtpPurpose,setCustomerSession,clearCustomerSession,getCustomerSession,publicCustomer} from '@/lib/customer-account';
import {listAddresses,syncDefaultAddress,logCustomerEvent} from '@/lib/customer-crm';
import {PAID_EXCLUDED} from '@/lib/customer-segments';
export const dynamic='force-dynamic';

async function storeOf(slug:string){
 const store=await prisma.store.findUnique({where:{slug}});
 return store&&store.status!=='suspended'?store:null;
}
async function accountPayload(store:any,customer:any){
 const where={storeId:store.id,OR:[{customerId:customer.id},{email:customer.email.toLowerCase()}]};
 // History list shows the latest 50, but the stat cards must be true totals
 // across all orders — count/aggregate separately instead of deriving from
 // the capped list (which silently under-reported past 50 orders).
 const [orders,orderCount,spentAgg,addresses]=await Promise.all([
  prisma.order.findMany({where,include:{items:true},orderBy:{createdAt:'desc'},take:50}),
  prisma.order.count({where}),
  prisma.order.aggregate({where:{...where,status:{notIn:[...PAID_EXCLUDED]}},_sum:{total:true}}),listAddresses(customer)]);
 return {customer:publicCustomer(customer),addresses,
  orders:orders.map(o=>({id:o.id,number:o.number,status:o.status,paymentMethod:o.paymentMethod,
   subtotal:o.subtotal,discount:o.discount,shipping:o.shipping,tax:o.tax,total:o.total,
   discountCode:o.discountCode,createdAt:o.createdAt,
   items:o.items.map(i=>({id:i.id,title:i.title,variant:i.variant,price:i.price,quantity:i.quantity}))})),
  stats:{orders:orderCount,
   spent:spentAgg._sum.total||0,
   points:customer.points}};
}

export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const customer=await getCustomerSession(store.id);
 if(!customer)return NextResponse.json({customer:null},{status:401});
 return NextResponse.json(await accountPayload(store,customer));
}

const Post=z.discriminatedUnion('action',[
 z.object({action:z.literal('request-otp'),email:z.string().email()}),
 z.object({action:z.literal('verify'),email:z.string().email(),code:z.string().regex(/^\d{6}$/),name:z.string().trim().max(80).optional()}),
 z.object({action:z.literal('logout')}),
 z.object({action:z.literal('address-add'),address:z.object({label:z.string().trim().max(40).optional().default('Home'),name:z.string().trim().max(120).optional().default(''),phone:z.string().trim().max(40).optional().default(''),line:z.string().trim().min(1).max(500),city:z.string().trim().max(120).optional().default(''),country:z.string().trim().max(80).optional().default(''),isDefault:z.boolean().optional().default(false)})}),
 z.object({action:z.literal('address-update'),addressId:z.string().max(64),address:z.object({label:z.string().trim().max(40).optional().default('Home'),name:z.string().trim().max(120).optional().default(''),phone:z.string().trim().max(40).optional().default(''),line:z.string().trim().min(1).max(500),city:z.string().trim().max(120).optional().default(''),country:z.string().trim().max(80).optional().default(''),isDefault:z.boolean().optional().default(false)})}),
 z.object({action:z.literal('address-delete'),addressId:z.string().max(64)}),
 z.object({action:z.literal('address-default'),addressId:z.string().max(64)}),
]);
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=Post.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid request.'},{status:400});
 if(p.data.action==='logout'){
  // Revoke server-side too: bump tokenVersion so the cookie dies everywhere,
  // not just in this browser (stateless JWT otherwise lives 30 days).
  const s=await getCustomerSession(store.id);
  if(s)await prisma.customer.update({where:{id:s.id},data:{tokenVersion:{increment:1}} as any}).catch(()=>{});
  await clearCustomerSession();return NextResponse.json({ok:true});}
 if(p.data.action.startsWith('address-')){
  const session=await getCustomerSession(store.id);
  if(!session)return NextResponse.json({error:'Sign in first.'},{status:401});
  const d:any=p.data;
  if(d.action==='address-add'||d.action==='address-update'){
   const count=await prisma.customerAddress.count({where:{customerId:session.id}});
   if(d.action==='address-add'&&count>=20)return NextResponse.json({error:'Maximum 20 addresses.'},{status:400});
   const data={...d.address,isDefault:d.address.isDefault||count===0};
   let row;
   if(d.action==='address-add')row=await prisma.customerAddress.create({data:{customerId:session.id,...data}});
   else{
    const existing=await prisma.customerAddress.findFirst({where:{id:d.addressId,customerId:session.id}});
    if(!existing)return NextResponse.json({error:'Address not found.'},{status:404});
    row=await prisma.customerAddress.update({where:{id:existing.id},data});
   }
   if(data.isDefault)await prisma.customerAddress.updateMany({where:{customerId:session.id,NOT:{id:row.id}},data:{isDefault:false}});
   await syncDefaultAddress(session.id);
   await logCustomerEvent(store.id,session.id,'address',`Address ${d.action==='address-add'?'added':'updated'} by customer: ${row.label}, ${row.city}`,session.email);
  }else{
   const existing=await prisma.customerAddress.findFirst({where:{id:d.addressId,customerId:session.id}});
   if(!existing)return NextResponse.json({error:'Address not found.'},{status:404});
   if(d.action==='address-delete'){
    await prisma.customerAddress.delete({where:{id:existing.id}});
    const next=await prisma.customerAddress.findFirst({where:{customerId:session.id},orderBy:{createdAt:'asc'}});
    if(next&&existing.isDefault)await prisma.customerAddress.update({where:{id:next.id},data:{isDefault:true}});
   }else{
    await prisma.customerAddress.updateMany({where:{customerId:session.id},data:{isDefault:false}});
    await prisma.customerAddress.update({where:{id:existing.id},data:{isDefault:true}});
   }
   await syncDefaultAddress(session.id);
  }
  const fresh=await prisma.customer.findUnique({where:{id:session.id}});
  return NextResponse.json(await accountPayload(store,fresh||session));
 }
 const email=(p.data as any).email.toLowerCase().trim();
 if(p.data.action==='request-otp'){
  // Same message either way; OTP doubles as registration, so any email may
  // receive one (rate-limited per store+email).
  if(process.env.NODE_ENV==='production'&&!smtpConfigured())
   return NextResponse.json({error:'Email is not configured, so a code cannot be sent. Try again later.'},{status:502});
  if(await sharedRateLimited(req,`cust-otp:${store.id}`,email,5,3600_000))
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.'});
  try{
   const r=await issueOtp(email,customerOtpPurpose(store.id));
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.',
    cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
  }catch{return NextResponse.json({error:'The code email could not be sent. Try again later.'},{status:502})}
 }
 // verify
 if(await sharedRateLimited(req,`cust-verify:${store.id}`,email,10,15*60_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 if(!await verifyOtp(email,customerOtpPurpose(store.id),(p.data as any).code))
  return NextResponse.json({error:'Wrong or expired code.'},{status:400});
 // Existing checkout customer keeps their record/orders; new email registers.
 const customer=await prisma.customer.upsert({
  where:{storeId_email:{storeId:store.id,email}},
  update:(p.data as any).name?{name:(p.data as any).name}:{},
  create:{storeId:store.id,email,name:(p.data as any).name||email.split('@')[0]}});
 if((customer as any).status==='blocked')
  return NextResponse.json({error:'This account is blocked by the store. Contact the store.'},{status:403});
 // Link past guest orders placed with this email so history is complete.
 await prisma.order.updateMany({where:{storeId:store.id,email,customerId:null},data:{customerId:customer.id}});
 await setCustomerSession(customer);
 return NextResponse.json(await accountPayload(store,customer));
}

const Patch=z.object({name:z.string().trim().min(1).max(80),phone:z.string().trim().max(30).default(''),
 address:z.string().trim().max(300).default(''),city:z.string().trim().max(80).default('')});
export async function PATCH(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const session=await getCustomerSession(store.id);
 if(!session)return NextResponse.json({error:'Sign in first.'},{status:401});
 const p=Patch.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Check your details.'},{status:400});
 const customer=await prisma.customer.update({where:{id:session.id},data:p.data});
 return NextResponse.json({customer:publicCustomer(customer)});
}
