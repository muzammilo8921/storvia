import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,rateLimit} from '@/lib/auth';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254)});
// Password reset step 1: email a 6-digit code (OtpCode purpose 'reset',
// 10-min expiry, 60s resend cooldown, max 5 verify attempts — see lib/auth).
// No account enumeration: identical response whether or not the account
// exists; a code is only actually sent to a verified account.
export async function POST(req:Request){
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email;
 const generic={ok:true,message:'If an account exists for that email, a reset code was sent.'};
 if(!rateLimit('forgot:'+email,5,3600_000))return NextResponse.json(generic);
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt)return NextResponse.json(generic);
 try{
  const r=await issueOtp(email,'reset');
  return NextResponse.json({...generic,cooldown:r.cooldown,...(r.cooldown?{}:{devOtp:r.devOtp})});
 }catch{
  return NextResponse.json({error:'Reset email could not be sent. Try again in a minute.'},{status:502});
 }
}
