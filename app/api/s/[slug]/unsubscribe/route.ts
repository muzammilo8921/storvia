import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';import {rateLimit} from '@/lib/auth';
// Newsletter unsubscribe (agent 054): marks the store's Subscriber row
// status='unsubscribed' (kept for history; campaigns only send to
// status='subscribed'). Always returns ok so emails can't be probed.
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await prisma.store.findUnique({where:{slug}});
 if(!store||store.status==='suspended')return NextResponse.json({error:'Store not found'},{status:404});
 const p=z.object({email:z.string().email()}).safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('unsubscribe:'+slug+':'+email,5,3600_000))return NextResponse.json({ok:true});
 await prisma.subscriber.updateMany({where:{storeId:store.id,email},data:{status:'unsubscribed'}});
 return NextResponse.json({ok:true});
}
