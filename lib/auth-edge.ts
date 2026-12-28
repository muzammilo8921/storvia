/** Edge-safe auth helpers shared by middleware + lib/auth.ts + lib/auth-guard.ts.
 *  No Node/Prisma imports: safe in the edge middleware runtime. */
import {SESSION_COOKIE,SESSION_MAX_AGE_SECONDS,sessionCookieOptions} from './session-security';
import {clientIp,trustedHost} from './rate-limit';

/**
 * Session cookie name. In production the cookie uses the __Host- prefix:
 * browsers then require Secure + Path=/ + no Domain, and a sibling
 * subdomain (e.g. a seller store subdomain) cannot set/overwrite it
 * (cookie tossing / session fixation). __Host- requires Secure, so it
 * cannot be used on plain-http dev; dev keeps the legacy name.
 * The legacy name is no longer READ at all: a sibling subdomain can
 * plant a legacy-name cookie (session fixation), and any read fallback
 * — or middleware upgrade of a signature-only legacy token — cements
 * that planted token. Login/logout still clear the legacy name and
 * logout revocation still covers a presented legacy token; a browser
 * holding only a legacy cookie simply signs in again (__Host- minted).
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
  // Fail-safe: an unknown/missing role (e.g. a legacy token minted before
  // the role claim existed, upgraded by middleware) also gets Strict —
  // never downgrade a possible owner session to Lax. The next real login
  // re-mints with the DB role, restoring Lax for sellers.
  sameSite:(role==='USER'?'lax':'strict') as 'strict'|'lax',
 };
}

/** Every value presented under a cookie name, duplicates included.
 *  cookies().get() returns only the first: a host-only legacy cookie
 *  plus a Domain-scoped one planted by a sibling subdomain arrive as
 *  two same-name pairs, and logout revocation reading only the first
 *  left the second token replayable. Parse the raw header instead. */
export function cookieValues(raw:string|null|undefined,name:string):string[]{
 if(!raw)return[];
 const out:string[]=[];
 for(const part of raw.split(';')){
  const eq=part.indexOf('=');if(eq<1)continue;
  if(part.slice(0,eq).trim()!==name)continue;
  let v=part.slice(eq+1).trim();
  if(v.length>=2&&v.startsWith('"')&&v.endsWith('"'))v=v.slice(1,-1);
  try{v=decodeURIComponent(v)}catch{/* keep raw */}
  if(v)out.push(v);
 }
 return out;
}
/** Read the session token: __Host- name only, never the legacy name. */
export function readSessionToken(get:(name:string)=>string|undefined):string|undefined{
 return get(SESSION_COOKIE_EFFECTIVE);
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

/**
 * Same-origin check for cookie-authenticated / credential mutations
 * (defense in depth on top of SameSite cookies). Single implementation
 * shared by middleware (every non-GET/HEAD/OPTIONS path) and
 * lib/auth-guard sameOriginOk (auth routes), so the two can never drift.
 *
 * - Sec-Fetch-Site: cross-site is always rejected.
 * - A present Origin must match scheme AND host: comparing host alone
 *   let an http:// page on the same host (downgrade / plain-http vhost)
 *   POST into the https site with cookies attached. Scheme comes from
 *   x-forwarded-proto only behind a declared trusted proxy / Vercel
 *   (same trust rule as trustedHost), else the request URL. Only the
 *   downgrade direction is enforced (https request + non-https Origin
 *   rejected): an internal http hop behind an undeclared proxy must not
 *   false-reject a genuine https Origin.
 * - No Origin: browsers send Origin on every POST fetch/form, so a
 *   same-site Sec-Fetch-Site or a foreign Referer means a browser
 *   request whose Origin was stripped — rejected. Truly header-less
 *   non-browser clients carry no ambient cookie authority and pass
 *   (they must present credentials explicitly).
 */
function trustedProto(headers:Headers):string|null{
 const mode=(process.env.TRUST_PROXY||'').toLowerCase();
 if(mode==='0'||(!mode&&!process.env.VERCEL))return null;
 const p=headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
 return p==='https'||p==='http'?p:null;
}
function normalizeHost(host:string,scheme:string|null):string{
 // Trailing dot is the same host (example.com. == example.com): strip
 // it (before any :port) so Origin/Host identity compares canonically.
 const h=host.trim().toLowerCase().replace(/\.(?=:\d+$|$)/,'');
 if(scheme==='https'&&h.endsWith(':443'))return h.slice(0,-4);
 if(scheme==='http'&&h.endsWith(':80'))return h.slice(0,-3);
 return h;
}
export function sameOriginHeadersOk(headers:Headers,requestUrl?:string):boolean{
 const sfs=headers.get('sec-fetch-site');
 if(sfs==='cross-site')return false;
 const host=trustedHost(headers);
 let scheme=trustedProto(headers);
 if(!scheme&&requestUrl){try{scheme=new URL(requestUrl).protocol.replace(':','')}catch{}}
 const matches=(value:string):boolean=>{
  if(!host)return false;
  try{
   const u=new URL(value);
   if(scheme==='https'&&u.protocol!=='https:')return false;
   return normalizeHost(u.host,scheme)===normalizeHost(host,scheme);
  }catch{return false}
 };
 const origin=headers.get('origin');
 if(origin)return matches(origin);
 if(sfs==='same-site')return false;
 const referer=headers.get('referer');
 if(referer)return matches(referer);
 return true;
}

/** Customer session cookie, same __Host- rule as the merchant
 * session above: the legacy name is never read in production
 * (sibling-subdomain fixation closure); login/logout clear it and
 * logout revocation still covers a presented legacy token. */
export const CUSTOMER_COOKIE_LEGACY='storvia_customer';
export const CUSTOMER_COOKIE_EFFECTIVE=
 process.env.NODE_ENV==='production'?`__Host-${CUSTOMER_COOKIE_LEGACY}`:CUSTOMER_COOKIE_LEGACY;
export const CUSTOMER_COOKIE_MAX_AGE=60*60*24*30; // 30 days, matches JWT exp
export function customerCookieAttrs(maxAge:number=CUSTOMER_COOKIE_MAX_AGE){
 return {httpOnly:true,
  secure:CUSTOMER_COOKIE_EFFECTIVE.startsWith('__Host-')?true:process.env.NODE_ENV==='production',
  sameSite:'lax' as const,path:'/',maxAge,priority:'high' as const};
}
