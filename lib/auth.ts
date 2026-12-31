import {SignJWT,jwtVerify} from 'jose';
import {logEvent} from './observability'; // next143
import {cookies,headers} from 'next/headers';
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {ensureDashboardSchemaSafe} from './dashboard-schema';
import {OWNER_EMAIL,ownerEmail,isOwnerEmail,isOwnerUserLike,ensureOwnerRole,verifyBootstrapToken} from './owner-role';
export {OWNER_EMAIL,ownerEmail,isOwnerEmail,ensureOwnerRole,verifyBootstrapToken};
import {sendOtpMail,smtpConfigured,mailReady,MailNotConfiguredError} from './mailer';
import {sendWhatsAppMessage,isWhatsAppNotConfigured} from './whatsapp-gateway';
import {whatsappOtpIdentity,maskPhone,maskedActorIdentity} from './whatsapp-otp-shared';
export {smtpConfigured,mailReady,MailNotConfiguredError};
import {randomUUID} from 'node:crypto';
import {parseStaffRole,isInviteExpired} from './staff-roles';
import {SESSION_ISSUER,SESSION_AUDIENCE,SESSION_MAX_AGE_SECONDS,authSecret,sessionSecret,sessionVerifyOptions,validSessionClaims} from './session-security';
import {SESSION_COOKIE_EFFECTIVE,SESSION_COOKIE_LEGACY,sessionCookieAttrs,readSessionToken,cookieValues} from './auth-edge';
import {maskActivityDetailForStorage} from './activity'; // dec30-next98: mask detail at write, not only on read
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
 // Overwrite both names (Max-Age=0, same Path=/). Role is unknown at
 // clear time, so use the fail-safe Strict attrs — deletion matches on
 // name/path/host, and Strict can never widen a cookie being removed.
 c.set(SESSION_COOKIE_EFFECTIVE,'',sessionCookieAttrs(0,'OWNER'));
 if(SESSION_COOKIE_LEGACY!==SESSION_COOKIE_EFFECTIVE)c.set(SESSION_COOKIE_LEGACY,'',sessionCookieAttrs(0,'OWNER'));
}
/**
 * Logout revocation: bump tokenVersion so every presented JWT (both
 * cookie names; and every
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
 // Revoke every distinct token presented under either cookie name: if
 // a stale/invalid __Host- cookie shadows a still-valid legacy one,
 // reading only the first (readSessionToken) would leave the legacy
 // token replayable after "logout". Each bump is conditional on that
 // token's tv still being current, so replaying an already-revoked
 // token cannot kill a newer session. A DB failure throws (cookie
 // kept for retry); invalid/absent tokens are idempotent no-ops.
 const names=SESSION_COOKIE_LEGACY!==SESSION_COOKIE_EFFECTIVE
  ?[SESSION_COOKIE_EFFECTIVE,SESSION_COOKIE_LEGACY]:[SESSION_COOKIE_EFFECTIVE];
 const raw=(await headers()).get('cookie');
 const seen=new Set<string>();let revoked=false;
 for(const name of names)for(const tok of [...cookieValues(raw,name),c.get(name)?.value||'']){
  const token=tok;
  if(!token||token.length>4096||seen.has(token))continue;
  seen.add(token);
  let payload:any;
  try{payload=(await jwtVerify(token,secret(),sessionVerifyOptions)).payload}catch{continue}
  if(!validSessionClaims(payload))continue;
  await prisma.user.updateMany({where:{id:String(payload.sub),tokenVersion:payload.tv},
   data:{tokenVersion:{increment:1}}});
  revoked=true;
 }
 return revoked;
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
    logEvent('error','auth.user_select_fallback',{message:e instanceof Error?e.message:String(e)});
    return prisma.user.findUnique({where:{id:String(payload.sub)},
     select:{id:true,email:true,name:true,emailVerifiedAt:true,phone:true,phoneVerifiedAt:true,role:true,
      status:true,tokenVersion:true,createdAt:true,updatedAt:true} as any})
     .catch(()=>null) as any;});
  if(!user||!(user.emailVerifiedAt||(user as any).phoneVerifiedAt)||user.tokenVersion!==payload.tv||user.email.toLowerCase()!==String(payload.email).toLowerCase())return null;
  if((user as any).status!=='active')return null; // suspended/unknown/missing: fail closed
  return user; // no email-match promotion / self-heal: role in DB is the truth
 }catch{return null}
}
export async function requireStore(slug:string){
 const user=await getUser();if(!user)return null;
 await ensureDashboardSchemaSafe('requireStore');
 const store=await prisma.store.findUnique({where:{slug}})
  .catch(async(e)=>{ // lagging live schema: legacy narrow select + defaults
   logEvent('error','auth.store_select_fallback',{message:e instanceof Error?e.message:String(e)});
   const row=await prisma.store.findUnique({where:{slug},
    select:{id:true,ownerId:true,name:true,slug:true,category:true,description:true,
     theme:true,sections:true,settings:true,status:true,plan:true,createdAt:true} as any})
    .catch(()=>null) as any;
   return row?{planStatus:'trialing',planId:null,trialStartedAt:row.createdAt,
    currentPeriodEndsAt:null,paymentPending:false,paymentPendingSince:null,
    pausedAt:null,apps:'[]',updatedAt:row.createdAt,...row}:null;});
 if(!store)return null;
 if(store.ownerId===user.id)return{user,store,role:'owner' as const,staffId:null as string|null};
 // dec31-next115: staff invites are addressed to an EMAIL, so only a
 // verified email may claim one. A WhatsApp-signup account can carry
 // an unverified given email (receipts/recovery only) — matching it
 // here let anyone claim a victim's staff invite (even an active row
 // bound to the victim: the CAS below rebinds userId) with only their
 // own phone. Phone-verified owners above are unaffected (id match).
 if(!user.emailVerifiedAt)return null;
 const staff=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}}})
  .catch(async(e)=>{
   logEvent('error','auth.staff_select_fallback',{message:e instanceof Error?e.message:String(e)});
   const row=await prisma.staff.findFirst({where:{storeId:store.id,email:user.email,status:{in:['invited','active']}},
    select:{id:true,storeId:true,userId:true,email:true,role:true,status:true,createdAt:true} as any})
    .catch(()=>null) as any;
   return row?{invitedById:null,inviteExpiresAt:null,lastActiveAt:null,suspendedAt:null,...row}:null;});
 if(!staff)return null; // suspended/expired/removed: no access, re-checked every request
 // dec29-next72: unknown/corrupt role spelling grants nothing (a staff
 // row carrying 'owner' is not the owner — Store.ownerId above is), and
 // a suspension marker denies even if status was left invited/active.
 const staffRole=parseStaffRole(staff.role);
 if(!staffRole||(staff as any).suspendedAt)return null;
 // Invite expiry (7 days): an expired pending invite grants nothing until
 // owner/admin re-invites (which resets expiry). Mark it so the staff page
 // shows 'expired' instead of a forever-pending invite.
 if(isInviteExpired(staff as any)){
  await prisma.staff.updateMany({where:{id:staff.id,status:'invited'},data:{status:'expired'}}).catch(()=>{});
  return null;
 }
 // Verified-email account matching the invite = acceptance; activate explicitly instead of silently treating 'invited' as active.
 const staleActive=!(staff as any).lastActiveAt||Date.now()-new Date((staff as any).lastActiveAt).getTime()>3600_000;
 if(staff.status!=='active'||staff.userId!==user.id||staleActive){
  // dec29-next72 CAS: the old unconditional update by id overwrote a
  // suspension (or removal/demotion) landing between the read above
  // and this write back to 'active' — and the request proceeded even
  // when the write failed. Pin the row as read; a miss means it just
  // changed under us, so deny this request (retry re-reads fresh).
  const wr=await prisma.staff.updateMany({where:{id:staff.id,storeId:store.id,email:staff.email,
   role:staff.role,status:staff.status,suspendedAt:null},
   data:{status:'active',userId:user.id,...(staleActive?{lastActiveAt:new Date()}:{})}}).catch(()=>null);
  if(!wr||wr.count===0)return null;
 }
 return{user,store,role:staffRole,staffId:staff.id as string|null};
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
 if(!otpColsReady)otpColsReady=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe('ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "codeEnc" TEXT');
  await tx.$executeRawUnsafe('ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "lastSentAt" TIMESTAMP(3)');
  await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "OtpVerifyBudget" ("keyHash" TEXT PRIMARY KEY,"fails" INTEGER NOT NULL DEFAULT 0,"lastFailAt" TIMESTAMP(3),"nextAttemptAt" TIMESTAMP(3),"expiresAt" TIMESTAMP(3))');
  // dec31-next113: WhatsApp-verified accounts (lagging live DB self-heal).
  await tx.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phone" TEXT');
  await tx.$executeRawUnsafe('ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMP(3)');
 }).then(async()=>{
  // One account per phone. Separate from the column tx: if legacy
  // duplicates ever existed, index failure must not break OTP itself
  // (verify route still checks phone ownership before creating).
  await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "User_phone_key" ON "User"("phone") WHERE "phone" IS NOT NULL')
   .catch(e=>logEvent('error','auth.phone_unique_index_failed',{message:e instanceof Error?e.message:String(e)}));
 }).catch(e=>{otpColsReady=null;throw e});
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
 return issueOtpVia(email,purpose,async code=>{
  const r=await sendOtpMail(email,code,purpose);
  return{sent:!!r?.sent};
 });
}
/**
 * dec31-next113: WhatsApp code with the SAME rules as email — same
 * code re-sent for its whole 10-minute life, 30s anti-bomb gap, hashed
 * + encrypted-at-rest, no too-many-attempts lockout, verify-before-save
 * (no User row until the code is entered in /api/auth/verify).
 * Identity is 'wa:<digits>' so WhatsApp and email codes never cross.
 * Throws WhatsAppNotConfiguredError when no gateway is connected in
 * Owner Settings (production) — never claims a code was sent. In
 * development with no gateway, returns devOtp like the email path.
 */
