import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {jwtVerify} from 'jose';
import {sessionSecretOrNull,sessionVerifyOptions,validSessionClaims,SESSION_MAX_AGE_SECONDS} from './lib/session-security';
import {checkRateLimit,classifyApiRateLimit,rateLimitHeaders,trustedHost} from './lib/rate-limit';
import {SESSION_COOKIE_EFFECTIVE,SESSION_COOKIE_LEGACY,sessionCookieAttrs,readSessionToken,hasSessionCookie,sameOriginHeadersOk,trustedClientIp,CUSTOMER_COOKIE_EFFECTIVE,CUSTOMER_COOKIE_LEGACY,CUSTOMER_COOKIE_MAX_AGE,customerCookieAttrs} from './lib/auth-edge';

// CSRF: every non-GET/HEAD/OPTIONS request must be same-origin
// (scheme+host, lib/auth-edge sameOriginHeadersOk) unless it carries no
// ambient cookie authority. Exemptions are exact route shapes, never
// broad prefixes, so a future cookie-authenticated route under one of
// these trees is not silently exempted:
//  - signed payment/billing webhooks (signature verified server-side)
//  - secret-gated cron jobs (/api/owner/cron is cookie-authenticated
//    and is NOT exempt — it does not match the single-segment shape)
//  - signed-token unsubscribe POSTs (RFC 8058 one-click from mail
//    clients is cross-site by design; the token is the credential)
//  - Authorization-header API calls with NO session cookie present
//    (explicit credential, nothing ambient to abuse; if a session
//    cookie rides along, the same-origin check still applies)
const CSRF_EXEMPT=/^\/api\/(webhooks\/(payments|billing)\/[^/]+|cron\/[^/]+|newsletter\/unsubscribe|s\/[^/]+\/unsubscribe)$/;
function crossSiteMutation(req:NextRequest):boolean{
 const write=!['GET','HEAD','OPTIONS'].includes(req.method);
 if(!write)return false;
 if(CSRF_EXEMPT.test(req.nextUrl.pathname))return false;
 if(req.headers.get('authorization')&&!hasSessionCookie(n=>req.cookies.get(n)?.value))return false;
 return !sameOriginHeadersOk(req.headers,req.url);
}
// Auth/dashboard/owner responses (API + pages) must never be stored by
// browsers or shared caches. next.config sets this for the API prefixes
// too; middleware is the guarantee for pages, redirects and errors.
// v1 = API-key customer/order data; domains = member state + TXT token;
// support/my-stores/stores/newsletter + shopper account/loyalty/checkout/
// track/returns/gift-card/discount/recover/download/unsubscribe carry PII,
// balances or bearer-token state — same private,no-store guarantee, so a
// browser/shared cache can never replay one person's response to another.
const SENSITIVE_API=/^\/api\/(auth|dashboard|owner|v1|domains|support|my-stores|stores|newsletter)(\/|$)|^\/api\/s\/[^/]+\/(account|loyalty|subscriptions|checkout|track|returns|gift-card|discount|recover|download|unsubscribe)(\/|$)/;
const SENSITIVE_PAGE=/^\/(dashboard|owner|onboarding)(\/|$)/;
function noStore(res:NextResponse,path:string):NextResponse{
 if(SENSITIVE_API.test(path)||SENSITIVE_PAGE.test(path))
  res.headers.set('cache-control','private, no-store');
 return res;
}
// Upgrade a valid pre-__Host- legacy session cookie in place: same
// token, __Host- name, legacy cleared. Signature/claims are verified
// here; DB revocation (tokenVersion) is still enforced by getUser, so
// upgrading a revoked token grants nothing. Restrictions:
//  - Safe methods only, never /api/auth/*: login/logout/reset set or
//    clear the session cookie in the handler, and a middleware
//    Set-Cookie for the OLD token on the same response could win the
//    duplicate-header race and resurrect the previous session.
//  - Configured platform host only (platform domain / www / APP_URL
//    host / localhost): isPlatformHost's *.vercel.app + bare-IP
//    wildcard is for page routing, far too broad for minting a
//    __Host- session cookie; never on a seller's custom domain.
//    Without a configured host the upgrade simply waits for the next
//    login, which mints __Host- directly (legacy read fallback keeps
//    the session working meanwhile).
//  - Cookie lifetime = the JWT's remaining life, never a fresh 7 days.
//  - SameSite: OWNER and unknown-role legacy tokens get Strict
//    (sessionCookieAttrs fail-safe); only an explicit USER gets Lax.
function isUpgradeHost(host:string):boolean{
 const platform=(process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'').toLowerCase();
 const origin=platformOrigin();
 let appHost='';try{appHost=origin?new URL(origin).hostname:''}catch{}
 return host==='localhost'||host.endsWith('.localhost')
  ||(platform!==''&&(host===platform||host===`www.${platform}`))
  ||(appHost!==''&&host===appHost);
}
async function upgradeLegacyCookie(req:NextRequest,res:NextResponse):Promise<NextResponse>{
 if(SESSION_COOKIE_EFFECTIVE===SESSION_COOKIE_LEGACY)return res;
 if(req.method!=='GET'&&req.method!=='HEAD')return res;
 if(req.nextUrl.pathname.startsWith('/api/auth/'))return res;
 if(req.cookies.get(SESSION_COOKIE_EFFECTIVE)?.value)return res;
 const legacy=req.cookies.get(SESSION_COOKIE_LEGACY)?.value;
 if(!legacy||legacy.length>4096)return res;
 const host=(trustedHost(req.headers)||'').split(':')[0].toLowerCase();
 if(!host||!isUpgradeHost(host))return res;
 const secret=sessionSecretOrNull();
 if(!secret)return res;
 try{
  const {payload}=await jwtVerify(legacy,secret,sessionVerifyOptions);
  if(!validSessionClaims(payload as any))return res;
  const role=typeof (payload as any).role==='string'?(payload as any).role:null;
  const remaining=typeof payload.exp==='number'
   ?Math.max(0,Math.min(SESSION_MAX_AGE_SECONDS,payload.exp-Math.floor(Date.now()/1000)))
   :SESSION_MAX_AGE_SECONDS;
  if(remaining<=0)return res;
  res.cookies.set(SESSION_COOKIE_EFFECTIVE,legacy,sessionCookieAttrs(remaining,role));
  res.cookies.set(SESSION_COOKIE_LEGACY,'',sessionCookieAttrs(0,role));
 }catch{/* invalid legacy token: leave it, getUser rejects it */}
 return res;
}

