import {createHash,timingSafeEqual} from 'node:crypto';
import {NextResponse} from 'next/server';
import {checkRateLimit,clientIp} from './rate-limit';
import {isUnusableSecretValue} from './env-placeholders';

/**
 * Unified cron gate for every /api/cron/* route (all of them).
 * Vercel Cron / external schedulers send `Authorization: Bearer $CRON_SECRET`.
 * Cron routes are exempt from the per-IP API rate limit and the same-origin
 * check (lib/rate-limit.ts, middleware.ts) because they are secret-gated,
 * so this gate must fail closed:
 *  - production + missing/short (<16 chars) CRON_SECRET -> 503, job disabled
 *    (a weak secret is never accepted as a credential in production);
 *  - whenever a secret is configured (any environment, any length) the
 *    bearer token must match it exactly -> otherwise 401;
 *  - only local/dev with NO secret configured stays open for testing.
 * Comparison hashes both sides first, so timingSafeEqual always compares
 * equal-length buffers: constant-time, no length leak, no early-exit
 * string compare.
 */
export const MIN_CRON_SECRET_LENGTH=16;

function bearerMatches(header:string|null,secret:string):boolean{
  const given=createHash('sha256').update(header??'').digest();
  const expected=createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given,expected);
}

/** Returns the error response to send, or null when the caller may proceed. */
export function cronAuthError(req:Request):NextResponse|null{
  const secret=process.env.CRON_SECRET||'';
  // A placeholder copied from .env.example is a KNOWN string: it must
  // never authenticate, however long it is (same bar as AUTH_SECRET /
  // OWNER_BOOTSTRAP_TOKEN). Disabled until a real secret is set.
  if(secret&&isUnusableSecretValue('CRON_SECRET',secret))
    return NextResponse.json(
      {error:'Cron endpoint disabled: set a strong CRON_SECRET (16+ characters).'},
      {status:503});
  if(process.env.NODE_ENV==='production'&&secret.length<MIN_CRON_SECRET_LENGTH)
    return NextResponse.json(
      {error:'Cron endpoint disabled: set a strong CRON_SECRET (16+ characters).'},
      {status:503});
  if(secret&&!bearerMatches(req.headers.get('authorization'),secret)){
    // Cron routes are exempt from the API rate limit, so failed-secret
    // guessing is throttled here: 30 failures/min/IP, then 429. The real
    // scheduler sends the right secret and never touches this bucket.
    const r=checkRateLimit(`cron-auth-fail:${clientIp(req.headers)}`,30,60_000);
    if(!r.allowed)return NextResponse.json({error:'Too many attempts.'},
      {status:429,headers:{'Retry-After':String(r.retryAfterSec)}});
    return NextResponse.json({error:'Unauthorized'},{status:401});
  }
  return null;
}
