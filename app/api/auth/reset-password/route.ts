import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {verifyOtp,logActivity,clearSession} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
// Same password rules as signup (incl. bcrypt 72-byte limit).
const S=z.object({
 email:z.string().trim().toLowerCase().email().max(254),
 code:z.string().regex(/^\d{6}$/),
 password:z.string().min(8).max(100).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password is too long.'),
});
// Password reset step 2: verify the emailed code, set the new password and
// bump tokenVersion so every existing session (incl. a stolen one) is revoked.
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Enter the 6-digit code and a password of 8+ characters.'},{status:400});
 const {email,code,password}=p.data;
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 if(!(await verifyOtp(email,'reset',code)))
  return NextResponse.json({error:'Invalid or expired code. Request a new one if needed.'},{status:400});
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
