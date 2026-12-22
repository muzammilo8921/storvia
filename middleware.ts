import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {jwtVerify} from 'jose';
import {SESSION_COOKIE,sessionSecretOrNull,sessionVerifyOptions,validSessionClaims} from './lib/session-security';
import {checkRateLimit,classifyApiRateLimit,clientIp,rateLimitHeaders} from './lib/rate-limit';
export async function middleware(req:NextRequest){
 // Baseline per-IP rate limit for every API route (strict per-email/user
 // limits still apply inside sensitive routes via lib/auth.ts rateLimit).
 if(req.nextUrl.pathname.startsWith('/api/')){
  const rule=classifyApiRateLimit(req.nextUrl.pathname,req.method);
  if(!rule)return NextResponse.next();
  const r=checkRateLimit(`api:${rule.bucket}:${clientIp(req.headers)}`,rule.limit,rule.windowMs);
  if(!r.allowed)return NextResponse.json({error:'Too many requests. Please try again later.'},{status:429,headers:rateLimitHeaders(r)});
  const res=NextResponse.next();
  for(const[k,v]of Object.entries(rateLimitHeaders(r)))res.headers.set(k,v);
  return res;
 }
 const token=req.cookies.get(SESSION_COOKIE)?.value;
 let ok=false;
 const secret=sessionSecretOrNull(); // null in prod without strong AUTH_SECRET => fail closed
 if(token&&token.length<=4096&&secret){try{const {payload}=await jwtVerify(token,secret,sessionVerifyOptions);ok=validSessionClaims(payload as any)}catch{}}
 if(!ok){const isOwnerPath=req.nextUrl.pathname==='/owner'||req.nextUrl.pathname.startsWith('/owner/');const url=new URL(isOwnerPath?'/owner-login':'/login',req.url);if(!isOwnerPath)url.searchParams.set('next',req.nextUrl.pathname);return NextResponse.redirect(url)}
 return NextResponse.next();
}
export const config={matcher:['/dashboard/:path*','/onboarding/:path*','/owner/:path*','/api/:path*']};
