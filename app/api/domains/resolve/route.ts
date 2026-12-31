import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {liveDomainForSlug,domainOf,domainHosts,normalizeDomain,RESERVED_SLUGS,effectiveDomainConfig,validateDomain} from '@/lib/store-domains';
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
 // dec30-next92: this duplicate of lib slugForHost is the ACTUAL
 // middleware serve path and had no lookalike check (next91 fixed
 // only the lib copy) — a legacy verified homograph/IP/platform/
 // hosting domain still served its storefront here. Revalidate the
 // host exactly as claim time does; stored status alone is not trust.
 if(!validateDomain(h,platformDomain).ok)return null;
 const candidates=[h,...domainHosts(h)].filter((v,i,a)=>a.indexOf(v)===i);
 // Cursor-paginated (see lib slugForHost): fixed take:25 could hide the
 // verified row behind expired claims, or hide a second verified row
 // and defeat the ambiguity fail-closed.
 const slugs=new Set<string>();
 let after='';
 const scanDeadline=Date.now()+10_000; // batch65: bounded public scan; throw -> 503 below, never a guessed tenant
 for(;;){
  if(Date.now()>scanDeadline)throw Object.assign(new Error('host resolve scan deadline exceeded'),{code:'SCAN_DEADLINE'});
  const stores=await prisma.store.findMany({
   where:{OR:candidates.map(c=>({settings:{contains:c,mode:'insensitive'}})),
    ...(after?{id:{gt:after}}:{})},
   select:{id:true,slug:true,settings:true},orderBy:{id:'asc'},take:500});
  for(const st of stores){
   const d=domainOf(st);
   if(d.customDomain&&domainHosts(d.customDomain).includes(h)
    &&(d.domainStatus==='verified'||d.domainStatus==='live'))slugs.add(st.slug);
  }
  if(slugs.size>1||stores.length<500)break;
  after=stores[stores.length-1].id;
 }
 return slugs.size===1?[...slugs][0]:null;
}

/* DB-amplification guard: middleware already caches resolves 5s per
 * instance, but direct/random-host traffic bypassed it and every miss
 * cost DB queries (settings-contains scan). Same 5s window here, plus
 * single-flight coalescing of concurrent identical lookups and a hard
 * map cap — a domain change still applies within ~5s, exactly as the
 * middleware cache already allowed. Failures are never cached. */
const resolveCache=new Map<string,{at:number;body:any}>();
const resolveInflight=new Map<string,Promise<any>>();
async function cachedResolve(key:string,fn:()=>Promise<any>):Promise<any>{
 const hit=resolveCache.get(key);
 if(hit&&Date.now()-hit.at<5_000)return hit.body;
 const flying=resolveInflight.get(key);
 if(flying)return flying;
 const p=fn().then(body=>{
   if(resolveCache.size>1000)resolveCache.clear();
   resolveCache.set(key,{at:Date.now(),body});
   return body;
 }).finally(()=>resolveInflight.delete(key));
 resolveInflight.set(key,p);
 return p;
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
   if(!/^[a-z0-9-]+$/.test(slug))return NextResponse.json({domain:null,exists:false},{headers});
   // exists lets middleware answer a true 404 for an unknown store slug:
   // the storefront loading shell otherwise streams a 200 before the
   // layout's notFound() can set the status (soft-404). Existence of a
   // public store slug is not private data.
   const body=await cachedResolve(`slug:${slug}`,async()=>{
    const [domain,store]=await Promise.all([liveDomainForSlug(slug),
     prisma.store.findUnique({where:{slug},select:{id:true}})]);
    return {domain,exists:!!store};
   });
   return NextResponse.json(body,{headers});
  }
  const host=(q.get('host')||'').slice(0,253);
  if(!host||!/^[a-z0-9.-]+$/i.test(host))return NextResponse.json({slug:null},{headers});
  return NextResponse.json(await cachedResolve(`host:${host.toLowerCase()}`,async()=>({slug:await slugForHostStrict(host)})),{headers});
 }catch{
  return NextResponse.json({error:'Domain lookup unavailable.'},{status:503,headers});
 }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
