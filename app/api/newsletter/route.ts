
import {NextResponse} from 'next/server';import {z} from 'zod';import {prisma} from '@/lib/prisma';import {rateLimit} from '@/lib/auth';
const S=z.object({email:z.string().email()});
export async function POST(req:Request){
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('newsletter:'+email,5,3600_000))return NextResponse.json({ok:true});
 const existing=await prisma.subscriber.findFirst({where:{storeId:null,email}});
 if(!existing)await prisma.subscriber.create({data:{email}});
 // Re-subscribing after an unsubscribe must reactivate the row (the store
 // subscribe route already does this via upsert); otherwise the homepage
 // form says "Subscribed" but campaigns keep skipping this address.
 else if(existing.status!=='subscribed')await prisma.subscriber.update({where:{id:existing.id},data:{status:'subscribed'}});
 return NextResponse.json({ok:true});
}
