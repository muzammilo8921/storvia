import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {normalizePath,isSafeRedirectTarget,isLivePath,redirectFromReserved} from '@/lib/redirects';
import {assertStoreSellable} from '@/lib/tenant';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only redirect lookup: ?store=<slug>&path=<store-relative>.
// Public by nature (the redirect target is where visitors are sent).
// Hit counting is validated + deduped so the public GET cannot poison a
// seller's redirect stats: at most one counted hit per IP per redirect
// per minute, and a per-redirect ceiling per minute. Counting is
// fire-and-forget and never blocks the redirect.
const ALLOWED_STATUS=new Set([301,302,307,308]);
// NO HTTP caching: a deleted/changed redirect must stop applying at once,
// not after a CDN/browser stale-while-revalidate window.
const headers={'Cache-Control':'no-store'};
const json=(body:any,status=200)=>NextResponse.json(body,{status,headers});
async function GETHandler(req:Request){
 const ip=clientIp(req.headers);
 if(!checkRateLimit(`resolve-redirects:${ip}`,1200,60_000).allowed)
  return json({redirect:null},429);
 const u=new URL(req.url);
 const store=(u.searchParams.get('store')||'').slice(0,80);
 const rawPath=u.searchParams.get('path')||'/';
 if(rawPath.length>600)return json({redirect:null});
 const path=normalizePath(rawPath,store);
 if(!/^[a-z0-9-]+$/.test(store)||!path||path==='/')
  return json({redirect:null});
 try{
  const row=await prisma.urlRedirect.findFirst({
   where:{store:{slug:store},fromPath:path},
   select:{id:true,toPath:true,statusCode:true,
    store:{select:{id:true,status:true,settings:true,plan:true,planStatus:true,
     trialStartedAt:true,currentPeriodEndsAt:true,paymentPending:true,
     paymentPendingSince:true,pausedAt:true,createdAt:true}}}});
  // dec29-next75: a suspended / plan-paused / closed store's redirect
  // kept firing — including to an external https target, so suspending
  // an abusive store left its 301 to a phishing page live on the
  // platform domain. Same sellable gate as checkout/download: only an
  // explicitly live store redirects; unknown status fails closed.
  if(row&&!assertStoreSellable((row as any).store).ok)
   return json({redirect:null});
  // Legacy rows saved before validation must not become an open redirect:
  // '/\\evil.com', '//evil.com' and control-char tricks ('/\t/evil.com' —
  // URL parsing strips tabs/newlines) all resolve protocol-relative.
  // Only store-relative paths and explicit https targets may be served,
  // and only with a real redirect status code.
  const to=String(row?.toPath||'');
  // isSafeRedirectTarget also refuses legacy loopback/userinfo https
  // (save gate rejects them, resolve served them) and dot-segment
  // targets that escape the store prefix in middleware (next36).
  if(!row||!ALLOWED_STATUS.has(row.statusCode)||!isSafeRedirectTarget(to))
    return json({redirect:null});
  // dec30-next106: live-route guard was save-time only, so a redirect
  // created while a page/product/collection was unpublished kept
  // shadowing it after republication (and legacy rows could shadow
  // reserved paths like /checkout). Re-check at serve time: the live
  // page wins, the row stays and fires again if the path is retired.
  // isLivePath throws on DB failure -> outer catch -> no redirect
  // (fail closed, page serves).
  if(redirectFromReserved(path)||await isLivePath((row as any).store.id,path))
    return json({redirect:null});
  // Counted hit = middleware resolve (x-storvia-resolve marker; direct
  // public GETs never count), deduped per IP and under a per-redirect
  // ceiling. The marker is spoofable, so dedupe+ceiling are the real
  // bound: one caller can add at most 1/min, everyone at most 600/min.
  // Middleware caches resolves 60s/instance, so hits were already a
  // sample, not an exact visitor count.
  if(req.headers.get('x-storvia-resolve')==='1'
     &&checkRateLimit(`resolve-hit:${row.id}:${ip}`,1,60_000).allowed
     &&checkRateLimit(`resolve-hit-all:${row.id}`,600,60_000).allowed)
   prisma.urlRedirect.update({where:{id:row.id},
    data:{hits:{increment:1},lastHitAt:new Date()}}).catch(()=>{});
  return json({redirect:{toPath:row.toPath,statusCode:row.statusCode}});
 }catch{return json({redirect:null})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
