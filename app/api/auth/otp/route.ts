import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,mailReady} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended} from '@/lib/suspension';
import {genericCodeResponse,mailUnavailableResponse,codeSendCapped,logMailFailure} from '@/lib/auth-enumeration';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254),purpose:z.enum(['verify','login'])});
// Code resend / login-code request. Enumeration-safe: identical generic
// answer in every case (existing, missing, suspended, owner email);
// a code is only actually sent when appropriate, re-sending the SAME
// code while it is valid (10 min, lib/auth) with no too-many-attempts
// lockout message. Mail detail is server-log only.
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 // Fail loud for everyone alike when mail cannot be sent in production,
 // instead of claiming a code was sent (and without leaking existence).
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))return mailUnavailableResponse();
 if(await codeSendCapped(req,email))return genericCodeResponse(startedAt);
 // OWNER_EMAIL is exempt from public OTP entirely: owner codes are issued
 // only by /owner-login (password or bootstrap token proven), never to an
 // unauthenticated request. Same generic answer, nothing sent/deleted.
 if(isOwnerEmail(email))return genericCodeResponse(startedAt);
 const user=await prisma.user.findUnique({where:{email}});
 // Verify-before-save: a pending signup has NO user row yet, so a 'verify'
 // resend is appropriate when there is no verified account and signup is
 // open (owner-deleted emails may sign up again). A legacy unverified row
 // is NEVER deleted here (unauthenticated request); it is replaced only
 // in /api/auth/verify after the emailed code proves inbox control.
 let pendingSignup=false;
 if(p.data.purpose==='verify'&&(!user||!user.emailVerifiedAt)&&(user?.role!=='OWNER')){
   pendingSignup=(await isSignupOpen())&&!isSuspended(user as any);
 }
 if(!isSuspended(user as any)&&(pendingSignup||(user&&(p.data.purpose==='verify'? !user.emailVerifiedAt : !!user.emailVerifiedAt)))){
   try{
     const r=await issueOtp(email,p.data.purpose);
     return genericCodeResponse(startedAt,r.devOtp);
   }catch(e){
     logMailFailure('otp',e);
     return genericCodeResponse(startedAt);
   }
 }
 return genericCodeResponse(startedAt);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
