import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,logActivity} from '@/lib/auth';
import {authRateLimited,sameOriginOk} from '@/lib/auth-guard';
import {isSignupOpen} from '@/lib/owner-settings';import {mailErrorCode,mailErrorDetail} from '@/lib/mailer';
import {isDeletedAccountBlocked,SUPPORT_MSG} from '@/lib/abuse-guard';
// bcrypt only uses the first 72 BYTES of a password; reject longer ones instead
// of silently truncating (two different passwords could otherwise collide).
const S=z.object({
 name:z.string().trim().min(2).max(80),
 email:z.string().trim().toLowerCase().email().max(254),
 password:z.string().min(8).max(100).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password is too long.'),
 termsAccepted:z.literal(true,{errorMap:()=>({message:'Please accept the Terms to continue.'})}),
});
export async function POST(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const body=await req.json().catch(()=>null);const p=S.safeParse(body);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Check name, email and password (8+ chars).'},{status:400});
 const {name,email,password}=p.data;
 if(await authRateLimited(req,'signup',email,5,3600_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 if(await isDeletedAccountBlocked(email))return NextResponse.json({error:SUPPORT_MSG,contactSupport:true},{status:403});
 const existing=await prisma.user.findUnique({where:{email}});
 if(existing&&(existing as any).status==='suspended')
  return NextResponse.json({error:'This account is suspended. Contact support to restore access.',suspended:true},{status:403});
 if(existing&&existing.emailVerifiedAt)
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 // Owner-panel toggle (Settings > New signups) must actually close signup.
 // Signup never grants OWNER (not even for OWNER_EMAIL — that is the
 // bootstrap flow in /owner-login); an already-created unverified account
 // can still get its verification code re-sent.
 if(!existing&&!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 // Never overwrite an unverified account's name/password: anyone who knows the
 // email could otherwise set the password and trick the owner into entering the
 // emailed code, verifying an attacker-controlled account. Just resend the code.
 if(!existing){
  const passwordHash=await bcrypt.hash(password,12);
  try{
   await prisma.user.create({data:{name,email,passwordHash,role:'USER'}});
   await logActivity(email,'user.signup','Account created, awaiting email verification');
  }catch(e:any){
   // Concurrent signup with the same email won the unique-index race:
   // fall through and (re)send the code instead of returning a 500.
   if(e?.code!=='P2002')throw e;
  }
 }
 try{
  const r=await issueOtp(email,'verify');
  if(r.limited)return NextResponse.json({error:'Too many codes requested. Try again later.',cooldown:true,retryAfterSeconds:r.retryAfterSeconds},{status:429});
  return NextResponse.json({ok:true,email,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
 }catch(e:any){
  // Account row is saved; only the code email failed. Say so plainly so the
  // user retries (resend/login) instead of thinking signup itself failed.
  // mailError is a secret-free code (EAUTH, ECONNECTION, ...) for diagnosis.
  return NextResponse.json({error:'Account saved, but the verification email could not be sent. Try again in a minute.',mailError:mailErrorCode(e),mailDetail:mailErrorDetail(e)},{status:502});
 }
}
