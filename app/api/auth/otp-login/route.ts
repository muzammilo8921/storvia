
import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {verifyOtp,createSession} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
const S=z.object({email:z.string().trim().toLowerCase().email().max(254),code:z.string().regex(/^\d{6}$/)});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!(await verifyOtp(email,'login',p.data.code,requestIp(req))))return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 await createSession(user);return NextResponse.json({ok:true,redirect:user.role==='OWNER'?'/owner':'/dashboard'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
