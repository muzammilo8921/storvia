
import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {createSession,issueOtp} from '@/lib/auth';
import {authRateLimited,sameOriginOk} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {isOwnerEmail} from '@/lib/owner-role';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254),password:z.string().min(1).max(200)});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Invalid login.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(await authRateLimited(req,'login',email,10,15*60_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const user=await prisma.user.findUnique({where:{email}});
 // Always run bcrypt (dummy hash for unknown email) to avoid timing-based account enumeration
 const ok=await bcrypt.compare(p.data.password,user?.passwordHash||'$2b$12$5OLy3C1rcLZv0k/L3LeqNOEePm2RkRCKAVDQwypVnQ2OgMnYzFDJC');
 if(!user||!ok)return NextResponse.json({error:'Invalid email or password.'},{status:401});
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(!user.emailVerifiedAt&&user.role!=='OWNER'&&!isOwnerEmail(email)){
  // Verify-before-save: no new account exists until the code is entered,
  // so the user completes signup instead. The legacy unverified row is
  // NEVER deleted here — it is replaced only in /api/auth/verify after
  // the emailed code proves inbox control.
  return NextResponse.json({error:'Please complete signup and verify your email first.',needsSignup:true,email},{status:403});
 }
 if(!user.emailVerifiedAt&&isOwnerEmail(email)&&user.role!=='OWNER'){
  // Pending owner-bootstrap row (role USER until verified): exempt from
  // the public flow — never deleted, no public code issued. Verification
  // happens only through /owner-login.
  return NextResponse.json({error:'Verify your email first via owner login.',needsVerify:true,email},{status:403});
 }
 if(!user.emailVerifiedAt){
  try{const r=await issueOtp(email,'verify');
   return NextResponse.json({error:r.cooldown?'Verify your email first. Wait a minute before a new code.':'Verify your email first. Code sent.',needsVerify:true,email,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})},{status:403});
  }catch{return NextResponse.json({error:'Verify your email first, but the code email could not be sent. Try again later.',needsVerify:true,email},{status:502})}
 }
 await createSession(user);return NextResponse.json({ok:true,redirect:user.role==='OWNER'?'/owner':'/dashboard'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
