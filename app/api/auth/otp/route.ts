
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,mailReady} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';import {mailErrorCode} from '@/lib/mailer';
import {isSignupOpen} from '@/lib/owner-settings';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({email:z.string().email(),purpose:z.enum(['verify','login'])});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 // Fail loud for everyone alike when mail cannot be sent in production,
 // instead of claiming a code was sent (and without leaking existence).
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))
  return NextResponse.json({error:'Email is not configured, so a code cannot be sent. Try again later.'},{status:502});
 const generic={ok:true,message:'If an account exists, a code will be sent.'};
 // OWNER_EMAIL is exempt from public OTP entirely: owner codes are issued
 // only by /owner-login (password or bootstrap token proven), never to an
 // unauthenticated request. Same generic answer, nothing sent/deleted.
 if(isOwnerEmail(email))return NextResponse.json(generic);
 // No issuance cap/block: same code re-sent while valid, 30s anti-bomb gap in lib/auth.
 const user=await prisma.user.findUnique({where:{email}});
 // Verify-before-save: a pending signup has NO user row yet, so a 'verify'
 // resend is appropriate when there is no verified account, signup is open
 // (owner-deleted emails may sign up again). A legacy unverified row is
 // NEVER deleted here (unauthenticated request — anyone knowing the email
 // could destroy the account); it is replaced only in /api/auth/verify
 // after the emailed code proves inbox control.
 // No enumeration: always same message; only actually send when appropriate.
 // issueOtp re-sends the same code while valid; new code only after expiry.
 let pendingSignup=false;
 if(p.data.purpose==='verify'&&(!user||!user.emailVerifiedAt)&&(user?.role!=='OWNER')){
   pendingSignup=(await isSignupOpen())&&!isSuspended(user as any);
 }
 if(!isSuspended(user as any)&&(pendingSignup||(user&&(p.data.purpose==='verify'? !user.emailVerifiedAt : !!user.emailVerifiedAt)))){
   try{
     const r=await issueOtp(email,p.data.purpose);
     return NextResponse.json({...generic,cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
   }catch(e:any){return NextResponse.json({error:'The code email could not be sent. Try again later.',mailError:mailErrorCode(e)},{status:502})}
 }
 return NextResponse.json(generic);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
