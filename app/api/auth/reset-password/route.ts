import {NextResponse} from 'next/server';import {hashPassword,verifyPassword} from '@/lib/password';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {resetPasswordWithOtp,logActivity,clearSession} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';
import {SUSPENDED_MESSAGE} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
// Same password rules as signup (incl. bcrypt 72-byte limit).
const S=z.object({
 email:z.string().trim().toLowerCase().email().max(254),
 code:z.string().regex(/^\d{6}$/),
 password:z.string().min(8).max(100).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password is too long.'),
});
// Password reset step 2: verify the emailed code, set the new password
// and bump tokenVersion so every existing session (incl. a stolen one)
// is revoked — atomically, in lib/auth resetPasswordWithOtp (code
// consume + password + session revocation + other-code invalidation in
// one transaction; a failure burns nothing, concurrent correct
// submissions have exactly one winner).
// Enumeration-safe: every failure before code proof returns the
// identical status/body — unknown email, unverified account and
// wrong/expired code are indistinguishable (dummy verify + guessing
// delay in lib/auth). The new password is bcrypt-hashed on EVERY
// well-formed request, valid code or not, so hashing time cannot
// separate the paths, and a response-time floor with jitter is applied
// to every outcome (invalid / suspended / success alike). Suspension
// is revealed only AFTER the code proves inbox control, matching
// otp-login, and a suspended account's password is never changed here.
const INVALID_CODE={error:'Invalid or expired code.'};
const FLOOR_MS=800;
async function floored(startedAt:number,res:NextResponse){
 const wait=FLOOR_MS+Math.floor(Math.random()*300)-(Date.now()-startedAt);
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 return res;
}
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));
 if(!p.success)return NextResponse.json({error:'Enter the 6-digit code and a password of 8+ characters.'},{status:400});
 const {email,code,password}=p.data;
 const passwordHash=await hashPassword(password); // always: timing parity, and no burn-then-hash failure
 const outcome=await resetPasswordWithOtp(email,code,requestIp(req),passwordHash);
 if(outcome==='invalid')
  return floored(startedAt,NextResponse.json(INVALID_CODE,{status:400,headers:{'cache-control':'private, no-store'}}));
 if(outcome==='suspended')
  return floored(startedAt,NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403,headers:{'cache-control':'private, no-store'}}));
 await clearSession();
 await logActivity(email,'user.password_reset','Password reset via emailed code; all sessions revoked');
 return floored(startedAt,NextResponse.json({ok:true,message:'Password updated. Please login with your new password.'},{headers:{'cache-control':'private, no-store'}}));
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
