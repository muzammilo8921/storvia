
import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {proveOtp,consumeOtpProof,clearOtpBudget,createSession} from '@/lib/auth';
import {sameOriginOk,requestIp} from '@/lib/auth-guard';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
import {jsonRoute} from '@/lib/api-error';
import {normalizePhoneInput,whatsappOtpIdentity} from '@/lib/whatsapp-otp-shared';
const S=z.object({channel:z.enum(['email','whatsapp']).optional().default('email'),
 email:z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
 phone:z.string().trim().max(24).optional(),country:z.string().trim().max(2).optional(),
 code:z.string().regex(/^\d{6}$/)});
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));if(!p.success)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 if(p.data.channel==='whatsapp'){
  // WhatsApp login code: phone-verified accounts only, owner excluded
  // (owner login stays email-only). Same generic invalid answer.
  const phone=normalizePhoneInput(p.data.country,p.data.phone);
  if(!phone)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  // next116: proof first, consume after state checks — a suspended
  // answer must not burn the correct code (verify-route parity).
  const waProof=await proveOtp(whatsappOtpIdentity(phone.digits),'login',p.data.code,requestIp(req));
  if(!waProof)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  const waUser:any=await prisma.user.findFirst({where:{phone:phone.digits} as any}).catch(()=>null);
  if(!waUser||!waUser.phoneVerifiedAt||waUser.role==='OWNER')
   return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  if(isSuspended(waUser))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
  const waUsed=await prisma.$transaction(async tx=>consumeOtpProof(tx,waProof)).catch(()=>false);
  if(!waUsed)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  await clearOtpBudget(waProof);
  await createSession(waUser);return NextResponse.json({ok:true,redirect:'/dashboard'});
 }
 if(!p.data.email)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 const proof=await proveOtp(email,'login',p.data.code,requestIp(req));
 if(!proof)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!user.emailVerifiedAt)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true,supportUrl:'/support'},{status:403});
 const used=await prisma.$transaction(async tx=>consumeOtpProof(tx,proof)).catch(()=>false);
 if(!used)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
 await clearOtpBudget(proof);
 await createSession(user);return NextResponse.json({ok:true,redirect:user.role==='OWNER'?'/owner':'/dashboard'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
