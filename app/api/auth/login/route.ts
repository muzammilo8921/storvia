
import {NextResponse} from 'next/server';import {hashPassword,verifyPassword,needsRehash,DUMMY_PASSWORD_HASH} from '@/lib/password';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {logEvent} from '@/lib/observability'; // next143
import {prisma} from '@/lib/prisma';import {createSession,issueOtp} from '@/lib/auth';
import {authRateLimited,sameOriginOk} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {isOwnerEmail} from '@/lib/owner-role';
import {jsonRoute} from '@/lib/api-error';
import {normalizePhoneInput} from '@/lib/whatsapp-otp-shared';
// dec31-next113: identifier may be the email OR the WhatsApp number
// (country code included, or local number + country). {email} alone
// keeps working exactly as before.
const S=z.object({email:z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
 identifier:z.string().trim().max(254).optional(),
 phone:z.string().trim().max(24).optional(),country:z.string().trim().max(2).optional(),
 password:z.string().min(1).max(200)});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Invalid login.'},{status:400});
 const ident=String(p.data.identifier||p.data.email||'').trim();
 const phoneInput=p.data.phone||(ident&&!ident.includes('@')?ident:'');
 const phone=phoneInput?normalizePhoneInput(p.data.country,phoneInput):null;
 const email=ident.includes('@')?ident.toLowerCase():(p.data.email||'').toLowerCase().trim();
 if(!email&&!phone)return NextResponse.json({error:'Invalid login.'},{status:400});
 const user=email?await prisma.user.findUnique({where:{email}})
  :await prisma.user.findFirst({where:{phone:phone!.digits} as any}).catch(()=>null);
 // dec31-next115: one guess budget per ACCOUNT, not per identifier
 // spelling — email and WhatsApp-number logins for the same account
 // each had their own 10/15min bucket (20 guesses). Unknown
 // identifiers keep the identifier bucket; the IP bucket binds either
 // way, and bcrypt still runs only after the limiter.
 const rateKey=user?'u:'+user.id:(email||('wa:'+phone!.digits));
 if(await authRateLimited(req,'login',rateKey,10,15*60_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 // Always run bcrypt (dummy hash for unknown email) to avoid timing-based account enumeration
 const ok=await verifyPassword(p.data.password,user?.passwordHash||DUMMY_PASSWORD_HASH);
 if(!user||!ok)return NextResponse.json({error:'Invalid email or password.'},{status:401});
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 if(!user.emailVerifiedAt&&!(user as any).phoneVerifiedAt&&user.role!=='OWNER'&&!isOwnerEmail(email)){
  // Verify-before-save: no new account exists until the code is entered,
  // so the user completes signup instead. The legacy unverified row is
  // NEVER deleted here — it is replaced only in /api/auth/verify after
  // the emailed code proves inbox control.
  return NextResponse.json({error:'Please complete signup and verify your email first.',needsSignup:true,email},{status:403});
 }
 if(!user.emailVerifiedAt&&!(user as any).phoneVerifiedAt&&isOwnerEmail(email)&&user.role!=='OWNER'){
  // Pending owner-bootstrap row (role USER until verified): exempt from
  // the public flow — never deleted, no public code issued. Verification
  // happens only through /owner-login.
  return NextResponse.json({error:'Verify your email first via owner login.',needsVerify:true,email},{status:403});
 }
 if(!user.emailVerifiedAt&&!(user as any).phoneVerifiedAt){
  try{const r=await issueOtp(email,'verify');
   return NextResponse.json({error:r.cooldown?'Verify your email first. Wait a minute before a new code.':'Verify your email first. Code sent.',needsVerify:true,email,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})},{status:403});
  }catch{return NextResponse.json({error:'Verify your email first, but the code email could not be sent. Try again later.',needsVerify:true,email},{status:502})}
 }
 // next142: migrate legacy bcrypt -> scrypt on proven login, best-effort
 // (a failed rehash must never lock the user out; next login retries).
 if(needsRehash(user.passwordHash))try{await prisma.user.updateMany({where:{id:user.id,passwordHash:user.passwordHash},data:{passwordHash:await hashPassword(p.data.password)}})}catch(e:any){logEvent('error','auth.login.rehash_failed',{err:e?.code||''})}
 await createSession(user);return NextResponse.json({ok:true,redirect:user.role==='OWNER'?'/owner':'/dashboard'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
