import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {createSession,issueOtp,verifyOtp,rateLimit,logActivity,isOwnerEmail,OWNER_EMAIL} from '@/lib/auth';

/**
 * Dedicated owner login (Dec 22 2026 order): completely separate from the
 * seller /login + /signup flow. Only the canonical OWNER_EMAIL may use it.
 * First time: action=setup creates the owner account with a password the
 * owner himself sets (never hardcoded) + email OTP verify, then straight
 * to the sidebar owner dashboard at /owner. Non-owner emails are rejected
 * with a clear message pointing sellers to /login.
 */
const S=z.object({
 action:z.enum(['status','login','setup','verify','resend']),
 email:z.string().trim().toLowerCase().email().max(254).optional(),
 name:z.string().trim().min(2).max(80).optional(),
 password:z.string().min(1).max(200).optional(),
 code:z.string().regex(/^\d{6}$/).optional(),
});
const notOwner=()=>NextResponse.json({error:'This login is only for the Storvia owner. Sellers, please use the normal login.'},{status:403});

export async function POST(req:Request){
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Check email and password.'},{status:400});
 const {action}=p.data;
 const email=(p.data.email||OWNER_EMAIL).toLowerCase().trim();
 if(!rateLimit('owner-login:'+email,10,15*60_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 if(action!=='status'&&!isOwnerEmail(email))return notOwner();

 const user=await prisma.user.findUnique({where:{email:OWNER_EMAIL}});

 if(action==='status'){
  return NextResponse.json({ok:true,setupNeeded:!user,needsVerify:!!user&&!user.emailVerifiedAt});
 }

 if(action==='setup'){
  if(user&&user.emailVerifiedAt)
   return NextResponse.json({error:'Owner account already exists. Just log in.',alreadySetup:true},{status:409});
  if(!user){
   const password=p.data.password||'';
   if(password.length<8||Buffer.byteLength(password)>72)
    return NextResponse.json({error:'Set a password of 8+ characters.'},{status:400});
   const passwordHash=await bcrypt.hash(password,12);
   try{
    await prisma.user.create({data:{name:p.data.name||'Owner',email:OWNER_EMAIL,passwordHash,role:'OWNER'}});
    await logActivity(OWNER_EMAIL,'owner.setup','Owner account created via /owner-login, awaiting email verification');
   }catch(e:any){ if(e?.code!=='P2002')throw e; }
  }
  // Existing unverified owner: never overwrite the password (same guard as
  // signup) — just (re)send the verification code to the owner mailbox.
  const r=await issueOtp(OWNER_EMAIL,'verify');
  return NextResponse.json({ok:true,needsVerify:true,cooldown:r.cooldown,...(r.cooldown?{}:{devOtp:r.devOtp})});
 }

 if(action==='resend'){
  if(!user)return NextResponse.json({error:'No owner account yet. Set it up first.',needsSetup:true},{status:404});
  const r=await issueOtp(OWNER_EMAIL,'verify');
  return NextResponse.json({ok:true,needsVerify:true,cooldown:r.cooldown,...(r.cooldown?{}:{devOtp:r.devOtp})});
 }

 if(action==='verify'){
  if(!p.data.code)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
  if(!(await verifyOtp(OWNER_EMAIL,'verify',p.data.code)))
   return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  const verified=await prisma.user.update({where:{email:OWNER_EMAIL},data:{emailVerifiedAt:new Date(),role:'OWNER',status:'active'}}).catch(()=>null);
  if(!verified)return NextResponse.json({error:'Owner account not found.',needsSetup:true},{status:404});
  await createSession(verified);
  return NextResponse.json({ok:true,redirect:'/owner'});
 }

 // action === 'login'
 if(!user)
  return NextResponse.json({error:'No owner account yet. Set your password below — one time only.',needsSetup:true},{status:404});
 const ok=await bcrypt.compare(p.data.password||'',user.passwordHash);
 if(!ok)return NextResponse.json({error:'Invalid owner email or password.'},{status:401});
 if(!user.emailVerifiedAt){
  const r=await issueOtp(OWNER_EMAIL,'verify');
  return NextResponse.json({error:'Verify your email first. Code sent.',needsVerify:true,...(r.cooldown?{}:{devOtp:r.devOtp})},{status:403});
 }
 const healed=user.role==='OWNER'?user:await prisma.user.update({where:{id:user.id},data:{role:'OWNER',status:'active'}}).catch(()=>user);
 await createSession(healed as any);
 return NextResponse.json({ok:true,redirect:'/owner'});
}
