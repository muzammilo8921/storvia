import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {normalizePath} from '@/lib/redirects';
import {checkRateLimit,clientIp} from '@/lib/rate-limit';
import {jsonRoute} from '@/lib/api-error';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only redirect lookup: ?store=<slug>&path=<store-relative>.
// Public by nature (the redirect target is where visitors are sent).
// Hit counting is fire-and-forget and never blocks the redirect.
async function GETHandler(req:Request){
 if(!checkRateLimit(`resolve-redirects:${clientIp(req.headers)}`,1200,60_000).allowed)
  return NextResponse.json({redirect:null},{status:429});
 const u=new URL(req.url);
 const store=(u.searchParams.get('store')||'').slice(0,80);
 const path=normalizePath(u.searchParams.get('path')||'/',store);
 if(!/^[a-z0-9-]+$/.test(store)||!path||path==='/')
  return NextResponse.json({redirect:null});
 try{
  const row=await prisma.urlRedirect.findFirst({
   where:{store:{slug:store},fromPath:path},
   select:{id:true,toPath:true,statusCode:true}});
  // Legacy rows saved before validation must not become an open redirect:
  // '/\\evil.com', '//evil.com' and control-char tricks ('/\t/evil.com' —
  // URL parsing strips tabs/newlines) all resolve protocol-relative.
  // Only store-relative paths and explicit https targets may be served.
  const to=String(row?.toPath||'');
  if(!row||to.includes('\\')||/%5c/i.test(to)||/[\u0000-\u0020\u007f]/.test(to)
     ||!(to.startsWith('/')&&!to.startsWith('//'))&&!/^https:\/\/[^\s]+$/i.test(to))
    return NextResponse.json({redirect:null});
  prisma.urlRedirect.update({where:{id:row.id},
   data:{hits:{increment:1},lastHitAt:new Date()}}).catch(()=>{});
  return NextResponse.json({redirect:{toPath:row.toPath,statusCode:row.statusCode}},
   {headers:{'Cache-Control':'public, max-age=60, stale-while-revalidate=300'}});
 }catch{return NextResponse.json({redirect:null})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
