
import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {verifyOtp,createSession,logActivity} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {isSignupOpen} from '@/lib/owner-settings';
import {isOwnerEmail} from '@/lib/owner-role';
import {jsonRoute} from '@/lib/api-error';
// The account is created HERE, only after the emailed code checks out.
// Name/password arrive with the code (the browser held them; the server
// stored nothing but the temporary hashed OTP).
const S=z.object({
 email:z.string().trim().toLowerCase().email().max(254),
 code:z.string().regex(/^\d{6}$/),
 name:z.string().trim().min(2).max(80).optional(),
 password:z.string().min(8).refine(v=>new TextEncoder().encode(v).length<=72,'Password is too long (max 72 bytes).').optional(),
 termsAccepted:z.literal(true).optional(),
});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));
 if(!p.success)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const {email,code,name,password}=p.data;
 // OWNER_EMAIL is exempt from public verify: the pending bootstrap row
 // must never be deleted/replaced by a public signup, and owner
 // verification belongs to /owner-login. Checked before consuming the
 // code so an owner code stays usable there.
 if(isOwnerEmail(email))
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // No too-many-attempts block; per-code guess cap lives in verifyOtp.
 // Owner-deleted emails can sign up again — no deleted-email block here.
 const existing=await prisma.user.findUnique({where:{email}});
 if(existing&&isSuspended(existing as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(existing&&existing.emailVerifiedAt)
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 const legacyOwner=!!existing&&existing.role==='OWNER';
 if(!legacyOwner){
  // No account exists yet: signup details must accompany the code, and
  // signup must still be open. Checked BEFORE consuming the code so a
  // missing field never burns it.
  if(!name||!password||p.data.termsAccepted!==true)
   return NextResponse.json({error:'Complete signup first, then enter the code.',needsSignup:true},{status:400});
  if(!(await isSignupOpen()))
   return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 }
 if(!(await verifyOtp(email,'verify',code,requestIp(req))))return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 // Code proven: now, and only now, user data is saved.
 if(legacyOwner){
  // Pin the exact row proven (id+role+unverified+tv) and bump tv: an
  // unconditional update by email could verify a row replaced/demoted
  // between the read and here, and pre-verification tokens must die.
  const r=await prisma.user.updateMany({where:{id:existing!.id,email,role:'OWNER',
   emailVerifiedAt:null,tokenVersion:(existing as any).tokenVersion} as any,
   data:{emailVerifiedAt:new Date(),tokenVersion:{increment:1}} as any}).catch(()=>({count:0}));
  const user=r.count?await prisma.user.findUnique({where:{id:existing!.id}}).catch(()=>null):null;
  if(!user)return NextResponse.json({error:'Account not found.'},{status:404});
  await createSession(user);return NextResponse.json({ok:true,redirect:'/owner'});
 }
 // Only now — emailed code proven, i.e. inbox control established — may
 // a legacy unverified row be replaced by the verified account. This is
 // the sole legacy-row deletion in the auth flow; signup/otp/login never
 // delete. (OWNER_EMAIL returned above, so it can never reach this.)
 const passwordHash=await bcrypt.hash(password!,12);
 let user;
 try{
  // Replace-legacy + create atomically, and only while the legacy row
  // is still unverified/non-owner: a row verified/promoted between the
  // read above and here is never deleted by this signup.
  user=await prisma.$transaction(async tx=>{
   if(existing){
    const del=await tx.user.deleteMany({where:{id:existing.id,emailVerifiedAt:null,role:{not:'OWNER'}} as any});
    if(!del.count)throw Object.assign(new Error('exists'),{code:'P2002'});
   }
   return tx.user.create({data:{name:name!,email,passwordHash,role:'USER',emailVerifiedAt:new Date()}});
  });
 }catch(e:any){
  if(e?.code==='P2002')return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
  console.error('[auth/verify] account creation failed:',e instanceof Error?e.message:e);
  return NextResponse.json({error:'Could not create your account. Please try again.'},{status:500});
 }
 await logActivity(email,'user.signup','Account created after email verification');
 await createSession(user);return NextResponse.json({ok:true,redirect:'/onboarding'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
