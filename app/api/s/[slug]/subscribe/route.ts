
import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';import {rateLimit} from '@/lib/auth';
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await prisma.store.findUnique({where:{slug}});
 if(!store||store.status==='suspended')return NextResponse.json({error:'Store not found'},{status:404});
 const p=z.object({email:z.string().email()}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('subscribe:'+slug+':'+email,5,3600_000))return NextResponse.json({ok:true});
 await prisma.subscriber.upsert({where:{storeId_email:{storeId:store.id,email}},update:{status:'subscribed'},create:{storeId:store.id,email}});
 return NextResponse.json({ok:true});
}
