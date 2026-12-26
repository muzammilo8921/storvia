import {SignJWT,jwtVerify} from 'jose';
import {cookies} from 'next/headers';
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {OWNER_EMAIL,ownerEmail,isOwnerEmail,isOwnerUserLike,ensureOwnerRole,verifyBootstrapToken} from './owner-role';
export {OWNER_EMAIL,ownerEmail,isOwnerEmail,ensureOwnerRole,verifyBootstrapToken};
import {sendOtpMail,smtpConfigured,mailReady,MailNotConfiguredError} from './mailer';
export {smtpConfigured,mailReady,MailNotConfiguredError};
import {randomUUID} from 'node:crypto';
import {normalizeRole,isInviteExpired} from './staff-roles';
import {SESSION_ISSUER,SESSION_AUDIENCE,SESSION_MAX_AGE_SECONDS,authSecret,sessionSecret,sessionVerifyOptions,validSessionClaims} from './session-security';
import {SESSION_COOKIE_EFFECTIVE,SESSION_COOKIE_LEGACY,sessionCookieAttrs,readSessionToken} from './auth-edge';
const secret=sessionSecret;
export async function createSession(user:{id:string;email:string;tokenVersion:number;role?:string|null}){
 // role claim is ONLY used to pick cookie SameSite (Strict for owner) in
 // middleware upgrades; authorization always re-reads role from the DB.
 const token=await new SignJWT({email:user.email.toLowerCase(),tv:user.tokenVersion,role:user.role||'USER'}).setProtectedHeader({alg:'HS256',typ:'JWT'}).setSubject(user.id).setJti(randomUUID()).setIssuer(SESSION_ISSUER).setAudience(SESSION_AUDIENCE).setIssuedAt().setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`).sign(secret());
 const c=await cookies();
 c.set(SESSION_COOKIE_EFFECTIVE,token,sessionCookieAttrs(SESSION_MAX_AGE_SECONDS,user.role));
 // Drop any pre-__Host- legacy cookie so it can never shadow the new one.
 if(SESSION_COOKIE_LEGACY!==SESSION_COOKIE_EFFECTIVE)c.set(SESSION_COOKIE_LEGACY,'',sessionCookieAttrs(0,user.role));
}
export async function clearSession(){
 const c=await cookies();
 // Overwrite with identical attrs so browsers actually drop both names.
 c.set(SESSION_COOKIE_EFFECTIVE,'',sessionCookieAttrs(0));
 if(SESSION_COOKIE_LEGACY!==SESSION_COOKIE_EFFECTIVE)c.set(SESSION_COOKIE_LEGACY,'',sessionCookieAttrs(0));
}
/**
 * Logout revocation: bump tokenVersion so the presented JWT (and every
 * other session minted at the same version) replays as 401/null in
 * getUser, instead of merely clearing the cookie client-side. The bump
 * is conditional on the token's tv still being current, so replaying an
 * already-revoked token cannot kill a newer session. Works even for a
 * suspended/unverified account's token (getUser would return null, but
 * the token must still die). Throws on DB failure — callers must NOT
 * claim logout succeeded then; the cookie is left in place for retry.
 * Returns false when there was no valid token to revoke (idempotent).
 */
export async function revokeCurrentSession():Promise<boolean>{
 const c=await cookies();
 const token=readSessionToken(n=>c.get(n)?.value);
 if(!token||token.length>4096)return false;
 let payload:any;
 try{payload=(await jwtVerify(token,secret(),sessionVerifyOptions)).payload}catch{return false}
 if(!validSessionClaims(payload))return false;
 await prisma.user.updateMany({where:{id:String(payload.sub),tokenVersion:payload.tv},
  data:{tokenVersion:{increment:1}}});
 return true;
}
export async function getUser(){
 try{
  const c=await cookies();const token=readSessionToken(n=>c.get(n)?.value);if(!token||token.length>4096)return null;
  const {payload}=await jwtVerify(token,secret(),sessionVerifyOptions);
  if(!validSessionClaims(payload as any))return null;
  await ensureDashboardSchemaSafe('getUser');
  const user=await prisma.user.findUnique({where:{id:String(payload.sub)}})
   .catch(async(e)=>{ // lagging live schema: narrow select of REAL columns only.
    // FAIL CLOSED: status/tokenVersion are read from the DB, never
    // synthesized — inventing status:'active'/tokenVersion:0 here would
    // resurrect suspended accounts and tokens revoked by logout/reset
    // (their tv no longer matches the bumped DB value, but would match
    // a fabricated 0). If even the narrow select fails, return null.
    console.error('[auth] user select failed, narrow fallback:',e instanceof Error?e.message:e);
    return prisma.user.findUnique({where:{id:String(payload.sub)},
     select:{id:true,email:true,name:true,emailVerifiedAt:true,role:true,
      status:true,tokenVersion:true,createdAt:true,updatedAt:true} as any})
     .catch(()=>null) as any;});
  if(!user||!user.emailVerifiedAt||user.tokenVersion!==payload.tv||user.email.toLowerCase()!==String(payload.email).toLowerCase())return null;
  if((user as any).status!=='active')return null; // suspended/unknown/missing: fail closed
  return user; // no email-match promotion / self-heal: role in DB is the truth
 }catch{return null}
}
export async function requireStore(slug:string){
 const user=await getUser();if(!user)return null;
 await ensureDashboardSchemaSafe('requireStore');
 const store=await prisma.store.findUnique({where:{slug}})
  .catch(async(e)=>{ // lagging live schema: legacy narrow select + defaults
   console.error('[auth] store select failed, legacy fallback:',e instanceof Error?e.message:e);
   const row=await prisma.store.findUnique({where:{slug},
    select:{id:true,ownerId:true,name:true,slug:true,category:true,description:true,
     theme:true,sections:true,settings:true,status:true,plan:true,createdAt:true} as any})
    .catch(()=>null) as any;
   return row?{planStatus:'trialing',planId:null,trialStartedAt:row.createdAt,
    currentPeriodEndsAt:null,paymentPending:false,paymentPendingSince:null,
    pausedAt:null,apps:'[]',updatedAt:row.createdAt,...row}:null;});
 if(!store)return null;
 if(store.ownerId===user.id)return{user,store,role:'owner' as const,staffId:null as string|null};
 const staff=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}}})
  .catch(async(e)=>{
   console.error('[auth] staff select failed, legacy fallback:',e instanceof Error?e.message:e);
   const row=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}},
    select:{id:true,storeId:true,userId:true,email:true,role:true,status:true,createdAt:true} as any})
    .catch(()=>null) as any;
   return row?{invitedById:null,inviteExpiresAt:null,lastActiveAt:null,suspendedAt:null,...row}:null;});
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
// Same-code resend (Muzammil, Dec 24): while a code is valid (10 min) a
// repeat request for the same email+purpose re-sends the SAME code, never
// a new one; a fresh code is generated only after expiry/use. To re-send
// it we keep an AES-256-GCM encrypted copy (key derived from AUTH_SECRET,
// AAD bound to email+purpose) alongside the hash — never plaintext, and a
// leaked table alone reveals nothing without the secret.
const otpEncKey=()=>createHash('sha256').update(authSecret()+':otp-code-enc:v1').digest();
function encryptCode(email:string,purpose:string,code:string){
 const iv=randomBytes(12);const c=createCipheriv('aes-256-gcm',otpEncKey(),iv);
 c.setAAD(Buffer.from(`${email}:${purpose}`));
 const ct=Buffer.concat([c.update(code,'utf8'),c.final()]);
 return ['v1',iv.toString('base64url'),c.getAuthTag().toString('base64url'),ct.toString('base64url')].join(':');
}
function decryptCode(email:string,purpose:string,enc:string):string|null{
 try{const [v,iv,tag,ct]=enc.split(':');if(v!=='v1')return null;
  const d=createDecipheriv('aes-256-gcm',otpEncKey(),Buffer.from(iv,'base64url'));
  d.setAAD(Buffer.from(`${email}:${purpose}`));d.setAuthTag(Buffer.from(tag,'base64url'));
  const code=Buffer.concat([d.update(Buffer.from(ct,'base64url')),d.final()]).toString('utf8');
  return /^\d{6}$/.test(code)?code:null;
 }catch{return null}
}
// Self-healing columns (Vercel `prisma db push` is non-fatal, so live DB
// can lag the schema): add codeEnc/lastSentAt if missing, once per process.
let otpColsReady:Promise<void>|null=null;
function ensureOtpColumns(){
 if(!otpColsReady)otpColsReady=(async()=>{
  await prisma.$executeRawUnsafe('ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "codeEnc" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "lastSentAt" TIMESTAMP(3)');
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "OtpVerifyBudget" ("keyHash" TEXT PRIMARY KEY,"fails" INTEGER NOT NULL DEFAULT 0,"lastFailAt" TIMESTAMP(3),"nextAttemptAt" TIMESTAMP(3),"expiresAt" TIMESTAMP(3))');
 })().catch(e=>{otpColsReady=null;throw e});
 return otpColsReady;
}
export const OTP_TTL_MS=10*60_000;
export const OTP_RESEND_COOLDOWN_MS=30_000; // anti email-bombing only; same code, no attempt cap
export const OTP_MAX_VERIFY_ATTEMPTS=20; // per 10-min code; guessing stays negligible
// Per-account rate limit, backed by the bounded sliding-window store in
// lib/rate-limit.ts (same store the middleware per-IP limiter uses).
export {rateLimit} from './rate-limit';
export type IssueOtpResult={cooldown:boolean;limited:boolean;retryAfterSeconds:number;sent:boolean;devOtp?:string};
/**
 * Issue + email an OTP. Same code per email+purpose for its whole
 * 10-minute life: repeat requests re-send that same code (30s minimum
 * between emails, anti-bombing only), a new code is generated only
 * after expiry/use, and there is no too-many-attempts/codes block.
 * Throws when the code cannot be sent — callers must surface that
 * failure, never claim a code was sent. The code itself is only ever
 * returned as devOtp in development with SMTP unconfigured.
 */
export async function issueOtp(email:string,purpose:string):Promise<IssueOtpResult>{
 email=email.toLowerCase().trim();
 authSecret(); // fail before creating anything if AUTH_SECRET is weak/missing
 if(process.env.NODE_ENV==='production'&&!(await mailReady()))throw new MailNotConfiguredError();
 await ensureOtpColumns();
 const now=Date.now();
 // Per-email advisory lock: parallel requests cannot mint two codes or
 // double-send. There is NO "too many attempts/codes" block anymore:
 // repeat requests inside the 10-minute validity window re-send the same
 // code for that email+purpose (30s minimum between emails so nobody can
 // bomb an inbox), and a new code is generated only after expiry/use.
 const plan=await prisma.$transaction(async(tx)=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'otp:'+email},0))`;
  // Temp-only storage: purge expired/old rows for this email.
  await tx.otpCode.deleteMany({where:{email,OR:[{expiresAt:{lt:new Date(now)}},{createdAt:{lt:new Date(now-3600_000)}}]}});
  const active=await tx.otpCode.findFirst({where:{email,purpose,usedAt:null,expiresAt:{gt:new Date(now)}},
   orderBy:{createdAt:'desc'}}) as any;
  if(active?.codeEnc){
   const code=decryptCode(email,purpose,active.codeEnc);
   if(code){
    const lastSent=active.lastSentAt?new Date(active.lastSentAt).getTime():active.createdAt.getTime();
    const wait=OTP_RESEND_COOLDOWN_MS-(now-lastSent);
    if(wait>0)return{cooldown:true,limited:false,retryAfterSeconds:Math.ceil(wait/1000),sent:false} as IssueOtpResult;
    // Claim this send slot atomically (still under the advisory lock).
    await tx.otpCode.update({where:{id:active.id},data:{lastSentAt:new Date(now)} as any});
    return{rec:active,code,resend:true,prevLastSentAt:active.lastSentAt??null};
   }
  }
  // No valid reusable code (expired/used/legacy hash-only row): mint fresh.
  // A legacy active row is superseded once; from then on resends are same-code.
  await tx.otpCode.updateMany({where:{email,purpose,usedAt:null},data:{usedAt:new Date()}});
  const code=String(randomInt(0,1000000)).padStart(6,'0');
  const rec=await tx.otpCode.create({data:{email,purpose,codeHash:hashCode(email,purpose,code),
   codeEnc:encryptCode(email,purpose,code),lastSentAt:new Date(now),
   expiresAt:new Date(now+OTP_TTL_MS)} as any});
  return{rec,code,resend:false,prevLastSentAt:null};
 });
 if(!('rec' in plan))return plan;
 const {rec,code,resend,prevLastSentAt}=plan as any;
 try{
  const r=await sendOtpMail(email,code,purpose);
  const devOtp=(!r?.sent&&process.env.NODE_ENV==='development')?code:undefined;
  if(devOtp)console.log(`[Storvia OTP] ${email} ${purpose}: ${code}`);
  return{cooldown:false,limited:false,retryAfterSeconds:OTP_RESEND_COOLDOWN_MS/1000,sent:!!r?.sent,devOtp};
 }catch(e){
  if(resend){
   // Keep the same valid code; restore lastSentAt so the user can retry
   // immediately instead of being told to wait for an email that failed.
   await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},
    data:{lastSentAt:prevLastSentAt} as any}).catch(()=>{});
  }else{
   // A fresh code that was not delivered must not stay valid/guessable,
   // and a failed send must not lock the user out — delete the row.
   await prisma.otpCode.deleteMany({where:{id:rec.id,usedAt:null}}).catch(()=>{});
  }
  throw e;
 }
}

