import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,issueWhatsAppOtp,mailReady} from '@/lib/auth';
import {whatsappGatewayReady,isWhatsAppNotConfigured} from '@/lib/whatsapp-gateway';
import {normalizePhoneInput,whatsappOtpIdentity,isUndeliverableEmail} from '@/lib/whatsapp-otp-shared';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';
import {clearDeletedAccountBlocks} from '@/lib/abuse-guard';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended} from '@/lib/suspension';
import {genericCodeResponse,genericWhatsAppCodeResponse,whatsappUnavailableResponse,whatsappCodeSendCapped,mailUnavailableResponse,codeSendCapped,logMailFailure} from '@/lib/auth-enumeration';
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
 // dec31-next113: verification channel choice. Email stays required
 // for the email channel; on WhatsApp it is optional (receipts/
 // recovery) and the phone is verified instead, same OTP rules.
 channel:z.enum(['email','whatsapp']).optional().default('email'),
 email:z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
 phone:z.string().trim().max(24).optional(),
 country:z.string().trim().max(2).optional(),
 password:z.string().min(8).refine(v=>new TextEncoder().encode(v).length<=72,'Password is too long (max 72 bytes).'),
 termsAccepted:z.literal(true,{errorMap:()=>({message:'Please accept the Terms to continue.'})}),
});
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const body=await readJsonCapped(req,16384);const p=S.safeParse(body);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check name, email and password (8+ chars).'},{status:400});
 const {email}=p.data; // name/password deliberately discarded here, never persisted
 if(p.data.channel==='whatsapp')return whatsappSignup(req,p.data,startedAt);
 if(!email)return NextResponse.json({error:'Check name, email and password (8+ chars).'},{status:400});
 // Uniform for every email, before any account lookup: signups closed or
 // mail unusable in production is a platform state, not account state.
 if(!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))return mailUnavailableResponse();
 // next114: reserved/.invalid addresses (incl. a phone account's
 // wa.<digits>@phone.storvia.invalid) never get mail and never reveal
 // whether that phone account exists — same generic answer, no send.
 if(isUndeliverableEmail(email))return genericCodeResponse(startedAt);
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
 // next116: a phone-verified account carrying this email UNVERIFIED
 // (claimed at WhatsApp signup, possibly by someone else) must not
 // squat the address forever — inbox proof reclaims it in verify by
 // detaching it from the phone account (never deleting that account).
 if(existing&&(existing.emailVerifiedAt||existing.role==='OWNER'||isSuspended(existing as any)))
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
// WhatsApp signup step 1: identical verify-before-save + enumeration
// rules as email. No User row, no name/password persisted — only the
// temporary hashed OTP row keyed 'wa:<digits>'. Gateway missing is a
// platform state answered honestly (Roman + email fallback) before
// any account lookup, never a fake "code sent".
async function whatsappSignup(req:Request,data:any,startedAt:number){
 const phone=normalizePhoneInput(data.country,data.phone);
 if(!phone)return NextResponse.json({error:'WhatsApp number country code ke saath sahi likhein, maslan +92 300 1234567.'},{status:400});
 const email=String(data.email||'').trim().toLowerCase();
 // next115: any undeliverable/reserved given email, not only the
 // phone-only shape — it would be stored unverified and squat an
 // address that can never prove itself.
 if(email&&isUndeliverableEmail(email))
  return NextResponse.json({error:'Ye email istemal nahi ho sakta. Apna asli email likhein ya khali chhor dein.'},{status:400});
 if(!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 if(process.env.NODE_ENV==='production'&&!(await whatsappGatewayReady().catch(()=>false)))
  return whatsappUnavailableResponse();
 const identity=whatsappOtpIdentity(phone.digits);
 if(await whatsappCodeSendCapped(req,identity))return genericWhatsAppCodeResponse(startedAt);
 if(email&&isOwnerEmail(email))return genericWhatsAppCodeResponse(startedAt);
 await clearDeletedAccountBlocks().catch(()=>{});
 const byPhone=await prisma.user.findFirst({where:{phone:phone.digits} as any}).catch(()=>null);
 // next114: owner exclusion also here — an OWNER row carrying this
 // phone (phoneVerifiedAt or not) never gets a public WhatsApp code.
 if(byPhone&&((byPhone as any).phoneVerifiedAt||(byPhone as any).role==='OWNER'||isSuspended(byPhone as any)))
  return genericWhatsAppCodeResponse(startedAt);
 if(email){
  const byEmail=await prisma.user.findUnique({where:{email}});
  if(byEmail&&(byEmail.emailVerifiedAt||(byEmail as any).phoneVerifiedAt||(byEmail as any).role==='OWNER'||isSuspended(byEmail as any)))
   return genericWhatsAppCodeResponse(startedAt);
 }
 try{
  const r=await issueWhatsAppOtp(phone.digits,'verify');
  return genericWhatsAppCodeResponse(startedAt,r.devOtp);
 }catch(e){
  if(isWhatsAppNotConfigured(e))return whatsappUnavailableResponse();
  logMailFailure('signup-whatsapp',e);
  return genericWhatsAppCodeResponse(startedAt);
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
