import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';import {mailErrorCode} from '@/lib/mailer';
import {clearDeletedAccountBlocks} from '@/lib/abuse-guard';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
// Verify-before-save (Muzammil, Dec 24): a new user's name/password/account
// are NOT saved on the server until they enter the emailed code. This step
// only validates the input and emails a code; the pending signup exists
// solely as a temporary, expiring, hashed OTP row (10 min). The browser
// keeps name/password in memory and submits them with the code to
// /api/auth/verify, which creates the account only then.
const S=z.object({
 name:z.string().trim().min(2).max(80),
 email:z.string().trim().toLowerCase().email().max(254),
 password:z.string().min(8).refine(v=>new TextEncoder().encode(v).length<=72,'Password is too long (max 72 bytes).'),
 termsAccepted:z.literal(true,{errorMap:()=>({message:'Please accept the Terms to continue.'})}),
});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const body=await req.json().catch(()=>null);const p=S.safeParse(body);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check name, email and password (8+ chars).'},{status:400});
 const {email}=p.data; // name/password deliberately discarded here, never persisted
 // OWNER_EMAIL never goes through public signup (separate /owner-login
 // bootstrap); answer like an existing account, touch nothing.
 if(isOwnerEmail(email))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // No too-many-attempts block: repeat signup re-sends the same valid code (lib/auth).
 // Owner-deleted emails CAN sign up again (Muzammil, Dec 24 reversal):
 // clear any legacy blocklist rows so existing blocks are gone for good.
 // Best-effort — a cleanup failure must never block a signup.
 await clearDeletedAccountBlocks().catch(()=>{});
 const existing=await prisma.user.findUnique({where:{email}});
 if(existing&&isSuspended(existing as any))
  return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(existing&&existing.emailVerifiedAt)
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 if(!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 // NEVER delete a legacy unverified row here: this request is
 // unauthenticated, so anyone who knows an email could destroy that
 // account (and its cascaded data). The row is only replaced in
 // /api/auth/verify AFTER the emailed code proves inbox control —
 // verify-before-save is unchanged for new accounts (nothing is saved
 // here), and a legacy row simply waits untouched until then.
 try{
  const r=await issueOtp(email,'verify');
  return NextResponse.json({ok:true,email,pendingVerification:true,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
 }catch(e:any){
  // Nothing was saved, so a mail failure leaves no half-account behind.
  return NextResponse.json({error:'The verification email could not be sent. Try again in a minute.',mailError:mailErrorCode(e)},{status:502});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
