import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,mailReady} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSuspended} from '@/lib/suspension';
import {genericCodeResponse,mailUnavailableResponse,codeSendCapped,logMailFailure} from '@/lib/auth-enumeration';
import {jsonRoute} from '@/lib/api-error';
import {isUndeliverableEmail} from '@/lib/whatsapp-otp-shared';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254)});
// Password reset step 1: email a 6-digit code (OtpCode purpose 'reset',
// 10-min expiry, same code on resend, 30s anti-bomb gap — see lib/auth).
// No account enumeration: identical response whether or not the account
// exists (same fields/cooldown either way); a code is only actually sent
// to a verified, non-suspended account. Mail failure detail is logged
// server-side only, and the silent IP+email cap never produces a
// too-many-attempts lockout message.
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));
 if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email;
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))return mailUnavailableResponse();
 if(isUndeliverableEmail(email))return genericCodeResponse(startedAt); // next114: phone-only/reserved, reset stays email-only
 if(await codeSendCapped(req,email))return genericCodeResponse(startedAt);
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt||isSuspended(user as any))return genericCodeResponse(startedAt);
 try{
  const r=await issueOtp(email,'reset');
  return genericCodeResponse(startedAt,r.devOtp);
 }catch(e){
  logMailFailure('forgot-password',e);
  return genericCodeResponse(startedAt);
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