export async function issueWhatsAppOtp(digits:string,purpose:string):Promise<IssueOtpResult>{
 const clean=String(digits).replace(/\D/g,'');
 // next114: purpose allowlist — a WhatsApp code is only ever a signup
 // 'verify' or 'login' code, never e.g. a password-'reset' code
 // (reset stays email-only; a future caller must not mint one here).
 if(purpose!=='verify'&&purpose!=='login')throw new Error('Invalid OTP purpose.');
 authSecret();
 return issueOtpVia(whatsappOtpIdentity(clean),purpose,async code=>{
  try{
   const r=await sendWhatsAppMessage(clean,code,purpose);
   return{sent:!!r?.sent};
  }catch(e){
   if(isWhatsAppNotConfigured(e)&&process.env.NODE_ENV==='development'){
    console.log(`[Storvia WhatsApp OTP] ${maskPhone(clean)} ${purpose}: ${code}`);
    return{sent:false};
   }
   throw e;
  }
 });
}
async function issueOtpVia(email:string,purpose:string,
 deliver:(code:string)=>Promise<{sent:boolean}>):Promise<IssueOtpResult>{
 email=email.toLowerCase().trim();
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
  const r=await deliver(code);
  const devOtp=(!r?.sent&&process.env.NODE_ENV==='development')?code:undefined;
  if(devOtp&&!email.startsWith('wa:'))console.log(`[Storvia OTP] ${email} ${purpose}: ${code}`);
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

// Wrong-guess guessing delay, two buckets, NEVER a lockout message and
// never a burned correct code (Muzammil's rule: same code for 10 min,
// no too-many-attempts block; a correct code is accepted once any short
// delay window passes, and delay denials do not consume attempts):
//  1. Per IP+email+purpose — an attacker's wrong guesses throttle only
//     the attacker's IP; the genuine user elsewhere is unaffected.
//     When the IP is unknown/shared ('direct' = no trusted proxy, so
//     every user buckets together; 'noip'/'local' likewise) the
//     schedule is gentler (higher threshold, 15s cap) so a shared
//     bucket cannot be used to delay everyone for a minute at a time.
//     A real shared NAT is indistinguishable from one user, so the
//     residual there is bounded delay (<=60s), never a lockout, and
//     the per-code attempt cap burns the code after 20 wrong guesses
//     whoever makes them — the next request then mints a fresh code.
//  2. Global per email+purpose — rotating IPs does not reset the
//     delay. Gentle schedule (delay only from the 10th wrong guess,
//     15s cap) so it cannot be turned into a victim lockout either.
// The per-code attempt cap (OTP_MAX_VERIFY_ATTEMPTS, atomic increment)
// is the hard global bound; these buckets only slow guessing down.
//
// Fail-closed: if the budget ledger cannot be claimed (DB/table down),
// verification returns the generic invalid answer instead of guessing
// unthrottled. Denied claims record nothing, so spamming during a
// delay window cannot extend it indefinitely.
type OtpBucket={key:string;threshold:number;baseMs:number;capMs:number};
function otpBuckets(email:string,purpose:string,ip:string):OtpBucket[]{
 const key=(scope:string)=>createHash('sha256').update(`otp-budget:${scope}:${email}:${purpose}`).digest('hex');
 const sharedIp=['direct','noip','local',''].includes(ip);
 return [
  {key:key(ip),...(sharedIp?{threshold:10,baseMs:1000,capMs:15000}:{threshold:5,baseMs:2000,capMs:60000})},
  {key:key('global'),threshold:10,baseMs:1000,capMs:15000},
 ];
}
// Minimum spacing between verify attempts per bucket, claimed
// atomically in the same upsert that checks the delay window: a
// concurrent burst cannot all slip through before the delay is set
// (the old claim-then-set-delay in two statements had that race).
const OTP_CLAIM_SPACING_MS=250;
async function claimOtpSlot(buckets:OtpBucket[]):Promise<boolean>{
 try{
  for(const b of buckets){
   const now=new Date();
   const rows:any[]=await prisma.$queryRawUnsafe(
    `INSERT INTO "OtpVerifyBudget" ("keyHash","fails","nextAttemptAt","expiresAt") VALUES ($1,0,$2,$3)
     ON CONFLICT ("keyHash") DO UPDATE SET
       "fails"=CASE WHEN "OtpVerifyBudget"."lastFailAt" < $4 THEN 0 ELSE "OtpVerifyBudget"."fails" END,
       "nextAttemptAt"=$2,"expiresAt"=$3
     WHERE "OtpVerifyBudget"."nextAttemptAt" IS NULL OR "OtpVerifyBudget"."nextAttemptAt" <= $5
     RETURNING "fails"`,
     b.key,new Date(now.getTime()+OTP_CLAIM_SPACING_MS),new Date(now.getTime()+3600_000),
     new Date(now.getTime()-3600_000),now);
   if(!rows.length)return false; // inside a delay window: generic invalid, nothing recorded
  }
  if(Math.random()<0.01) // opportunistic GC of expired budget rows (dummy probes create them too)
   prisma.$executeRawUnsafe('DELETE FROM "OtpVerifyBudget" WHERE "expiresAt" < $1',new Date()).catch(()=>{});
  return true;
 }catch(e){logEvent('error','otp.budget_ledger_failed',{message:e instanceof Error?e.message:String(e)});return false}
}
async function recordOtpFail(buckets:OtpBucket[]){
 // One atomic UPDATE per bucket: fails+1 and nextAttemptAt pushed to
 // now+delay(new fails) in the same statement (expressions read the
 // pre-update row), so concurrent wrong guesses cannot lose increments
 // or set a shorter delay than the fail count earns.
 const now=new Date();
 for(const b of buckets){
  try{await prisma.$executeRawUnsafe(
   `UPDATE "OtpVerifyBudget" SET "fails"="fails"+1,"lastFailAt"=$1,"expiresAt"=$2,
     "nextAttemptAt"=GREATEST(COALESCE("nextAttemptAt",$1),
       $1+make_interval(secs=>(CASE WHEN "fails"+1<$4 THEN 0
         ELSE LEAST($6::double precision,$5::double precision*power(2,LEAST("fails"+1-$4,10))) END)/1000.0))
    WHERE "keyHash"=$3`,
   now,new Date(now.getTime()+3600_000),b.key,b.threshold,b.baseMs,b.capMs);
  }catch(e){logEvent('error','otp.guess_delay_record_failed',{message:e instanceof Error?e.message:String(e)})}
 }
}
async function resetOtpBudget(buckets:OtpBucket[]){
 try{await prisma.$executeRawUnsafe('DELETE FROM "OtpVerifyBudget" WHERE "keyHash" IN ($1,$2)',
  buckets[0].key,buckets[1].key);}catch{}
}
type OtpCheck={proven:true;recId:string;buckets:OtpBucket[]}|{proven:false};
/**
 * Check a code WITHOUT consuming it: dummy path, delay claim, atomic
 * attempt claim, constant-time compare, cap burn. Callers consume
 * atomically (verifyOtp) or inside their own transaction
 * (resetPasswordWithOtp), so a downstream failure never burns a
 * correct code and concurrent correct submissions have exactly one
 * winner at the consume step.
 */
async function checkOtp(email:string,purpose:string,code:string,ip:string):Promise<OtpCheck>{
 email=email.toLowerCase().trim();
 ip=String(ip||'noip').slice(0,64);
 const buckets=otpBuckets(email,purpose,ip);
 try{await ensureOtpColumns()}catch(e){ // Prisma selects codeEnc/lastSentAt; live DB may lag schema
  logEvent('error','otp.schema_ensure_failed',{message:e instanceof Error?e.message:String(e)});
  return{proven:false};
 }
 const rec=await prisma.otpCode.findFirst({where:{email,purpose,usedAt:null},orderBy:{createdAt:'desc'}})
  .catch(()=>null);
 if(!rec||rec.expiresAt<=new Date()){
  // Dummy verify, indistinguishable in shape from a real wrong guess:
  // same delay claim, same HMAC + constant-time compare, a no-op
  // attempt write, same fail recording. "No code/account" must not be
  // separable from "wrong code" by timing or by delay behaviour
  // (enumeration defence for reset/otp-login/verify step 2).
  if(!(await claimOtpSlot(buckets)))return{proven:false};
  const dummy=Buffer.from(hashCode(email,purpose,'000000'));
  const actual=Buffer.from(hashCode(email,purpose,code));
  void (dummy.length===actual.length&&timingSafeEqual(dummy,actual));
  await prisma.otpCode.updateMany({where:{id:'otp-dummy-nonexistent'},data:{attempts:{increment:1}}}).catch(()=>{});
  await recordOtpFail(buckets);
  return{proven:false};
 }
 if(!(await claimOtpSlot(buckets)))return{proven:false}; // delay window: generic invalid, attempt not consumed
 // Atomically claim one verify attempt (cap per 10-min code prevents
 // guessing; generous so a real user is never locked out by typos).
 // Expiry is re-checked in the claim so a code expiring mid-request
 // cannot be accepted on a stale snapshot.
 const claimed=await prisma.otpCode.updateMany({
  where:{id:rec.id,usedAt:null,expiresAt:{gt:new Date()},attempts:{lt:OTP_MAX_VERIFY_ATTEMPTS}},
  data:{attempts:{increment:1}}}).catch(()=>({count:0}));
 if(claimed.count===0){
  // Cap reached (possibly concurrently), already consumed, or expired
  // meanwhile. Burn a cap-reached code based on the LIVE attempt
  // count — the old snapshot check (rec.attempts+1>=cap) missed under
  // concurrency and left a dead code that resends kept re-sending
  // until expiry (a real lockout). Burned => next request mints fresh.
  const cur=await prisma.otpCode.findUnique({where:{id:rec.id},select:{usedAt:true,attempts:true}}).catch(()=>null);
  if(cur&&!cur.usedAt&&cur.attempts>=OTP_MAX_VERIFY_ATTEMPTS)
   await prisma.otpCode.updateMany({where:{id:rec.id,usedAt:null},data:{usedAt:new Date()}}).catch(()=>{});
  if(!cur?.usedAt)await recordOtpFail(buckets); // a concurrent correct consume is not a wrong guess
  return{proven:false};
 }
 const expected=Buffer.from(rec.codeHash);const actual=Buffer.from(hashCode(email,purpose,code));
 const ok=expected.length===actual.length&&timingSafeEqual(expected,actual);
 if(!ok){
  await recordOtpFail(buckets);
  // Burn at the cap (live count, not the stale snapshot) so the code
  // cannot sit live until expiry; next request mints a fresh one.
  await prisma.otpCode.updateMany({
   where:{id:rec.id,usedAt:null,attempts:{gte:OTP_MAX_VERIFY_ATTEMPTS}},
   data:{usedAt:new Date()}}).catch(()=>{});
  return{proven:false};
 }
 return{proven:true,recId:rec.id,buckets};
}
/** Non-consuming code proof for callers that must consume the code
 *  inside their own transaction (owner bootstrap promotion): a
 *  downstream tx failure then leaves the same code valid for retry
 *  instead of burning it before the pin/promotion/purge commits.
 *  Same checkOtp path as verifyOtp — same-code 10-min, delay buckets
 *  and attempt cap unchanged, no lockout added. */
export type OtpProof={recId:string;buckets:OtpBucket[]};
export async function proveOtp(email:string,purpose:string,code:string,ip='noip'):Promise<OtpProof|null>{
 if(!/^\d{6}$/.test(String(code||'')))return null;
 const check=await checkOtp(email,purpose,code,ip);
 return check.proven?{recId:check.recId,buckets:check.buckets}:null;
}
/** Consume a proven code inside the caller's transaction. */
export async function consumeOtpProof(tx:any,proof:OtpProof):Promise<boolean>{
 const used=await tx.otpCode.updateMany({
  where:{id:proof.recId,usedAt:null,expiresAt:{gt:new Date()}},
  data:{usedAt:new Date()}});
 return used.count===1;
}
export async function clearOtpBudget(proof:OtpProof){await resetOtpBudget(proof.buckets)}
export async function verifyOtp(email:string,purpose:string,code:string,ip='noip'){
 if(!/^\d{6}$/.test(String(code||'')))return false; // malformed never touches DB/attempts (routes regex too)
 const check=await checkOtp(email,purpose,code,ip);
 if(!check.proven)return false;
 // Atomic consume: exactly one concurrent correct submission wins.
 const used=await prisma.otpCode.updateMany({
  where:{id:check.recId,usedAt:null,expiresAt:{gt:new Date()}},
  data:{usedAt:new Date()}}).catch(()=>({count:0}));
 if(used.count===1)await resetOtpBudget(check.buckets);
 return used.count===1;
}
export type ResetPasswordResult='ok'|'invalid'|'suspended';
/**
 * Password reset with an emailed code, transactional: the code is
 * consumed, the password changed, tokenVersion bumped (every session
 * revoked) and all other outstanding codes invalidated in ONE
 * transaction — or none of it happens. The old flow burned the code
 * in verifyOtp, then hashed/updated separately: a failure after the
 * burn stranded the user, and account state (suspended/deleted) was
 * read before the burn and never re-checked. Here suspension is
 * classified after code proof (inbox control) WITHOUT consuming the
 * code, the user update is conditional on still-verified +
 * not-suspended (a race rolls the consume back, code not burned),
 * and concurrent correct submissions have exactly one winner.
 * Every failure before proof is the same 'invalid' (dummy path in
 * checkOtp); a transaction failure is also 'invalid' with the code
 * intact for retry, never a 500 that oracles code validity.
 */
export async function resetPasswordWithOtp(email:string,code:string,ip:string,passwordHash:string):Promise<ResetPasswordResult>{
 if(!/^\d{6}$/.test(String(code||'')))return 'invalid';
 email=email.toLowerCase().trim();
 const check=await checkOtp(email,'reset',code,ip);
 if(!check.proven)return 'invalid';
 try{
  const outcome=await prisma.$transaction(async(tx)=>{
   const user=await tx.user.findUnique({where:{email}});
   if(!user||!user.emailVerifiedAt)return 'invalid' as const;
   if((user as any).status!=='active')return 'suspended' as const; // default-deny unknown status
   const consumed=await tx.otpCode.updateMany({
    where:{id:check.recId,usedAt:null,expiresAt:{gt:new Date()}},
    data:{usedAt:new Date()}});
   if(consumed.count!==1)return 'invalid' as const; // concurrent consume won; nothing else changed
   const updated=await tx.user.updateMany({
    where:{id:user.id,email,emailVerifiedAt:{not:null},status:'active'},
    data:{passwordHash,tokenVersion:{increment:1}}});
   if(updated.count!==1)throw new Error('reset-user-changed'); // rollback: consume undone, code not burned
   await tx.otpCode.updateMany({where:{email,purpose:{in:['verify','login','reset']},usedAt:null},data:{usedAt:new Date()}}); // platform scope; customer codes survive
   return 'ok' as const;
  });
  await resetOtpBudget(check.buckets); // correct code: clear guessing delay whatever the outcome
  return outcome;
 }catch(e){
  logEvent('error','auth.password_reset_tx_failed',{message:e instanceof Error?e.message:String(e)});
  await resetOtpBudget(check.buckets);
  return 'invalid';
 }
}

export async function logActivity(actor:string,action:string,detail='',scope?:string|{storeId?:string;resource?:string;resourceId?:string}){
 const s=typeof scope==='string'?{storeId:scope}:(scope||{});
 // dec31-next117: actor is usually ctx.user.email — for a phone-only
 // account that is the reserved address embedding the FULL phone,
 // stored on every dashboard action and shown in owner/store
 // activity. Mask centrally here so no emitter can leak it. (Staff
 // actors are verified-email by requireStore; store-owner activity
 // filtering is admin-scoped, so no filter keys on this value.)
 const safeActor=maskedActorIdentity(actor);
 try{await (prisma as any).activityLog.create({data:{actor:safeActor,action,detail:maskActivityDetailForStorage(action,detail),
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
