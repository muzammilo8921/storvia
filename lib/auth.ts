import {SignJWT,jwtVerify} from 'jose';
import {cookies} from 'next/headers';
import {createHmac,randomInt,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {OWNER_EMAIL,ownerEmail,isOwnerEmail,isOwnerUserLike,ensureOwnerRole,verifyBootstrapToken} from './owner-role';
export {OWNER_EMAIL,ownerEmail,isOwnerEmail,ensureOwnerRole,verifyBootstrapToken};
import {sendOtpMail,smtpConfigured,MailNotConfiguredError} from './mailer';
export {smtpConfigured,MailNotConfiguredError};
import {randomUUID} from 'node:crypto';
import {normalizeRole,isInviteExpired} from './staff-roles';
import {SESSION_COOKIE,SESSION_ISSUER,SESSION_AUDIENCE,SESSION_MAX_AGE_SECONDS,authSecret,sessionSecret,sessionVerifyOptions,sessionCookieOptions,validSessionClaims} from './session-security';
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
  if((user as any).status==='suspended')return null;
  return user; // no email-match promotion / self-heal: role in DB is the truth
 }catch{return null}
}
export async function requireStore(slug:string){
 const user=await getUser();if(!user)return null;
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store)return null;
 if(store.ownerId===user.id)return{user,store,role:'owner' as const,staffId:null as string|null};
 const staff=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}}});
 if(!staff)return null; // suspended/expired/removed: no access, re-checked every request
 // Invite expiry (7 days): an expired pending invite grants nothing until
 // owner/admin re-invites (which resets expiry). Mark it so the staff page
 // shows 'expired' instead of a forever-pending invite.
 if(isInviteExpired(staff as any)){
  await prisma.staff.updateMany({where:{id:staff.id,status:'invited'},data:{status:'expired'}}).catch(()=>{});
  return null;
 }
 // Verified-email account matching the invite = acceptance; activate explicitly instead of silently treating 'invited' as active.
 const staleActive=!(staff as any).lastActiveAt||Date.now()-new Date((staff as any).lastActiveAt).getTime()>3600_000;
 if(staff.status!=='active'||staff.userId!==user.id||staleActive)
  await prisma.staff.update({where:{id:staff.id},data:{status:'active',userId:user.id,...(staleActive?{lastActiveAt:new Date()}:{})}}).catch(()=>{});
 return{user,store,role:normalizeRole(staff.role),staffId:staff.id as string|null};
}
// AUTH_SECRET is required (>=32 chars, enforced by authSecret) — OTP hashes
// are never keyed by an empty/known fallback secret.
// HMAC keyed by AUTH_SECRET, bound to email+purpose: a leaked OtpCode table
// cannot be brute-forced offline without the secret, and a code minted for
// one purpose/email never verifies for another.
const hashCode=(email:string,purpose:string,code:string)=>createHmac('sha256',authSecret()).update(`${email}:${purpose}:${code}`).digest('hex');
// Per-account rate limit, backed by the bounded sliding-window store in
// lib/rate-limit.ts (same store the middleware per-IP limiter uses).
export {rateLimit} from './rate-limit';
export type IssueOtpResult={cooldown:boolean;limited:boolean;retryAfterSeconds:number;sent:boolean;devOtp?:string};
/**
 * Issue + email an OTP. The issuance cap lives here so every caller
 * (signup, login, resend, forgot-password, owner, customer) shares one
 * budget per email across all purposes: max 5 codes/hour, 60s cooldown
 * between codes. Throws when the code cannot be sent (SMTP missing in
 * production, transport error, weak AUTH_SECRET) — callers must surface
 * that failure, never claim a code was sent. The code itself is only
 * ever returned as devOtp in development with SMTP unconfigured.
 */
