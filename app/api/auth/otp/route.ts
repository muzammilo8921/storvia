
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,rateLimit} from '@/lib/auth';
const S=z.object({email:z.string().email(),purpose:z.enum(['verify','login'])});
export async function POST(req:Request){
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('otp:'+email+':'+p.data.purpose,5,3600_000))return NextResponse.json({ok:true,message:'If an account exists, a code was sent.'});
 const user=await prisma.user.findUnique({where:{email}});
 // No enumeration: always same message; only actually send when appropriate
 if(user&&(p.data.purpose==='verify'? !user.emailVerifiedAt : !!user.emailVerifiedAt)){
   const r=await issueOtp(email,p.data.purpose);
   return NextResponse.json({ok:true,message:'If an account exists, a code was sent.',cooldown:r.cooldown,...(r.cooldown?{}:{devOtp:r.devOtp})});
 }
 return NextResponse.json({ok:true,message:'If an account exists, a code was sent.'});
}
