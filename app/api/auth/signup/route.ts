import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,mailReady} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';
import {clearDeletedAccountBlocks} from '@/lib/abuse-guard';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended} from '@/lib/suspension';
import {genericCodeResponse,mailUnavailableResponse,codeSendCapped,logMailFailure} from '@/lib/auth-enumeration';
import {jsonRoute} from '@/lib/api-error';
// Verify-before-save (Muzammil, Dec 24): a new user's name/password/account
// are NOT saved on the server until they enter the emailed code. This step
// only validates the input and emails a code; the pending signup exists
// solely as a temporary, expiring, hashed OTP row (10 min). The browser
// keeps name/password in memory and submits them with the code to
// /api/auth/verify, which creates the account only then.
//
// Enumeration-safe: the answer is identical for a new email, an existing
// verified account, a suspended account and the owner email — a code is
// only actually sent when the email can really register. No "account
// already exists", no suspended reveal, no mail-provider detail, and no
// too-many-attempts lockout (same code re-sent for 10 min, lib/auth).
const S=z.object({
 name:z.string().trim().min(2).max(80),
 email:z.string().trim().toLowerCase().email().max(254),
 password:z.string().min(8).refine(v=>new TextEncoder().encode(v).length<=72,'Password is too long (max 72 bytes).'),
 termsAccepted:z.literal(true,{errorMap:()=>({message:'Please accept the Terms to continue.'})}),
});
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const body=await readJsonCapped(req,16384);const p=S.safeParse(body);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check name, email and password (8+ chars).'},{status:400});
 const {email}=p.data; // name/password deliberately discarded here, never persisted
 // Uniform for every email, before any account lookup: signups closed or
 // mail unusable in production is a platform state, not account state.
 if(!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))return mailUnavailableResponse();
 // Silent IP+email cap: generic answer, simply no mail (no lockout text).
 if(await codeSendCapped(req,email))return genericCodeResponse(startedAt);
 // OWNER_EMAIL never goes through public signup (separate /owner-login
 // bootstrap); same generic answer, touch nothing.
 if(isOwnerEmail(email))return genericCodeResponse(startedAt);
 // Owner-deleted emails CAN sign up again (Muzammil, Dec 24 reversal):
 // clear any legacy blocklist rows so existing blocks are gone for good.
 // Best-effort — a cleanup failure must never block a signup.
 await clearDeletedAccountBlocks().catch(()=>{});
 const existing=await prisma.user.findUnique({where:{email}});
 // Existing verified or suspended account: no code, same generic answer
 // (suspension is only revealed after credential/code proof at login).
 if(existing&&(existing.emailVerifiedAt||isSuspended(existing as any)))
  return genericCodeResponse(startedAt);
 // NEVER delete a legacy unverified row here: this request is
 // unauthenticated, so anyone who knows an email could destroy that
 // account (and its cascaded data). The row is only replaced in
 // /api/auth/verify AFTER the emailed code proves inbox control.
 try{
  const r=await issueOtp(email,'verify');
  return genericCodeResponse(startedAt,r.devOtp);
 }catch(e){
  // Nothing was saved, so a mail failure leaves no half-account behind.
  // Detail to the server log only; public answer stays generic (a
  // mail-error response here would reveal the email can register).
  // Resend re-sends the same code once mail works (lib/auth restores
  // the send slot on failure).
  logMailFailure('signup',e);
  return genericCodeResponse(startedAt);
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