// Custom-domain / store-subdomain serving (jan batch 11, parity 17 B13-B15):
// a verified domain (or <slug>.<platform domain>) rewrites to /s/<slug>[/...].
// Resolution goes through /api/domains/resolve (Node runtime + Prisma;
// middleware is edge), cached only 5 s in-instance (mutations in another
// instance cannot invalidate this Map; resolve APIs + redirect responses
// are no-store, so a disconnect/change/redirect edit stops applying
// within seconds, never a CDN/browser stale window). Only verified
// domains resolve — an unverified claim can never hijack traffic, and an
// UNKNOWN host gets a plain 404, never the platform homepage or another
// store. A lookup failure is 503 (retry), distinct from unknown.
const domainCache=new Map<string,{slug:string|null,expires:number}>();
const liveDomainCache=new Map<string,{domain:string|null,exists:boolean|null,expires:number}>();
function platformOrigin():string{
 const raw=process.env.NEXT_PUBLIC_APP_URL||process.env.APP_URL||process.env.NEXT_PUBLIC_URL||'';
 try{if(raw)return new URL(raw).origin}catch{}
 // Only trust the platform domain as origin when explicitly configured;
 // the storvia.app default may not be a real host yet.
 return process.env.NEXT_PUBLIC_PLATFORM_DOMAIN?`https://${process.env.NEXT_PUBLIC_PLATFORM_DOMAIN.toLowerCase()}`:'';
}
function isPlatformHost(host:string):boolean{
 const platform=(process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'storvia.app').toLowerCase();
 const origin=platformOrigin();
 let appHost='';try{appHost=origin?new URL(origin).hostname:''}catch{}
 return host==='localhost'||host.endsWith('.localhost')||host.endsWith('.vercel.app')
  ||host===platform||host===`www.${platform}`||(appHost!==''&&host===appHost)
  ||/^\d+\.\d+\.\d+\.\d+$/.test(host);
}
// Every resolve lookup is time-boxed: a hung DB/API must never hang the
// page behind middleware. Callers fail open where that is safe (canonical
// redirect, URL redirects — serve the page); custom-host slug resolution
// alone stays 503 on failure, because failing open there would serve the
// platform homepage (and its cookies) on a seller's domain.
async function fetchResolve(url:URL):Promise<Response>{
 const ctrl=new AbortController();
 const timer=setTimeout(()=>ctrl.abort(),2000);
 try{return await fetch(url,{headers:{'x-storvia-resolve':'1'},signal:ctrl.signal,cache:'no-store'});}
 finally{clearTimeout(timer);}
}
async function resolveViaApi(req:NextRequest,params:Record<string,string>):Promise<{data:any,failed:boolean}>{
 try{
  const url=new URL('/api/domains/resolve',req.url);
  for(const[k,v]of Object.entries(params))url.searchParams.set(k,v);
  const r=await fetchResolve(url);
  if(!r.ok)return{data:null,failed:true};
  return{data:await r.json().catch(()=>null),failed:false};
 }catch{return{data:null,failed:true}}
}
async function slugForRequestHost(req:NextRequest,host:string):Promise<{slug:string|null,failed:boolean}>{
 const hit=domainCache.get(host);
 if(hit&&Date.now()<hit.expires)return{slug:hit.slug,failed:false};
 const{data,failed}=await resolveViaApi(req,{host});
 if(failed)return{slug:null,failed:true}; // never cache failures
 const slug=typeof data?.slug==='string'?data.slug:null;
 if(domainCache.size>500)domainCache.clear();
 domainCache.set(host,{slug,expires:Date.now()+5_000});
 return{slug,failed:false};
}
async function liveDomainForRequestSlug(req:NextRequest,slug:string):Promise<{domain:string|null,exists:boolean|null}>{
 const hit=liveDomainCache.get(slug);
 if(hit&&Date.now()<hit.expires)return hit;
 const{data,failed}=await resolveViaApi(req,{slug});
 // Lookup failure: exists=null (unknown) — fail open and serve the page
 // (its own notFound still answers), never 404 a real store on a DB hiccup.
 if(failed)return{domain:null,exists:null};
 const domain=typeof data?.domain==='string'?data.domain:null;
 const exists=typeof data?.exists==='boolean'?data.exists:null;
 if(liveDomainCache.size>500)liveDomainCache.clear();
 liveDomainCache.set(slug,{domain,exists,expires:Date.now()+5_000});
 return{domain,exists};
}
const plain=(status:number,text:string)=>new NextResponse(text,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});

