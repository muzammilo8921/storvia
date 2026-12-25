import {NextResponse} from 'next/server';
import {slugForHost,liveDomainForSlug} from '@/lib/store-domains';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only resolution. ?host= -> slug ONLY for a DNS-verified custom
// domain (or twin) / <slug>.<platform domain>. ?slug= -> live custom domain
// for the canonical /s/<slug> 301. Mappings are public by nature (the
// domain itself points here); no store data leaks. A lookup FAILURE is 503,
// distinct from unknown host (slug:null) so middleware can 404 unknown
// hosts without taking verified domains down on a DB hiccup.
async function GETHandler(req:Request){
 // Exempt from the middleware API limit (middleware-internal), so throttle
 // here: generous for cached middleware lookups, caps direct DB hammering.
 if(!checkRateLimit(`resolve-domains:${clientIp(req.headers)}`,1200,60_000).allowed)
  return NextResponse.json({error:'Too many requests.'},{status:429});
 const q=new URL(req.url).searchParams;
 const headers={'Cache-Control':'public, max-age=60, stale-while-revalidate=300'};
 try{
  if(q.get('slug')!==null){
   const slug=(q.get('slug')||'').slice(0,40);
   if(!/^[a-z0-9-]+$/.test(slug))return NextResponse.json({domain:null},{headers});
   return NextResponse.json({domain:await liveDomainForSlug(slug)},{headers});
  }
  const host=(q.get('host')||'').slice(0,253);
  if(!host||!/^[a-z0-9.-]+$/i.test(host))return NextResponse.json({slug:null},{headers});
  return NextResponse.json({slug:await slugForHost(host)},{headers});
 }catch{
  return NextResponse.json({error:'Domain lookup unavailable.'},{status:503});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
