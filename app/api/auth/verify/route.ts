
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {verifyOtp,createSession} from '@/lib/auth';
import {authRateLimited,sameOriginOk} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
const S=z.object({email:z.string().email(),code:z.string().regex(/^\d{6}$/)});
export async function POST(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(await authRateLimited(req,'verify',email,10,15*60_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 if(!(await verifyOtp(email,'verify',p.data.code)))return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 const user=await prisma.user.update({where:{email},data:{emailVerifiedAt:new Date()}}).catch(()=>null);
 if(!user)return NextResponse.json({error:'Account not found.'},{status:404});
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true},{status:403});
 await createSession(user);return NextResponse.json({ok:true,redirect:user.role==='OWNER'?'/owner':'/onboarding'});
}
