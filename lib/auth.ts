import {SignJWT,jwtVerify} from 'jose';
import {cookies} from 'next/headers';
import {createHash,randomInt,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {OWNER_EMAIL,isOwnerEmail,isOwnerUserLike,ensureOwnerRole} from './owner-role';
export {OWNER_EMAIL,isOwnerEmail,ensureOwnerRole};
import {sendOtpMail,smtpConfigured} from './mailer';
import {randomUUID} from 'node:crypto';
import {SESSION_COOKIE,SESSION_ISSUER,SESSION_AUDIENCE,SESSION_MAX_AGE_SECONDS,sessionSecret,sessionVerifyOptions,sessionCookieOptions,validSessionClaims} from './session-security';
const secret=sessionSecret;
export async function createSession(user:{id:string;email:string;tokenVersion:number}){
 const token=await new SignJWT({email:user.email.toLowerCase(),tv:user.tokenVersion}).setProtectedHeader({alg:'HS256',typ:'JWT'}).setSubject(user.id).setJti(randomUUID()).setIssuer(SESSION_ISSUER).setAudience(SESSION_AUDIENCE).setIssuedAt().setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`).sign(secret());
 const c=await cookies();
 c.set(SESSION_COOKIE,token,sessionCookieOptions());
}
export async function clearSession(){const c=await cookies();c.set(SESSION_COOKIE,'',sessionCookieOptions(0))} // overwrite with identical attrs so browsers actually drop it
export async function getUser(){
 try{
  const c=await cookies();const token=c.get(SESSION_COOKIE)?.value;if(!token||token.length>4096)return null;
  const {payload}=await jwtVerify(token,secret(),sessionVerifyOptions);
  if(!validSessionClaims(payload as any))return null;
  const user=await prisma.user.findUnique({where:{id:String(payload.sub)}});
  if(!user||!user.emailVerifiedAt||user.tokenVersion!==payload.tv||user.email.toLowerCase()!==String(payload.email).toLowerCase())return null;
  if((user as any).status==='suspended'&&!isOwnerUserLike(user as any))return null;
  return ensureOwnerRole(user as any); // canonical owner self-heals to OWNER/active
 }catch{return null}
}
export async function requireStore(slug:string){
 const user=await getUser();if(!user)return null;
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return null;
 if(store.ownerId===user.id)return{user,store,role:'owner'};
 const staff=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}}});
 if(!staff)return null;
 // Verified-email account matching the invite = acceptance; activate explicitly instead of silently treating 'invited' as active.
 if(staff.status!=='active'||staff.userId!==user.id)await prisma.staff.update({where:{id:staff.id},data:{status:'active',userId:user.id}});
 return{user,store,role:staff.role};
}
const hashCode=(email:string,purpose:string,code:string)=>createHash('sha256').update(`${email}:${purpose}:${code}:${process.env.AUTH_SECRET||''}`).digest('hex');
// Per-account rate limit, backed by the bounded sliding-window store in
// lib/rate-limit.ts (same store the middleware per-IP limiter uses).
export {rateLimit} from './rate-limit';
export async function issueOtp(email:string,purpose:string){
 email=email.toLowerCase().trim();
 const recent=await prisma.otpCode.findFirst({where:{email,purpose,usedAt:null},orderBy:{createdAt:'desc'}});
 if(recent&&Date.now()-recent.createdAt.getTime()<60_000)return{cooldown:true as const};
 await prisma.otpCode.updateMany({where:{email,purpose,usedAt:null},data:{usedAt:new Date()}});
 const code=String(randomInt(0,1000000)).padStart(6,'0');
 await prisma.otpCode.create({data:{email,purpose,codeHash:hashCode(email,purpose,code),expiresAt:new Date(Date.now()+10*60_000)}});
 await sendOtpMail(email,code,purpose);
 const devOtp=(!smtpConfigured()&&process.env.NODE_ENV==='development')?code:undefined;
 if(devOtp)console.log(`[Storvia OTP] ${email} ${purpose}: ${code}`);
 return{cooldown:false as const,devOtp};
}
export async function verifyOtp(email:string,purpose:string,code:string){
 email=email.toLowerCase().trim();
 const rec=await prisma.otpCode.findFirst({where:{email,purpose,usedAt:null},orderBy:{createdAt:'desc'}});
 if(!rec||rec.expiresAt<new Date())return false;
 // Atomically claim one of max 5 attempts (prevents parallel guessing past the cap)
 const claimed=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null,attempts:{lt:5}},data:{attempts:{increment:1}}});
 if(claimed.count===0)return false;
 const expected=Buffer.from(rec.codeHash);const actual=Buffer.from(hashCode(email,purpose,code));
 const ok=expected.length===actual.length&&timingSafeEqual(expected,actual);
 if(!ok)return false;
 const used=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}});
 return used.count===1;
}

export async function logActivity(actor:string,action:string,detail=''){
 try{await prisma.activityLog.create({data:{actor,action,detail:String(detail).slice(0,500)}})}catch{}
}
export async function requireOwner(){
 const user=await getUser();if(!user)return null; // getUser already promotes canonical owner
 if(isOwnerUserLike(user as any))return user;
 return null;
}
export async function isOwnerUser(user:any){
 return isOwnerUserLike(user);
}
