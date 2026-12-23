import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,verifyOtp,rateLimit,smtpConfigured} from '@/lib/auth';
import {customerOtpPurpose,setCustomerSession,clearCustomerSession,getCustomerSession,publicCustomer} from '@/lib/customer-account';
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
 const [orders,orderCount,spentAgg]=await Promise.all([
  prisma.order.findMany({where,include:{items:true},orderBy:{createdAt:'desc'},take:50}),
  prisma.order.count({where}),
  prisma.order.aggregate({where:{...where,status:{not:'cancelled'}},_sum:{total:true}})]);
 return {customer:publicCustomer(customer),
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
]);
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=Post.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid request.'},{status:400});
 if(p.data.action==='logout'){await clearCustomerSession();return NextResponse.json({ok:true});}
 const email=p.data.email.toLowerCase().trim();
 if(p.data.action==='request-otp'){
  // Same message either way; OTP doubles as registration, so any email may
  // receive one (rate-limited per store+email).
  if(process.env.NODE_ENV==='production'&&!smtpConfigured())
   return NextResponse.json({error:'Email is not configured, so a code cannot be sent. Try again later.'},{status:502});
  if(!rateLimit(`cust-otp:${store.id}:${email}`,5,3600_000))
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.'});
  try{
   const r=await issueOtp(email,customerOtpPurpose(store.id));
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.',
    cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
  }catch{return NextResponse.json({error:'The code email could not be sent. Try again later.'},{status:502})}
 }
 // verify
 if(!rateLimit(`cust-verify:${store.id}:${email}`,10,15*60_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 if(!await verifyOtp(email,customerOtpPurpose(store.id),p.data.code))
  return NextResponse.json({error:'Wrong or expired code.'},{status:400});
 // Existing checkout customer keeps their record/orders; new email registers.
 const customer=await prisma.customer.upsert({
  where:{storeId_email:{storeId:store.id,email}},
  update:p.data.name?{name:p.data.name}:{},
  create:{storeId:store.id,email,name:p.data.name||email.split('@')[0]}});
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
