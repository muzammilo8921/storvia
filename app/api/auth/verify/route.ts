
import {NextResponse} from 'next/server';import {hashPassword,verifyPassword} from '@/lib/password';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {logEvent} from '@/lib/observability'; // next143
import {prisma} from '@/lib/prisma';import {proveOtp,consumeOtpProof,clearOtpBudget,createSession,logActivity} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {isSignupOpen} from '@/lib/owner-settings';
import {isOwnerEmail} from '@/lib/owner-role';
import {normalizePhoneInput,whatsappOtpIdentity,phoneOnlyEmail,isPhoneOnlyEmail,isUndeliverableEmail,maskPhone} from '@/lib/whatsapp-otp-shared';
import {jsonRoute} from '@/lib/api-error';
// The account is created HERE, only after the emailed code checks out.
// Name/password arrive with the code (the browser held them; the server
// stored nothing but the temporary hashed OTP).
const S=z.object({
 channel:z.enum(['email','whatsapp']).optional().default('email'),
 email:z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
 phone:z.string().trim().max(24).optional(),
 country:z.string().trim().max(2).optional(),
 code:z.string().regex(/^\d{6}$/),
 name:z.string().trim().min(2).max(80).optional(),
 password:z.string().min(8).refine(v=>new TextEncoder().encode(v).length<=72,'Password is too long (max 72 bytes).').optional(),
 termsAccepted:z.literal(true).optional(),
});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));
 if(!p.success)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const {code,name,password}=p.data;
 if(p.data.channel==='whatsapp')return whatsappVerify(req,p.data);
 if(!p.data.email)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const email=p.data.email;
 // next114: the reserved phone-only address can never be verified
 // through the email channel (unconditional answer, account or not).
 if(isPhoneOnlyEmail(email))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // OWNER_EMAIL is exempt from public verify: the pending bootstrap row
 // must never be deleted/replaced by a public signup, and owner
 // verification belongs to /owner-login. Checked before consuming the
 // code so an owner code stays usable there.
 if(isOwnerEmail(email))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // No too-many-attempts block; per-code guess cap lives in checkOtp.
 // Owner-deleted emails can sign up again — no deleted-email block here.
 // dec31-next115: code PROOF before any account-state answer. The
 // send routes are enumeration-safe, but verify used to return
 // 409-exists / 403-suspended to an unauthenticated caller with any
 // 6 digits — a registered/suspended oracle for every email/phone.
 // proveOtp does not consume: existence/suspended/missing-field/
 // signup-closed answers below never burn a correct code, and the
 // consume happens inside the creation transaction (one winner).
 const proof=await proveOtp(email,'verify',code,requestIp(req));
 if(!proof)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 const existing=await prisma.user.findUnique({where:{email}});
 if(existing&&isSuspended(existing as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(existing&&existing.emailVerifiedAt)
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 const legacyOwner=!!existing&&existing.role==='OWNER';
 if(!legacyOwner){
  // No account exists yet: signup details must accompany the code, and
  // signup must still be open. The proof above did not consume the
  // code, so a missing field / closed signup never burns it.
  if(!name||!password||p.data.termsAccepted!==true)
   return NextResponse.json({error:'Complete signup first, then enter the code.',needsSignup:true},{status:400});
  if(!(await isSignupOpen()))
   return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 }
 // Code proven: now, and only now, user data is saved.
 if(legacyOwner){
  // Pin the exact row proven (id+role+unverified+tv) and bump tv: an
  // unconditional update by email could verify a row replaced/demoted
  // between the read and here, and pre-verification tokens must die.
  const user=await prisma.$transaction(async tx=>{
   if(!(await consumeOtpProof(tx,proof)))throw new Error('code-consumed');
   const r=await tx.user.updateMany({where:{id:existing!.id,email,role:'OWNER',
    emailVerifiedAt:null,tokenVersion:(existing as any).tokenVersion} as any,
    data:{emailVerifiedAt:new Date(),tokenVersion:{increment:1}} as any});
   if(!r.count)throw new Error('owner-changed'); // rollback: code not burned
   return tx.user.findUnique({where:{id:existing!.id}});
  }).catch(()=>null);
  if(!user)return NextResponse.json({error:'Account not found.'},{status:404});
  await clearOtpBudget(proof);
  await createSession(user);return NextResponse.json({ok:true,redirect:'/owner'});
 }
 // Only now — emailed code proven, i.e. inbox control established — may
 // a legacy unverified row be replaced by the verified account. This is
 // the sole legacy-row deletion in the auth flow; signup/otp/login never
 // delete. (OWNER_EMAIL returned above, so it can never reach this.)
 const passwordHash=await hashPassword(password!);
 let user;
 try{
  // Replace-legacy + create atomically, and only while the legacy row
  // is still unverified/non-owner: a row verified/promoted between the
  // read above and here is never deleted by this signup.
  user=await prisma.$transaction(async tx=>{
   if(!(await consumeOtpProof(tx,proof)))
    throw Object.assign(new Error('exists'),{code:'P2002'}); // concurrent winner
   if(existing&&(existing as any).phoneVerifiedAt&&(existing as any).phone){
    // next116 P1: email squatted unverified on a phone-verified
    // account (WhatsApp given-email). Inbox proof wins the ADDRESS:
    // detach it to the reserved phone-only address + bump tv (old
    // session email claim dies); phone account/stores untouched,
    // and this session is only for the new email account.
    const detach=await tx.user.updateMany({where:{id:existing.id,email,emailVerifiedAt:null,
     phoneVerifiedAt:{not:null},role:{not:'OWNER'}} as any,
     data:{email:phoneOnlyEmail((existing as any).phone),tokenVersion:{increment:1}} as any});
    if(!detach.count)throw Object.assign(new Error('exists'),{code:'P2002'});
   }else if(existing){
    const del=await tx.user.deleteMany({where:{id:existing.id,emailVerifiedAt:null,phoneVerifiedAt:null,role:{not:'OWNER'}} as any});
    if(!del.count)throw Object.assign(new Error('exists'),{code:'P2002'});
   }
   return tx.user.create({data:{name:name!,email,passwordHash,role:'USER',emailVerifiedAt:new Date()}});
  });
 }catch(e:any){
  if(e?.code==='P2002')return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
  logEvent('error','auth.verify.account_create_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:'Could not create your account. Please try again.'},{status:500});
 }
 await clearOtpBudget(proof);
 await logActivity(email,'user.signup','Account created after email verification');
 await createSession(user);return NextResponse.json({ok:true,redirect:'/onboarding'});
}
// WhatsApp verify: account created HERE, only after the WhatsApp code
// checks out (verify-before-save, same as email). Email optional; when
// omitted a reserved .invalid address fills the unique column and
// emailVerifiedAt stays null — the phone is the verified identity.
async function whatsappVerify(req:Request,data:any){
 const phone=normalizePhoneInput(data.country,data.phone);
 if(!phone)return NextResponse.json({error:'WhatsApp number country code ke saath sahi likhein.'},{status:400});
 const givenEmail=String(data.email||'').trim().toLowerCase();
 // next115: undeliverable/reserved given email refused on the input
 // alone (no account oracle), same as the email channel.
 if(givenEmail&&(isOwnerEmail(givenEmail)||isUndeliverableEmail(givenEmail)))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // next115: proof before existence/suspension answers (see email path).
 const proof=await proveOtp(whatsappOtpIdentity(phone.digits),'verify',data.code,requestIp(req));
 if(!proof)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 const byPhone:any=await prisma.user.findFirst({where:{phone:phone.digits} as any}).catch(()=>null);
 if(byPhone&&isSuspended(byPhone))
  return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(byPhone&&(byPhone.phoneVerifiedAt||byPhone.role==='OWNER'))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 if(!data.name||!data.password||data.termsAccepted!==true)
  return NextResponse.json({error:'Complete signup first, then enter the code.',needsSignup:true},{status:400});
 if(!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 const byEmail=givenEmail?await prisma.user.findUnique({where:{email:givenEmail}}):null;
 if(byEmail&&(isSuspended(byEmail as any)||byEmail.emailVerifiedAt||(byEmail as any).phoneVerifiedAt||(byEmail as any).role==='OWNER')){
  // next116: given email is UNPROVEN — distinguishing exists vs
  // suspended for it was an enumeration oracle, and the non-consuming
  // proof could test ~20 addresses per code. One unified answer and
  // the proof is consumed: at most one bit per fresh code (30s gap).
  await prisma.$transaction(async tx=>{await consumeOtpProof(tx,proof)}).catch(()=>{});
  await clearOtpBudget(proof);
  return NextResponse.json({error:'Ye email istemal nahi ho sakta. Agar pehle se account hai to login karein, warna email khali chhor kar naya code mangwayein.'},{status:400});
 }
 // Code proven: now, and only now, user data is saved. A legacy
 // unverified row (by email or phone) is replaced only here, pinned
 // still-unverified/non-owner, exactly like the email path.
 const passwordHash=await hashPassword(data.password);
 const email=givenEmail||phoneOnlyEmail(phone.digits);
 let user;
 try{
  user=await prisma.$transaction(async tx=>{
   if(!(await consumeOtpProof(tx,proof)))
    throw Object.assign(new Error('exists'),{code:'P2002'}); // concurrent winner
   // Same legacy row can match by both email and phone: delete once
   // (the second deleteMany would miss and roll the signup back).
   for(const legacy of [byEmail,byPhone].filter((r,i,a)=>r&&a.findIndex(x=>x?.id===r.id)===i)){
    const del=await tx.user.deleteMany({where:{id:legacy.id,emailVerifiedAt:null,
     phoneVerifiedAt:null,role:{not:'OWNER'}} as any});
    if(!del.count)throw Object.assign(new Error('exists'),{code:'P2002'});
   }
   return tx.user.create({data:{name:data.name,email,passwordHash,role:'USER',
    phone:phone.digits,phoneVerifiedAt:new Date()} as any});
  });
 }catch(e:any){
  if(e?.code==='P2002')return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
  logEvent('error','auth.verify.whatsapp_account_create_failed',{message:e instanceof Error?e.message:String(e)});
  return NextResponse.json({error:'Could not create your account. Please try again.'},{status:500});
 }
 // next114: actor must not store the full phone via the reserved
 // address (activity log is owner-visible) — masked when phone-only.
 await clearOtpBudget(proof);
 await logActivity(givenEmail||maskPhone(phone.digits),'user.signup','Account created after WhatsApp verification');
 await createSession(user);return NextResponse.json({ok:true,redirect:'/onboarding'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