// URL redirects (FEATURE-PARITY §12): exact store-relative paths, resolved
// via /api/redirects/resolve (Node+Prisma), cached 5s per instance
// (positive and negative), fail-open. Resolve + redirect responses are
// no-store so edits/deletes apply within seconds, not a stale window. Live-route guard at save time means a
// redirect can never shadow a live page, so serving is unconditional.
const redirectCache=new Map<string,{to:string|null,code:number,at:number}>();
async function redirectFor(req:NextRequest,slug:string,relPath:string){
 const key=slug+'\n'+relPath;
 const hit=redirectCache.get(key);
 if(hit&&Date.now()-hit.at<5_000)return hit.to?{to:hit.to,code:hit.code}:null;
 let out:{to:string,code:number}|null=null;
 try{
  const url=new URL('/api/redirects/resolve',req.url);
  url.searchParams.set('store',slug);url.searchParams.set('path',relPath);
  const r=await fetchResolve(url);
  if(!r.ok)return null; // fail open, and never cache a failure as "no redirect"
  const d=await r.json().catch(()=>null);
  if(d?.redirect?.toPath)out={to:String(d.redirect.toPath),code:d.redirect.statusCode===302?302:301};
 }catch{return null;/* fail open (incl. timeout): serve the page (or its 404), never block */}
 if(redirectCache.size>2000)redirectCache.clear();
 redirectCache.set(key,{to:out?.to||null,code:out?.code||301,at:Date.now()});
 return out;
}
function redirectResponse(req:NextRequest,prefix:string,r:{to:string,code:number}){
 const dest=/^https:\/\//i.test(r.to)?r.to:(prefix+(r.to==='/'?'':r.to)||'/');
 const url=new URL(dest,req.url);
 // Preserve query string (utm etc.) unless the target already carries one.
 if(!url.search&&req.nextUrl.search)url.search=req.nextUrl.search;
 const res=NextResponse.redirect(url,r.code);
 res.headers.set('cache-control','no-store');
 return res;
}
const noStoreRedirect=(url:URL,code=301)=>{const r=NextResponse.redirect(url,code);r.headers.set('cache-control','no-store');return r};

