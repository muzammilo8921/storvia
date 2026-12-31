import {createHash} from 'node:crypto';
import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {rateLimit} from './rate-limit';
import {logEvent} from './observability'; // next143
import {trustedClientIp,sameOriginHeadersOk} from './auth-edge';
/** Rate-limit IP from a trusted header only (see lib/auth-edge). */
export const requestIp=(req:Request)=>trustedClientIp(req.headers);

/**
 * Shared (DB-backed) rate limiting + same-origin CSRF check.
 *
 * In-memory counters reset per serverless instance, so limits were soft on
 * Vercel. Counts live in the RateLimitBucket table (created by `prisma db
 * push` in the build) with one atomic upsert per bucket, keyed by a SHA-256
 * hash — raw emails/IPs are never stored in the limiter. Sliding-window
 * estimate (previous fixed window weighted by elapsed fraction) so a burst
 * straddling a window boundary cannot double the limit. Two buckets per
 * call: per-identity and per-IP (3x, min 20), so neither account-targeted
 * guessing nor IP-wide rotation slips through. Used by auth/OTP routes and
 * the public abuse surfaces: checkout, discount/gift-card guessing, order
 * tracking, storefront search, customer-account OTP.
 *
 * Table-missing (non-fatal db push skipped) self-heals via DDL below, so
 * the limiter never silently softens to per-instance counters. If the DB
 * is still unavailable the limiter FAILS CLOSED (request limited) — every
 * limited route needs the DB downstream anyway — except OTP issuance
 * (auth-code-send) and owner OTP verify/resend (owner-otp), which keep
 * the in-memory fallback so the same-code 10-minute / no-lockout rule is
 * never broken by a limiter outage. Seller/customer OTP verify has no
 * shared limiter at all (per-code guess cap in lib/auth is the bound);
 * owner verify was the only code-entry path a bucket-table outage could
 * lock out while the OTP tables themselves were healthy. Resend still
 * requires password/bootstrap-token proof + the 30s same-code gap, and
 * guesses still hit the DB-backed per-code cap, so the fallback does
 * not open guessing — it only refuses to invent a lockout.
 */
let bucketTableReady:Promise<void>|null=null;
function ensureBucketTable():Promise<void>{
 if(!bucketTableReady)bucketTableReady=withSchemaLock(async(tx:any)=>{
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
   "keyHash" TEXT NOT NULL, "windowStart" INTEGER NOT NULL,
   "count" INTEGER NOT NULL DEFAULT 0, "expiresAt" TIMESTAMP(3) NOT NULL,
   PRIMARY KEY ("keyHash","windowStart"))`);
  await tx.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt")`);
 }).catch(e=>{bucketTableReady=null;throw e});
 return bucketTableReady;
}
async function hitBucket(action:string,identity:string,limit:number,windowMs:number):Promise<boolean>{
 const keyHash=createHash('sha256').update(`${action}:${identity.toLowerCase()}`).digest('hex');
 const now=Date.now();
 const windowStart=Math.floor(now/windowMs);
 const expiresAt=new Date((windowStart+2)*windowMs);
 try{
  await ensureBucketTable();
  const rows=await prisma.$queryRaw<{count:number}[]>`
   INSERT INTO "RateLimitBucket" ("keyHash","windowStart","count","expiresAt")
   VALUES (${keyHash},${windowStart},1,${expiresAt})
   ON CONFLICT ("keyHash","windowStart")
   DO UPDATE SET "count"="RateLimitBucket"."count"+1
   RETURNING "count"`;
  const prev=await prisma.$queryRaw<{count:number}[]>`
   SELECT "count" FROM "RateLimitBucket" WHERE "keyHash"=${keyHash} AND "windowStart"=${windowStart-1}`;
  if(Math.random()<0.02)
   prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" < ${new Date(now)}`.catch(()=>{});
  const frac=(now-windowStart*windowMs)/windowMs;
  const estimate=(rows[0]?.count??1)+(prev[0]?.count??0)*(1-frac);
  return estimate<=limit;
 }catch(e){
  logEvent('error','auth.shared_rate_limit_unavailable',{message:e instanceof Error?e.message:String(e)});
  // next114: WhatsApp code sends get the same in-memory fallback as
  // email — without it a limiter-table outage silently swallowed
  // every WhatsApp code behind the generic "sent" answer (a lockout
  // email was explicitly protected from; pair cap + 30s gap still bind).
  if(action==='auth-code-send'||action==='auth-code-send:ip'
   ||action==='auth-whatsapp-code-send'||action==='auth-whatsapp-code-send:ip'
   ||action==='owner-otp'||action==='owner-otp:ip')
   return rateLimit(`shared:${action}:${keyHash}`,limit,windowMs);
  return false; // fail closed: limited
 }
}

/**
 * True when the request must be rejected (429). `identity` is the per-account
 * key (email/user/store+email); pass req=null to skip the per-IP bucket
 * (identity already is an IP).
 */
export async function sharedRateLimited(req:Request|null,action:string,identity:string,limit:number,windowMs:number):Promise<boolean>{
 if(!req)return !(await hitBucket(action,identity,limit,windowMs));
 const ip=trustedClientIp(req.headers);
 const [byIdentity,byIp]=await Promise.all([
  hitBucket(action,identity,limit,windowMs),
  hitBucket(`${action}:ip`,ip,Math.max(limit*3,20),windowMs),
 ]);
 return !byIdentity||!byIp;
}

/** True when the auth request must be rejected (429). */
export async function authRateLimited(req:Request,action:string,identity:string,limit:number,windowMs:number):Promise<boolean>{
 return sharedRateLimited(req,action,identity,limit,windowMs);
}

/**
 * Same-origin check for cookie-authenticated / credential POSTs.
 * Delegates to the single shared implementation in lib/auth-edge
 * (scheme+host Origin match, Sec-Fetch-Site, Referer fallback) that
 * middleware uses for every non-GET/HEAD/OPTIONS path.
 */
export function sameOriginOk(req:Request):boolean{
 return sameOriginHeadersOk(req.headers,req.url);
}
