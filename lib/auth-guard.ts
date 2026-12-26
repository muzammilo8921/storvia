import {createHash} from 'node:crypto';
import {prisma} from './prisma';
import {rateLimit,trustedHost} from './rate-limit';
import {trustedClientIp} from './auth-edge';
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
 * If the DB/table is unavailable the limiter falls back to the in-memory
 * store and logs loudly instead of locking every user out; the OTP issuance
 * cap in lib/auth issueOtp is independently DB-backed via OtpCode rows.
 */
async function hitBucket(action:string,identity:string,limit:number,windowMs:number):Promise<boolean>{
 const keyHash=createHash('sha256').update(`${action}:${identity.toLowerCase()}`).digest('hex');
 const now=Date.now();
 const windowStart=Math.floor(now/windowMs);
 const expiresAt=new Date((windowStart+2)*windowMs);
 try{
  const rows=await prisma.$queryRaw<{count:number}[]>`
   INSERT INTO "RateLimitBucket" ("keyHash","windowStart","count","expiresAt")
   VALUES (${keyHash},${windowStart},1,${expiresAt})
   ON CONFLICT ("keyHash","windowStart")
   DO UPDATE SET "count"="RateLimitBucket"."count"+1
   RETURNING "count"`;
  const prev=await prisma.$queryRaw<{count:number}[]>`
   SELECT "count" FROM "RateLimitBucket" WHERE "keyHash"=${keyHash} AND "windowStart"=${windowStart-1}`
   .catch(()=>[] as {count:number}[]);
  if(Math.random()<0.02)
   prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" < ${new Date(now)}`.catch(()=>{});
  const frac=(now-windowStart*windowMs)/windowMs;
  const estimate=(rows[0]?.count??1)+(prev[0]?.count??0)*(1-frac);
  return estimate<=limit;
 }catch(e){
  console.error('[shared-rate-limit] DB limiter unavailable, in-memory fallback:',e instanceof Error?e.message:e);
  return rateLimit(`shared:${action}:${keyHash}`,limit,windowMs);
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
 * Same-origin check for cookie-authenticated / credential POSTs (defense in
 * depth on top of SameSite=Lax session cookies). Browsers always send Origin
 * on fetch POSTs; a present-but-foreign Origin or Sec-Fetch-Site: cross-site
 * is rejected. Header-less non-browser clients are allowed (no ambient
 * cookie authority to abuse — they must present credentials explicitly).
 * Host comes from trustedHost(): x-forwarded-host is only believed behind a
 * declared trusted proxy / Vercel (lib/rate-limit.ts).
 */
export function sameOriginOk(req:Request):boolean{
 const sfs=req.headers.get('sec-fetch-site');
 if(sfs==='cross-site')return false;
 const host=trustedHost(req.headers);
 const origin=req.headers.get('origin');
 if(origin){
  if(!host)return false;
  try{return new URL(origin).host===host}catch{return false}
 }
 // No Origin: browsers send Origin on every POST fetch/form, so a
 // same-site Sec-Fetch-Site or a foreign Referer here means a browser
 // request whose Origin was stripped — treat as cross-origin. Truly
 // header-less non-browser clients carry no ambient cookie authority.
 if(sfs==='same-site')return false;
 const referer=req.headers.get('referer');
 if(referer&&host){try{return new URL(referer).host===host}catch{return false}}
 return true;
}