async function middlewareInner(req:NextRequest){
 const path=req.nextUrl.pathname;
 // CSRF on every non-GET/HEAD/OPTIONS path (API + page POSTs), except
 // signed webhooks / secret-gated cron (see crossSiteMutation).
 if(crossSiteMutation(req))
  return noStore(NextResponse.json({error:'Cross-site request blocked.'},{status:403}),path);
 if(path.startsWith('/api/')){
  // Baseline per-IP rate limit for every API route (strict per-email/user
  // limits still apply inside sensitive routes via lib/auth.ts rateLimit).
  // IP comes from a trusted header only (lib/auth-edge trustedClientIp).
  const rule=classifyApiRateLimit(path,req.method);
  if(!rule)return noStore(await upgradeLegacyCookie(req,NextResponse.next()),path);
  const r=checkRateLimit(`api:${rule.bucket}:${trustedClientIp(req.headers)}`,rule.limit,rule.windowMs);
  if(!r.allowed)return noStore(NextResponse.json({error:'Too many requests. Please try again later.'},{status:429,headers:rateLimitHeaders(r)}),path);
  const res=NextResponse.next();
  for(const[k,v]of Object.entries(rateLimitHeaders(r)))res.headers.set(k,v);
  return noStore(await upgradeLegacyCookie(req,res),path);
 }
 // Platform pages on a custom domain redirect to the platform host
 // BEFORE auth handling, so login/session cookies never land on the
 // seller's domain (parity 17 B15).
 {
  const h=(trustedHost(req.headers)||'').split(':')[0].toLowerCase();
  if(h&&!isPlatformHost(h)&&/^\/(login|signup|owner-login|owner|dashboard|onboarding|blog|docs|faq|features|pricing|support|terms|forgot-password)(\/|$)/.test(path)){
   const origin=platformOrigin();
   if(origin)return noStoreRedirect(new URL(path+req.nextUrl.search,origin),301);
   return plain(404,'Not found. Sign in on the Storvia platform address.');
  }
 }
 if(path==='/dashboard'||path.startsWith('/dashboard/')||path==='/onboarding'||path.startsWith('/onboarding/')||path==='/owner'||path.startsWith('/owner/')){
  const token=readSessionToken(n=>req.cookies.get(n)?.value);
  let ok=false;
  const secret=sessionSecretOrNull(); // null in prod without strong AUTH_SECRET => fail closed
  if(token&&token.length<=4096&&secret){try{const {payload}=await jwtVerify(token,secret,sessionVerifyOptions);ok=validSessionClaims(payload as any)}catch{}}
  if(!ok){const isOwnerPath=path==='/owner'||path.startsWith('/owner/');const url=new URL(isOwnerPath?'/owner-login':'/login',req.url);if(!isOwnerPath)url.searchParams.set('next',path);return noStore(NextResponse.redirect(url),path)}
  // Server layouts gate sensitive pages by path; overwrite any client-sent
  // x-pathname so it can never be spoofed.
  const reqHeaders=new Headers(req.headers);reqHeaders.set('x-pathname',path);
  return noStore(await upgradeLegacyCookie(req,NextResponse.next({request:{headers:reqHeaders}})),path);
 }
 const getHead=req.method==='GET'||req.method==='HEAD';
 // Confirmation is proof-only: the signed ?proof= token is the credential,
 // never a bare ?email= (order numbers are time+24-bit-random, so email +
 // approximate order time was a brute-forceable oracle with no rate limit
 // on this page). Strip email before the page can honour it — also keeps
 // the address out of history/logs/referrers. Checkout and payment-success
 // links already carry proof; email-only visitors land on the page's
 // "link not working / track instead" state. Covers the custom-domain
 // shape (/confirmation) as well as /s/<slug>/confirmation.
 if(getHead&&(/^\/(s\/[a-zA-Z0-9-]+\/)?confirmation\/?$/.test(path))
  &&req.nextUrl.searchParams.has('email')){
  const url=req.nextUrl.clone();url.searchParams.delete('email');
  return noStoreRedirect(url,302);
 }
 const host=(trustedHost(req.headers)||'').split(':')[0].toLowerCase();
 const customHost=Boolean(host)&&!isPlatformHost(host)&&!path.startsWith('/_next/');
 const platformPath=/^\/(login|signup|owner-login|owner|dashboard|onboarding|blog|docs|faq|features|pricing|support|terms|forgot-password)(\/|$)/.test(path);
 // Dashboard/auth/platform pages live on the platform host only: on a
 // custom domain they redirect there instead of setting session cookies
 // on the seller's domain (parity 17 B15).
 if(customHost&&platformPath){
  const origin=platformOrigin();
  if(origin)return noStoreRedirect(new URL(path+req.nextUrl.search,origin),301);
  return plain(404,'Not found. Sign in on the Storvia platform address.');
 }
 // Canonical: /s/<slug> on the platform host 301s to the store's live
 // custom domain (no duplicate-content split). A session cookie means the
 // seller is previewing — keep them on the platform address.
 const storeMatch=getHead?path.match(/^\/s\/([a-zA-Z0-9-]+)(\/.*)?$/):null;
 if(storeMatch&&!customHost){
  const slugLower=storeMatch[1].toLowerCase();
  const{domain,exists}=await liveDomainForRequestSlug(req,slugLower);
  // Alternate casing of a real slug canonicalises instead of soft-404.
  if(exists&&storeMatch[1]!==slugLower)
   return noStoreRedirect(new URL(`/s/${slugLower}${storeMatch[2]||''}`+req.nextUrl.search,req.url),301);
  // Unknown store: true 404, not the streamed loading shell's soft-404
  // 200. Rewrite to a route that does not exist so the pretty root
  // not-found page answers with a real 404 status. exists=null (lookup
  // failed) fails open below.
  if(exists===false&&!/\.(xml|txt)$/.test(path)){
   const url=req.nextUrl.clone();url.pathname='/__storvia_store_not_found__';url.search='';
   const res=NextResponse.rewrite(url);res.headers.set('cache-control','no-store');
   return res;
  }
  if(domain&&/^[a-z0-9.-]+$/.test(domain)
   &&!readSessionToken(n=>req.cookies.get(n)?.value)){
   const rest=storeMatch[2]&&storeMatch[2]!=='/'?storeMatch[2]:'/';
   return noStoreRedirect(new URL(rest+req.nextUrl.search,`https://${domain}`),301);
  }
 }
 // Redirects on the platform storefront address: /s/<slug>/<old-path>.
 if(storeMatch&&storeMatch[2]&&storeMatch[2]!=='/'&&!customHost){
  const r=await redirectFor(req,storeMatch[1],storeMatch[2]);
  if(r)return redirectResponse(req,`/s/${storeMatch[1]}`,r);
 }
 // Storefront on its own host (all methods: server actions POST to the
 // page path on the custom domain too).
 if(customHost&&!platformPath){
  const{slug,failed}=await slugForRequestHost(req,host);
  if(failed)return plain(503,'Store lookup unavailable. Try again in a moment.');
  if(!slug||!/^[a-z0-9-]+$/.test(slug))return plain(404,'This domain is not connected to a Storvia store.');
  // /s/<slug> paths on the custom host: own slug -> clean canonical path,
  // another store's slug -> 404 (never serve store B on store A's domain).
  const ownMatch=path.match(/^\/s\/([a-z0-9-]+)(\/.*)?$/);
  if(ownMatch){
   if(ownMatch[1]!==slug)return plain(404,'Not found.');
   if(getHead)return noStoreRedirect(new URL((ownMatch[2]||'/')+req.nextUrl.search,req.url),301);
  }
  if(path==='/sitemap.xml'||path==='/robots.txt'){
   const url=req.nextUrl.clone();url.pathname=`/s/${slug}${path}`;
   return NextResponse.rewrite(url);
  }
  if(getHead&&path!=='/'&&!ownMatch){
   const r=await redirectFor(req,slug,path);
   if(r)return redirectResponse(req,'',r);
  }
  const url=req.nextUrl.clone();
  url.pathname=ownMatch?path:`/s/${slug}${path==='/'?'':path}`;
  return NextResponse.rewrite(url);
 }
 return noStore(await upgradeLegacyCookie(req,NextResponse.next()),path);
}
// Customer legacy-cookie upgrade, applied to EVERY response shape
// (storefront page, custom-domain rewrite, canonical redirect): the
// merchant upgrade above only ran on platform/API paths, and the
// customer cookie had no upgrade at all — its legacy name stayed
// readable indefinitely, so a sibling subdomain could keep planting
// a legacy-name customer token (session fixation) after the __Host-
// deploy. Same rules as the merchant upgrade: safe methods only,
// never the account API (login/logout set/clear the cookie there and
// a middleware Set-Cookie for the old token could resurrect it),
// signature+claims verified, lifetime = JWT remaining life, DB
// revocation (tokenVersion) still enforced by getCustomerSession.
// No platform-host restriction: customer sessions legitimately live
// on seller custom domains too, and the token is store-scoped.
async function upgradeLegacyCustomerCookie(req:NextRequest,res:NextResponse):Promise<NextResponse>{
 if(CUSTOMER_COOKIE_EFFECTIVE===CUSTOMER_COOKIE_LEGACY)return res;
 if(req.method!=='GET'&&req.method!=='HEAD')return res;
 if(/^\/api\/s\/[^/]+\/account(\/|$)/.test(req.nextUrl.pathname))return res;
 if(res.status>=400)return res;
 if(req.cookies.get(CUSTOMER_COOKIE_EFFECTIVE)?.value)return res;
 const legacy=req.cookies.get(CUSTOMER_COOKIE_LEGACY)?.value;
 if(!legacy||legacy.length>4096)return res;
 const secret=sessionSecretOrNull();
 if(!secret)return res;
 try{
  const {payload}=await jwtVerify(legacy,secret,
   {algorithms:['HS256'],issuer:'storvia',audience:'storvia-customer',
    clockTolerance:30,maxTokenAge:`${CUSTOMER_COOKIE_MAX_AGE}s`});
  if(typeof payload.sub!=='string'||!payload.sub
   ||typeof payload.storeId!=='string'||!payload.storeId
   ||!Number.isInteger(payload.tv))return res;
  const remaining=typeof payload.exp==='number'
   ?Math.max(0,Math.min(CUSTOMER_COOKIE_MAX_AGE,payload.exp-Math.floor(Date.now()/1000)))
   :CUSTOMER_COOKIE_MAX_AGE;
  if(remaining<=0)return res;
  res.cookies.set(CUSTOMER_COOKIE_EFFECTIVE,legacy,customerCookieAttrs(remaining));
  res.cookies.set(CUSTOMER_COOKIE_LEGACY,'',customerCookieAttrs(0));
 }catch{/* invalid legacy token: leave it, getCustomerSession rejects it */}
 return res;
}
export async function middleware(req:NextRequest){
 return upgradeLegacyCustomerCookie(req,await middlewareInner(req));
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:webp|png|jpg|jpeg|gif|svg|ico|css|js|map|txt|xml|json|woff2?)$).*)','/sitemap.xml','/robots.txt']};