// Wrong-guess budget is keyed by IP+email+purpose, NEVER email alone:
// an email-only budget let any attacker lock the victim out of their own
// correct code by submitting wrong guesses (progressive delay applied to
// everyone). Per-IP, the attacker's guesses only throttle the attacker's
// IP; the genuine user on another IP enters the same 10-minute code with
// no lockout (Muzammil's rule). Same-IP (shared NAT) is the residual case,
// and even there the delay is seconds-to-a-minute, never a lockout message,
// and a correct code is accepted once the short delay passes.
const otpBudgetKey=(email:string,purpose:string,ip:string)=>createHash('sha256').update(`otp-budget:${ip}:${email}:${purpose}`).digest('hex');
const otpDelayMs=(fails:number)=>fails<5?0:Math.min(60000,2000*2**(fails-5));
async function claimOtpSlot(email:string,purpose:string,ip:string):Promise<boolean>{
 try{
  const key=otpBudgetKey(email,purpose,ip);const now=new Date();
  const rows:any[]=await prisma.$queryRawUnsafe(
   `INSERT INTO "OtpVerifyBudget" ("keyHash","fails","nextAttemptAt","expiresAt") VALUES ($1,0,$2,$3)
    ON CONFLICT ("keyHash") DO UPDATE SET
      "fails"=CASE WHEN "OtpVerifyBudget"."lastFailAt" < $4 THEN 0 ELSE "OtpVerifyBudget"."fails" END,
      "nextAttemptAt"=$2,"expiresAt"=$3
    WHERE "OtpVerifyBudget"."nextAttemptAt" IS NULL OR "OtpVerifyBudget"."nextAttemptAt" <= $5
    RETURNING "fails"`,key,now,new Date(Date.now()+3600_000),new Date(Date.now()-3600_000),now);
  if(!rows.length)return false;
  const delay=otpDelayMs(Number(rows[0].fails||0));
  if(delay>0)await prisma.$executeRawUnsafe('UPDATE "OtpVerifyBudget" SET "nextAttemptAt"=$1 WHERE "keyHash"=$2',new Date(Date.now()+delay),key).catch(()=>{});
  return true;
 }catch(e){console.error('[otp] budget ledger failed, per-code cap only:',e instanceof Error?e.message:e);return true;}
}
async function recordOtpFail(email:string,purpose:string,ip:string){
 try{await prisma.$executeRawUnsafe('UPDATE "OtpVerifyBudget" SET "fails"="fails"+1,"lastFailAt"=$1,"expiresAt"=$2 WHERE "keyHash"=$3',new Date(),new Date(Date.now()+3600_000),otpBudgetKey(email,purpose,ip));}catch{}
}
async function resetOtpBudget(email:string,purpose:string,ip:string){
 try{await prisma.$executeRawUnsafe('DELETE FROM "OtpVerifyBudget" WHERE "keyHash"=$1',otpBudgetKey(email,purpose,ip));}catch{}
}
export async function verifyOtp(email:string,purpose:string,code:string,ip='noip'){
 if(!/^\d{6}$/.test(String(code||'')))return false; // malformed never touches DB/attempts
 email=email.toLowerCase().trim();
 ip=String(ip||'noip').slice(0,64);
 await ensureOtpColumns(); // Prisma selects codeEnc/lastSentAt; live DB may lag schema
 const rec=await prisma.otpCode.findFirst({where:{email,purpose,usedAt:null},orderBy:{createdAt:'desc'}});
 if(!rec||rec.expiresAt<new Date()){
  // Dummy verify: same HMAC + constant-time compare as a real check, so
  // "no code/account" is not trivially distinguishable by timing from
  // "wrong code" (enumeration defence for reset/otp-login step 2).
  const dummy=Buffer.from(hashCode(email,purpose,'000000'));
  const actual=Buffer.from(hashCode(email,purpose,code));
  void (dummy.length===actual.length&&timingSafeEqual(dummy,actual));
  return false;
 }
 if(!(await claimOtpSlot(email,purpose,ip)))return false; // per-IP progressive delay, generic message, no victim lockout
 // Atomically claim one verify attempt (cap per 10-min code prevents guessing;
 // generous so a real user is never locked out by typos)
 const claimed=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null,attempts:{lt:OTP_MAX_VERIFY_ATTEMPTS}},data:{attempts:{increment:1}}});
 if(claimed.count===0)return false;
 const expected=Buffer.from(rec.codeHash);const actual=Buffer.from(hashCode(email,purpose,code));
 const ok=expected.length===actual.length&&timingSafeEqual(expected,actual);
 if(!ok){
  // Burn the code at the attempt cap so it cannot sit live until expiry;
  // the next request then mints a fresh code (no lockout message).
  await recordOtpFail(email,purpose,ip);
  if(rec.attempts+1>=OTP_MAX_VERIFY_ATTEMPTS)await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}}).catch(()=>{});
  return false;
 }
 const used=await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}});
 if(used.count===1)await resetOtpBudget(email,purpose,ip);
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
 const user=await getUser();if(!user)return null;
 // OWNER role in DB + verified + active (getUser enforces verified/active/
 // tokenVersion). Email match alone grants nothing. Additional owners are
 // granted only by the primary OWNER_EMAIL owner (user.makeOwner) and
 // removed by them (user.removeOwner, token bump) — role is the truth.
 if(isOwnerUserLike(user as any)&&(user as any).emailVerifiedAt&&(user as any).status==='active')return user;
 return null;
}
export async function isOwnerUser(user:any){
 return isOwnerUserLike(user);
}
