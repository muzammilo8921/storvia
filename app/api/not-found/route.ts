import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {normalizePath} from '@/lib/redirects';
import {slugForHost} from '@/lib/store-domains';
import {clientIp,trustedHost} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
import {sanitizeTelemetryPath,sanitizeTelemetryReferrer} from '@/lib/telemetry-url'; // dec30-next88
export const runtime='nodejs';
export const dynamic='force-dynamic';
/** 404 monitor beacon: {slug?, path, referrer}. Slug from /s/<slug> URLs;
 * on a custom domain the Host header resolves the store instead. */
async function POSTHandler(req:Request){
 const body=await readJsonCapped(req,16384);
 let slug=String(body?.slug||'').slice(0,80);
 if(!/^[a-z0-9-]+$/.test(slug)){
  // trustedHost only: raw x-forwarded-host let a direct client attribute
  // 404 hits to any store by spoofing its custom domain.
  const host=(trustedHost(req.headers)||'').split(':')[0];
  slug=(await slugForHost(host).catch(()=>null))||'';
 }
 if(!slug)return NextResponse.json({ok:false},{status:400});
 // Public DB-write beacon: middleware cap is per-instance only, so
 // rotating instances let one IP flood upsert+count+prune per hit and
 // churn the seller's 404 list. Durable per-IP+store cap (funnel/search
 // precedent); legit use is one beacon per 404 pageview.
 if(await sharedRateLimited(null,'not-found:'+slug,clientIp(req.headers),60,60_000))
  return NextResponse.json({ok:false},{status:429});
 // dec30-next88: never persist bearer secrets from URLs — the path can
 // carry /discount/<code>, and document.referrer keeps same-origin
 // ?order=&proof= / ?token= queries. Origin+page shape only.
 const path=sanitizeTelemetryPath(normalizePath(body?.path||'',slug),500);
 if(!path||path==='/'||path.length>500)return NextResponse.json({ok:false},{status:400});
 const referrer=sanitizeTelemetryReferrer(body?.referrer);
 try{
  const store=await prisma.store.findUnique({where:{slug},select:{id:true,status:true}});
  if(!store||store.status!=='active')return NextResponse.json({ok:false},{status:404});
  await prisma.notFoundHit.upsert({
   where:{storeId_path:{storeId:store.id,path}},
   update:{hits:{increment:1},lastHitAt:new Date(),...(referrer?{referrer}:{})},
   create:{storeId:store.id,path,referrer}});
  const count=await prisma.notFoundHit.count({where:{storeId:store.id}});
  if(count>500){
   const old=await prisma.notFoundHit.findMany({where:{storeId:store.id},
    orderBy:{lastHitAt:'asc'},take:Math.min(500,count-500),select:{id:true}}); // bounded prune per beacon; next hits continue it
   await prisma.notFoundHit.deleteMany({where:{id:{in:old.map(o=>o.id)}}});
  }
  return NextResponse.json({ok:true});
 }catch{return NextResponse.json({ok:false},{status:500})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
