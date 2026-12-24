
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,smtpConfigured} from '@/lib/auth';
import {authRateLimited,sameOriginOk} from '@/lib/auth-guard';import {mailErrorCode,mailErrorDetail} from '@/lib/mailer';
const S=z.object({email:z.string().email(),purpose:z.enum(['verify','login'])});
export async function POST(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 // Fail loud for everyone alike when mail cannot be sent in production,
 // instead of claiming a code was sent (and without leaking existence).
 if(process.env.NODE_ENV==='production'&&!smtpConfigured())
  return NextResponse.json({error:'Email is not configured, so a code cannot be sent. Try again later.'},{status:502});
 const generic={ok:true,message:'If an account exists, a code will be sent.'};
 if(await authRateLimited(req,'otp:'+p.data.purpose,email,5,3600_000))return NextResponse.json(generic);
 const user=await prisma.user.findUnique({where:{email}});
 // No enumeration: always same message; only actually send when appropriate.
 // The 5/hour + 60s issuance cap inside issueOtp is the shared budget.
 if(user&&(p.data.purpose==='verify'? !user.emailVerifiedAt : !!user.emailVerifiedAt)){
   try{
     const r=await issueOtp(email,p.data.purpose);
     return NextResponse.json({...generic,cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
   }catch(e:any){return NextResponse.json({error:'The code email could not be sent. Try again later.',mailError:mailErrorCode(e),mailDetail:mailErrorDetail(e)},{status:502})}
 }
 return NextResponse.json(generic);
}
