import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,mailReady} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSuspended} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254)});
// Password reset step 1: email a 6-digit code (OtpCode purpose 'reset',
// 10-min expiry, same code on resend, 30s anti-bomb gap — see lib/auth).
// No account enumeration: identical response whether or not the account
// exists; a code is only actually sent to a verified account.
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email;
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))
  return NextResponse.json({error:'Email is not configured, so a reset code cannot be sent. Try again later.'},{status:502});
 const generic={ok:true,message:'If an account exists for that email, a reset code will be sent.'};
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt||isSuspended(user as any))return NextResponse.json(generic);
 try{
  const r=await issueOtp(email,'reset');
  return NextResponse.json({...generic,cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
 }catch{
  return NextResponse.json({error:'Reset email could not be sent. Try again in a minute.'},{status:502});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
