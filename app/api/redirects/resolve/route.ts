import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {normalizePath} from '@/lib/redirects';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only redirect lookup: ?store=<slug>&path=<store-relative>.
// Public by nature (the redirect target is where visitors are sent).
// Hit counting is fire-and-forget and never blocks the redirect.
export async function GET(req:Request){
 const u=new URL(req.url);
 const store=(u.searchParams.get('store')||'').slice(0,80);
 const path=normalizePath(u.searchParams.get('path')||'/',store);
 if(!/^[a-z0-9-]+$/.test(store)||!path||path==='/')
  return NextResponse.json({redirect:null});
 try{
  const row=await prisma.urlRedirect.findFirst({
   where:{store:{slug:store},fromPath:path},
   select:{id:true,toPath:true,statusCode:true}});
  // Legacy rows saved before backslash validation must not become an
  // open redirect ('/\\evil.com' resolves protocol-relative in URL).
  if(!row||row.toPath.includes('\\')||/%5c/i.test(row.toPath))
    return NextResponse.json({redirect:null});
  prisma.urlRedirect.update({where:{id:row.id},
   data:{hits:{increment:1},lastHitAt:new Date()}}).catch(()=>{});
  return NextResponse.json({redirect:{toPath:row.toPath,statusCode:row.statusCode}});
 }catch{return NextResponse.json({redirect:null})}
}
