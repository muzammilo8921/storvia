import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {liveDomainForSlug,domainOf,domainHosts,normalizeDomain,RESERVED_SLUGS,effectiveDomainConfig} from '@/lib/store-domains';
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
//
// Cache: NO HTTP caching at all. The old `public, max-age=60,
// stale-while-revalidate=300` let a CDN/browser keep serving a disconnected
// or moved domain to the OLD tenant for up to ~6 minutes after removal or
// change. Resolution must reflect the DB claim the moment it changes;
// middleware's own short in-memory cache is the only cache layer.
const headers={'Cache-Control':'no-store'};

/** Host -> slug, failing CLOSED on ambiguity: if legacy duplicate claims
 *  (pre-lock race) left two stores verified for the same host, serving
 *  either one risks the wrong tenant — resolve to null (404) instead of
 *  picking whichever row the DB returns first. */
async function slugForHostStrict(host:string):Promise<string|null>{
 const h=normalizeDomain(host);if(!h||h==='localhost')return null;
 const {platformDomain}=await effectiveDomainConfig();
 if(h.endsWith(`.${platformDomain}`)){
  const slug=h.slice(0,-platformDomain.length-1);
  if(RESERVED_SLUGS.has(slug)||slug.includes('.'))return null;
  const store=await prisma.store.findUnique({where:{slug},select:{slug:true}});
  return store?.slug||null;
 }
 const candidates=[h,...domainHosts(h)].filter((v,i,a)=>a.indexOf(v)===i);
 const stores=await prisma.store.findMany({
  where:{OR:candidates.map(c=>({settings:{contains:`"customDomain":"${c}"`}}))},
  select:{slug:true,settings:true}});
 const slugs=new Set<string>();
 for(const st of stores){
  const d=domainOf(st);
  if(d.customDomain&&domainHosts(d.customDomain).includes(h)
   &&(d.domainStatus==='verified'||d.domainStatus==='live'))slugs.add(st.slug);
 }
 return slugs.size===1?[...slugs][0]:null;
}

async function GETHandler(req:Request){
 // Exempt from the middleware API limit (middleware-internal), so throttle
 // here: generous for cached middleware lookups, caps direct DB hammering.
 if(!checkRateLimit(`resolve-domains:${clientIp(req.headers)}`,1200,60_000).allowed)
  return NextResponse.json({error:'Too many requests.'},{status:429,headers});
 const q=new URL(req.url).searchParams;
 try{
  if(q.get('slug')!==null){
   const slug=(q.get('slug')||'').slice(0,40);
   if(!/^[a-z0-9-]+$/.test(slug))return NextResponse.json({domain:null},{headers});
   return NextResponse.json({domain:await liveDomainForSlug(slug)},{headers});
  }
  const host=(q.get('host')||'').slice(0,253);
  if(!host||!/^[a-z0-9.-]+$/i.test(host))return NextResponse.json({slug:null},{headers});
  return NextResponse.json({slug:await slugForHostStrict(host)},{headers});
 }catch{
  return NextResponse.json({error:'Domain lookup unavailable.'},{status:503,headers});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
