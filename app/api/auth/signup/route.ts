import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {issueOtp,logActivity,rateLimit} from '@/lib/auth';
import {isSignupOpen,PLATFORM_OWNER_EMAIL} from '@/lib/owner-settings';
// bcrypt only uses the first 72 BYTES of a password; reject longer ones instead
// of silently truncating (two different passwords could otherwise collide).
const S=z.object({
 name:z.string().trim().min(2).max(80),
 email:z.string().trim().toLowerCase().email().max(254),
 password:z.string().min(8).max(100).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password is too long.'),
});
export async function POST(req:Request){
 const body=await req.json().catch(()=>null);const p=S.safeParse(body);
 if(!p.success)return NextResponse.json({error:'Check name, email and password (8+ chars).'},{status:400});
 const {name,email,password}=p.data;
 const isOwner=email===PLATFORM_OWNER_EMAIL;
 if(!rateLimit('signup:'+email,5,3600_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const existing=await prisma.user.findUnique({where:{email}});
 if(existing&&existing.emailVerifiedAt){
  // Keep the DB truthful: the platform owner is OWNER from the start,
  // not only after requireOwner() lazily promotes them.
  if(isOwner&&existing.role!=='OWNER')await prisma.user.update({where:{id:existing.id},data:{role:'OWNER'}});
  return NextResponse.json({error:'Account already exists. Please login.'},{status:409});
 }
 // Owner-panel toggle (Settings > New signups) must actually close signup.
 // The owner can always register, and an already-created unverified account
 // can still get its verification code re-sent.
 if(!existing&&!isOwner&&!(await isSignupOpen()))
  return NextResponse.json({error:'Signups are currently closed.'},{status:403});
 // Never overwrite an unverified account's name/password: anyone who knows the
 // email could otherwise set the password and trick the owner into entering the
 // emailed code, verifying an attacker-controlled account. Just resend the code.
 if(!existing){
  const passwordHash=await bcrypt.hash(password,12);
  try{
   await prisma.user.create({data:{name,email,passwordHash,role:isOwner?'OWNER':'USER'}});
   await logActivity(email,'user.signup',isOwner?'Platform owner account created':'Account created, awaiting email verification');
  }catch(e:any){
   // Concurrent signup with the same email won the unique-index race:
   // fall through and (re)send the code instead of returning a 500.
   if(e?.code!=='P2002')throw e;
  }
 }else if(isOwner&&existing.role!=='OWNER'){
  await prisma.user.update({where:{id:existing.id},data:{role:'OWNER'}});
 }
 try{
  const r=await issueOtp(email,'verify');
  return NextResponse.json({ok:true,email,cooldown:r.cooldown,...(r.cooldown?{}:{devOtp:r.devOtp})});
 }catch{
  // Account row is saved; only the code email failed. Say so plainly so the
  // user retries (resend/login) instead of thinking signup itself failed.
  return NextResponse.json({error:'Account saved, but the verification email could not be sent. Try again in a minute.'},{status:502});
 }
}