export async function issueOtp(email:string,purpose:string):Promise<IssueOtpResult>{
 email=email.toLowerCase().trim();
 authSecret(); // fail before creating anything if AUTH_SECRET is weak/missing
 if(process.env.NODE_ENV==='production'&&!smtpConfigured())throw new MailNotConfiguredError();
 const now=Date.now();
 // Count-check-create under a per-email advisory lock: parallel requests
 // previously all passed the cooldown/cap check before any row existed.
 const issuedOrRec=await prisma.$transaction(async(tx)=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'otp:'+email},0))`;
  const issued=await tx.otpCode.findMany({where:{email,createdAt:{gt:new Date(now-3600_000)}},
   orderBy:{createdAt:'asc'},select:{createdAt:true}});
  const last=issued[issued.length-1];
  if(last&&now-last.createdAt.getTime()<60_000)
   return{cooldown:true,limited:false,retryAfterSeconds:Math.ceil((60_000-(now-last.createdAt.getTime()))/1000),sent:false} as IssueOtpResult;
  if(issued.length>=5)
   return{cooldown:true,limited:true,retryAfterSeconds:Math.max(1,Math.ceil((issued[0].createdAt.getTime()+3600_000-now)/1000)),sent:false} as IssueOtpResult;
  await tx.otpCode.updateMany({where:{email,purpose,usedAt:null},data:{usedAt:new Date()}});
  const code=String(randomInt(0,1000000)).padStart(6,'0');
  const rec=await tx.otpCode.create({data:{email,purpose,codeHash:hashCode(email,purpose,code),expiresAt:new Date(now+10*60_000)}});
  return{rec,code};
 });
 if(!('rec' in issuedOrRec))return issuedOrRec;
 const {rec,code}=issuedOrRec;
 try{
  const r=await sendOtpMail(email,code,purpose);
  const devOtp=(!r.sent&&process.env.NODE_ENV==='development')?code:undefined;
  if(devOtp)console.log(`[Storvia OTP] ${email} ${purpose}: ${code}`);
  return{cooldown:false,limited:false,retryAfterSeconds:60,sent:r.sent,devOtp};
 }catch(e){
  // A code that was not delivered must not stay valid/guessable, and a
  // failed send (e.g. EAUTH) must not count toward the 5/hour cap or the
  // 60s cooldown — delete the row instead of burning it. Burning it
  // locked users out for ~35 minutes (the 2149s resend timer) after a
  // few SMTP failures they did not cause.
  await prisma.otpCode.deleteMany({where:{id:rec.id,usedAt:null}}).catch(()=>{});
  throw e;
 }
}
export async function verifyOtp(email:string,purpose:string,code:string){
 if(!/^\d{6}$/.test(String(code||'')))return false; // malformed never touches DB/attempts
 email=email.toLowerCase().trim();
 const rec=await prisma.otpCode.findFirst({where:{email,purpose,usedAt:null},orderBy:{createdAt:'desc'}});
 if(!rec||rec.expiresAt<new Date())return false;
 // Atomically claim one of max 5 attempts (prevents parallel guessing past the cap)
 const claimed=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null,attempts:{lt:5}},data:{attempts:{increment:1}}});
 if(claimed.count===0)return false;
 const expected=Buffer.from(rec.codeHash);const actual=Buffer.from(hashCode(email,purpose,code));
 const ok=expected.length===actual.length&&timingSafeEqual(expected,actual);
 if(!ok){
  // Burn the code on the 5th failure so it cannot sit live until expiry.
  if(rec.attempts+1>=5)await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}}).catch(()=>{});
  return false;
 }
 const used=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}});
 return used.count===1;
}

export async function logActivity(actor:string,action:string,detail='',scope?:string|{storeId?:string;resource?:string;resourceId?:string}){
 const s=typeof scope==='string'?{storeId:scope}:(scope||{});
 try{await (prisma as any).activityLog.create({data:{actor,action,detail:String(detail).slice(0,500),
  storeId:s.storeId||null,resource:s.resource||null,resourceId:s.resourceId||null}})}catch{}
}
/** Default-deny helper: member of the store AND one of `roles`, else null. */
export async function requireStoreRole(slug:string,roles:string[]){
 const ctx=await requireStore(slug);
 return ctx&&roles.includes(ctx.role)?ctx:null;
}
export async function requireOwner(){
 const user=await getUser();if(!user)return null; // OWNER role in DB only; email match grants nothing
 if(isOwnerUserLike(user as any))return user;
 return null;
}
export async function isOwnerUser(user:any){
 return isOwnerUserLike(user);
}
