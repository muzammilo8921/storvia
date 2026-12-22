
import {NextResponse} from 'next/server';import bcrypt from 'bcryptjs';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {createSession,issueOtp,rateLimit,isOwnerEmail} from '@/lib/auth';import {isSuspended,SUSPENDED_MESSAGE} from '@/lib/suspension';
const S=z.object({email:z.string().email(),password:z.string().min(1)});
export async function POST(req:Request){
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid login.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 if(!rateLimit('login:'+email,10,15*60_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 const user=await prisma.user.findUnique({where:{email}});
 // Always run bcrypt (dummy hash for unknown email) to avoid timing-based account enumeration
 const ok=await bcrypt.compare(p.data.password,user?.passwordHash||'$2b$12$5OLy3C1rcLZv0k/L3LeqNOEePm2RkRCKAVDQwypVnQ2OgMnYzFDJC');
 if(!user||!ok)return NextResponse.json({error:'Invalid email or password.'},{status:401});
 if(!user.emailVerifiedAt){const r=await issueOtp(email,'verify');return NextResponse.json({error:'Verify your email first. Code sent.',needsVerify:true,email,...(r.cooldown?{}:{devOtp:r.devOtp})},{status:403})}
 if(isSuspended(user as any))return NextResponse.json({error:SUSPENDED_MESSAGE,suspended:true},{status:403});
 await createSession(user);return NextResponse.json({ok:true,redirect:(user.role==='OWNER'||isOwnerEmail(email))?'/owner':'/dashboard'});
}
