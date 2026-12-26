/** Edge-safe auth helpers shared by middleware + lib/auth.ts + lib/auth-guard.ts.
 *  No Node/Prisma imports: safe in the edge middleware runtime. */
import {SESSION_COOKIE,SESSION_MAX_AGE_SECONDS,sessionCookieOptions} from './session-security';
import {clientIp} from './rate-limit';

/**
 * Session cookie name. In production the cookie uses the __Host- prefix:
 * browsers then require Secure + Path=/ + no Domain, and a sibling
 * subdomain (e.g. a seller store subdomain) cannot set/overwrite it
 * (cookie tossing / session fixation). __Host- requires Secure, so it
 * cannot be used on plain-http dev; dev keeps the legacy name.
 * Migration: the legacy name is still READ (fallback only, when no
 * __Host- cookie is present) so existing sessions survive the deploy;
 * middleware upgrades a valid legacy cookie to __Host- and clears the
 * legacy one, and login/logout clear it too. Remove the fallback once
 * pre-deploy cookies have expired (<= SESSION_MAX_AGE_SECONDS).
 */
export const SESSION_COOKIE_LEGACY=SESSION_COOKIE;
export const SESSION_COOKIE_EFFECTIVE=
 process.env.NODE_ENV==='production'?`__Host-${SESSION_COOKIE}`:SESSION_COOKIE;

export function sessionCookieAttrs(maxAge:number=SESSION_MAX_AGE_SECONDS,role?:string|null){
 return {
  ...sessionCookieOptions(maxAge),
  // __Host- is rejected by browsers without Secure; enforce it whenever
  // the prefixed name is in use (production options already set it).
  secure:SESSION_COOKIE_EFFECTIVE.startsWith('__Host-')?true:sessionCookieOptions(maxAge).secure,
  // Owner sessions get SameSite=Strict (never sent on cross-site
  // navigation); sellers keep Lax so storefront->dashboard links work.
  sameSite:(role==='OWNER'?'strict':'lax') as 'strict'|'lax',
 };
}

/** Read the session token from a cookie getter, __Host- first, legacy fallback. */
export function readSessionToken(get:(name:string)=>string|undefined):string|undefined{
 return get(SESSION_COOKIE_EFFECTIVE)||
  (SESSION_COOKIE_EFFECTIVE!==SESSION_COOKIE_LEGACY?get(SESSION_COOKIE_LEGACY):undefined);
}
export function hasSessionCookie(get:(name:string)=>string|undefined):boolean{
 return !!readSessionToken(get);
}

/**
 * Rate-limit client IP from a trusted header only. lib/rate-limit
 * clientIp() already prefers platform headers (x-vercel-forwarded-for /
 * x-real-ip on Vercel, cf-connecting-ip behind declared Cloudflare) and
 * otherwise the LAST x-forwarded-for entry (appended by the nearest
 * proxy; the first entry is client-supplied and spoofable). Residual
 * hole: production with NO declared trusted proxy (no TRUST_PROXY, not
 * Vercel) is directly exposed, so any x-forwarded-for is client-forged —
 * ignore it there and bucket everyone as 'direct' rather than letting
 * attackers mint fresh rate-limit buckets by rotating the header.
 * Declaring TRUST_PROXY (or running on Vercel) re-enables header trust.
 * Dev keeps header behaviour so local tests can simulate distinct IPs.
 */
export function trustedClientIp(headers:Headers):string{
 const mode=(process.env.TRUST_PROXY||'').toLowerCase();
 if(process.env.NODE_ENV==='production'&&!mode&&!process.env.VERCEL)return 'direct';
 return clientIp(headers);
}
