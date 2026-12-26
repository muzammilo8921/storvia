import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {verifyOtp,logActivity,clearSession} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';
import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
// Same password rules as signup (incl. bcrypt 72-byte limit).
const S=z.object({
 email:z.string().trim().toLowerCase().email().max(254),
 code:z.string().regex(/^\d{6}$/),
 password:z.string().min(8).max(100).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password is too long.'),
});
// Password reset step 2: verify the emailed code, set the new password and
// bump tokenVersion so every existing session (incl. a stolen one) is revoked.
// Enumeration-safe step 2: EVERY failure before code proof returns the
// identical status/body — unknown email, unverified account, suspended
// account and wrong/expired code are indistinguishable. verifyOtp is
// always run (dummy HMAC compare when no code row exists, lib/auth),
// and a response-time floor blunts the remaining timing gap. Suspension
// is revealed only AFTER the code proves inbox control, matching
// otp-login. A suspended account's password is never changed here.
const INVALID_CODE={error:'Invalid or expired code.'};
async function invalidCode(startedAt:number){
 const wait=400-(Date.now()-startedAt);
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 return NextResponse.json(INVALID_CODE,{status:400,headers:{'cache-control':'private, no-store'}});
}
async function POSTHandler(req:Request){
 const startedAt=Date.now();
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Enter the 6-digit code and a password of 8+ characters.'},{status:400});
 const {email,code,password}=p.data;
 const user=await prisma.user.findUnique({where:{email}});
 const proven=await verifyOtp(email,'reset',code,requestIp(req));
 if(!proven||!user||!user.emailVerifiedAt)return invalidCode(startedAt);
 if(isSuspended(user as any))
  return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 const passwordHash=await bcrypt.hash(password,12);
 await prisma.user.update({where:{id:user.id},data:{passwordHash,tokenVersion:{increment:1}}});
 // Invalidate any other outstanding codes for this account.
 await prisma.otpCode.updateMany({where:{email,usedAt:null},data:{usedAt:new Date()}});
 await clearSession();
 await logActivity(email,'user.password_reset','Password reset via emailed code; all sessions revoked');
 return NextResponse.json({ok:true,message:'Password updated. Please login with your new password.'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
