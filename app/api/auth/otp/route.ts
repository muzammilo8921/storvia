import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,issueWhatsAppOtp,mailReady} from '@/lib/auth';
import {whatsappGatewayReady,isWhatsAppNotConfigured} from '@/lib/whatsapp-gateway';
import {normalizePhoneInput,whatsappOtpIdentity,isUndeliverableEmail} from '@/lib/whatsapp-otp-shared';
import {sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';
import {isOwnerEmail} from '@/lib/owner-role';
import {isSuspended} from '@/lib/suspension';
import {genericCodeResponse,genericWhatsAppCodeResponse,whatsappUnavailableResponse,whatsappCodeSendCapped,mailUnavailableResponse,codeSendCapped,logMailFailure} from '@/lib/auth-enumeration';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({channel:z.enum(['email','whatsapp']).optional().default('email'),
 email:z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
 phone:z.string().trim().max(24).optional(),country:z.string().trim().max(2).optional(),
 purpose:z.enum(['verify','login'])});
// Code resend / login-code request. Enumeration-safe: identical generic
// answer in every case (existing, missing, suspended, owner email);
// a code is only actually sent when appropriate, re-sending the SAME
// code while it is valid (10 min, lib/auth) with no too-many-attempts
// lockout message. Mail detail is server-log only.
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Invalid email.'},{status:400});
 if(p.data.channel==='whatsapp')return whatsappOtp(req,p.data,startedAt);
 if(!p.data.email)return NextResponse.json({error:'Invalid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 // Fail loud for everyone alike when mail cannot be sent in production,
 // instead of claiming a code was sent (and without leaking existence).
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))return mailUnavailableResponse();
 if(isUndeliverableEmail(email))return genericCodeResponse(startedAt); // next114: reserved/.invalid, no send, no oracle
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
 if(p.data.purpose==='verify'&&(!user||!user.emailVerifiedAt)&&(user?.role!=='OWNER')){ // next116: unverified email on phone account is reclaimable by inbox proof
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
// WhatsApp resend / login-code: same generic answer for every number,
// same code re-sent inside 10 min, owner accounts never get public
// WhatsApp codes (owner login is email-only), gateway missing is an
// honest uniform 502 with email fallback before any lookup.
async function whatsappOtp(req:Request,data:any,startedAt:number){
 const phone=normalizePhoneInput(data.country,data.phone);
 if(!phone)return NextResponse.json({error:'WhatsApp number country code ke saath sahi likhein, maslan +92 300 1234567.'},{status:400});
 if(process.env.NODE_ENV==='production'&&!(await whatsappGatewayReady().catch(()=>false)))
  return whatsappUnavailableResponse();
 const identity=whatsappOtpIdentity(phone.digits);
 if(await whatsappCodeSendCapped(req,identity))return genericWhatsAppCodeResponse(startedAt);
 const user:any=await prisma.user.findFirst({where:{phone:phone.digits} as any}).catch(()=>null);
 if(user?.role==='OWNER')return genericWhatsAppCodeResponse(startedAt);
 let pendingSignup=false;
 if(data.purpose==='verify'&&(!user||!user.phoneVerifiedAt))
  pendingSignup=(await isSignupOpen())&&!isSuspended(user);
 if(!isSuspended(user)&&(pendingSignup||(user&&(data.purpose==='verify'
   ?!user.phoneVerifiedAt:!!user.phoneVerifiedAt)))){
  try{
   const r=await issueWhatsAppOtp(phone.digits,data.purpose);
   return genericWhatsAppCodeResponse(startedAt,r.devOtp);
  }catch(e){
   if(isWhatsAppNotConfigured(e))return whatsappUnavailableResponse();
   logMailFailure('otp-whatsapp',e);
   return genericWhatsAppCodeResponse(startedAt);
  }
 }
 return genericWhatsAppCodeResponse(startedAt);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
