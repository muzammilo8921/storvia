import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {jwtVerify} from 'jose';
import {SESSION_COOKIE,sessionSecretOrNull,sessionVerifyOptions,validSessionClaims} from './lib/session-security';
import {checkRateLimit,classifyApiRateLimit,clientIp,rateLimitHeaders} from './lib/rate-limit';

// CSRF: cookie-authenticated mutations must be same-origin (defense in depth
// on top of SameSite=Lax). Webhooks (signed) and cron (secret-gated) are
// cross-origin by design and exempt. Header-less non-browser clients carry
// no ambient cookie authority, so only a present-but-foreign Origin or
// Sec-Fetch-Site: cross-site is rejected.
function crossSiteMutation(req:NextRequest):boolean{
 const write=!['GET','HEAD','OPTIONS'].includes(req.method);
 if(!write)return false;
 if(req.nextUrl.pathname.startsWith('/api/webhooks/')||req.nextUrl.pathname.startsWith('/api/cron/'))return false;
 if(req.headers.get('sec-fetch-site')==='cross-site')return true;
 const origin=req.headers.get('origin');
 if(!origin)return false;
 const host=req.headers.get('x-forwarded-host')||req.headers.get('host');
 if(!host)return true;
 try{return new URL(origin).host!==host}catch{return true}
}

// Custom-domain / store-subdomain serving: a verified domain (or
// <slug>.<platform domain>) rewrites to /s/<slug>[/...]. Resolution goes
// through /api/domains/resolve (Node runtime + Prisma; middleware is edge)
// and is cached per instance for 5 minutes. Only verified domains resolve —
// an unverified claim can never hijack traffic (lib/store-domains.ts).
const domainCache=new Map<string,{slug:string|null,at:number}>();
function isPlatformHost(host:string):boolean{
 const platform=(process.env.NEXT_PUBLIC_PLATFORM_DOMAIN||'storvia.app').toLowerCase();
 return host==='localhost'||host.endsWith('.localhost')||host.endsWith('.vercel.app')
  ||host===platform||host===`www.${platform}`||/^\d+\.\d+\.\d+\.\d+$/.test(host);
}
async function slugForRequestHost(req:NextRequest,host:string):Promise<string|null>{
 const hit=domainCache.get(host);
 if(hit&&Date.now()-hit.at<300_000)return hit.slug;
 let slug:string|null=null;
 try{
  const url=new URL('/api/domains/resolve',req.url);
  url.searchParams.set('host',host);
  const r=await fetch(url,{headers:{'x-storvia-resolve':'1'}});
  if(r.ok){const d=await r.json().catch(()=>null);slug=typeof d?.slug==='string'?d.slug:null;}
 }catch{/* fail open to platform site, never to another store */}
 if(domainCache.size>500)domainCache.clear();
 domainCache.set(host,{slug,at:Date.now()});
 return slug;
}

export async function middleware(req:NextRequest){
 const path=req.nextUrl.pathname;
 if(path.startsWith('/api/')){
  if(crossSiteMutation(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
  // Baseline per-IP rate limit for every API route (strict per-email/user
  // limits still apply inside sensitive routes via lib/auth.ts rateLimit).
  const rule=classifyApiRateLimit(path,req.method);
  if(!rule)return NextResponse.next();
  const r=checkRateLimit(`api:${rule.bucket}:${clientIp(req.headers)}`,rule.limit,rule.windowMs);
  if(!r.allowed)return NextResponse.json({error:'Too many requests. Please try again later.'},{status:429,headers:rateLimitHeaders(r)});
  const res=NextResponse.next();
  for(const[k,v]of Object.entries(rateLimitHeaders(r)))res.headers.set(k,v);
  return res;
 }
 if(path==='/dashboard'||path.startsWith('/dashboard/')||path==='/onboarding'||path.startsWith('/onboarding/')||path==='/owner'||path.startsWith('/owner/')){
  const token=req.cookies.get(SESSION_COOKIE)?.value;
  let ok=false;
  const secret=sessionSecretOrNull(); // null in prod without strong AUTH_SECRET => fail closed
  if(token&&token.length<=4096&&secret){try{const {payload}=await jwtVerify(token,secret,sessionVerifyOptions);ok=validSessionClaims(payload as any)}catch{}}
  if(!ok){const isOwnerPath=path==='/owner'||path.startsWith('/owner/');const url=new URL(isOwnerPath?'/owner-login':'/login',req.url);if(!isOwnerPath)url.searchParams.set('next',path);return NextResponse.redirect(url)}
  return NextResponse.next();
 }
 // Storefront on its own host. Skip paths that already address a store so
 // internal /s/<slug> links keep working on that host.
 const platformPath=/^\/(login|signup|owner-login|owner|dashboard|onboarding|blog|docs|faq|features|pricing|support|terms|forgot-password)(\/|$)/.test(path);
 if((req.method==='GET'||req.method==='HEAD')&&!platformPath&&!path.startsWith('/s/')&&!path.startsWith('/_next/')){
  const host=(req.headers.get('x-forwarded-host')||req.headers.get('host')||'').split(':')[0].toLowerCase();
  if(host&&!isPlatformHost(host)){
   const slug=await slugForRequestHost(req,host);
   if(slug&&/^[a-z0-9-]+$/.test(slug)){
    const url=req.nextUrl.clone();
    url.pathname=`/s/${slug}${path==='/'?'':path}`;
    return NextResponse.rewrite(url);
   }
  }
 }
 return NextResponse.next();
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:webp|png|jpg|jpeg|gif|svg|ico|css|js|map|txt|xml|json|woff2?)$).*)']};
