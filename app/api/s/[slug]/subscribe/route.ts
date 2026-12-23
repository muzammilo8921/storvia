
import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';import {rateLimit} from '@/lib/auth';import {sendStoreTemplate} from '@/lib/email-templates';
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await prisma.store.findUnique({where:{slug}});
 if(!store||store.status==='suspended')return NextResponse.json({error:'Store not found'},{status:404});
 const p=z.object({email:z.string().email()}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('subscribe:'+slug+':'+email,5,3600_000))return NextResponse.json({ok:true});
 await prisma.subscriber.upsert({where:{storeId_email:{storeId:store.id,email}},update:{status:'subscribed'},create:{storeId:store.id,email}});
 sendStoreTemplate(store,'newsletter_welcome',email,{customer_name:email}).catch(()=>{});
 const owner=await prisma.user.findUnique({where:{id:store.ownerId},select:{email:true}});
 const conn=await (prisma as any).storeEmailConnection.findUnique({where:{storeId:store.id}}).catch(()=>null);
 let alerts:any={};try{alerts=JSON.parse(conn?.alerts||'{}')}catch{}
 if(owner&&alerts.newSubscriber!==false)sendStoreTemplate(store,'newsletter_alert',owner.email,{customer_name:email}).catch(()=>{});
 return NextResponse.json({ok:true});
}
