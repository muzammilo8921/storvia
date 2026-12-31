import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {validateRedirectForStore,validateRedirectShape,isLivePath,isExternalTo,parseRedirectCsv,redirectsToCsv} from '@/lib/redirects';
const MAX_REDIRECTS=5000;
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
import {sanitizeTelemetryPath,sanitizeTelemetryReferrer} from '@/lib/telemetry-url'; // dec30-next88
/** Redirects manager API (FEATURE-PARITY §12): list/create, CSV import
 * (POST ?import=1 with {csv}) and export (GET ?export=1). Owner/admin
 * write, staff read. All plans free — no gating. */
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const [redirects,notFound]=await Promise.all([
  prisma.urlRedirect.findMany({where:{storeId:ctx.store.id},orderBy:{fromPath:'asc'},take:1000}),
  prisma.notFoundHit.findMany({where:{storeId:ctx.store.id},orderBy:{lastHitAt:'desc'},take:200}),
 ]);
 if(new URL(req.url).searchParams.get('export'))
  // Shared export response: no-store + BOM + sanitized filename
  // (this was the last hand-rolled CSV download without them).
  return csvDownloadResponse(redirectsToCsv(redirects),`${slug}-redirects.csv`);
 // dec30-next88: legacy 404 rows may hold proof/token referrers or
 // discount-code paths; staff read gets the sanitised shape only.
 return NextResponse.json({data:{redirects,notFound:notFound.map((n:any)=>({...n,path:sanitizeTelemetryPath(n.path,500),referrer:sanitizeTelemetryReferrer(n.referrer)}))}});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const body=await readJsonCapped(req,1048576);
 if(!body)return NextResponse.json({error:'Invalid input'},{status:400});
 // CSV import: per-row errors, valid rows upserted.
 if(typeof body.csv==='string'){
  const {rows,errors}=parseRedirectCsv(body.csv.slice(0,2_000_000));
  let saved=0;
  // One load + evolving in-memory map. Per-row validateRedirectForStore
  // re-loaded EVERY redirect and re-queried live-path per row: a 5000-row
  // import was quadratic DB work repeatable by any store admin, and the
  // store total was uncapped (GET only ever shows 1000).
  const existing=await prisma.urlRedirect.findMany(
   {where:{storeId:ctx.store.id},select:{fromPath:true,toPath:true}});
  const map=new Map(existing.map(r=>[r.fromPath,r.toPath]));
  const liveCache=new Map<string,boolean>();
  for(const [i,r] of rows.entries()){
   const v=validateRedirectShape(r.from,r.to,r.statusCode,slug);
   if(!v.ok){errors.push(`Row ${i+1} (${r.from}): ${v.error}`);continue}
   if(!map.has(v.fromPath)&&map.size>=MAX_REDIRECTS){
    errors.push(`Row ${i+1} (${r.from}): redirect limit reached (${MAX_REDIRECTS}).`);continue}
   // Loop walk over the evolving map (same <=10-hop rule as createsLoop).
   let loop=false;
   if(!isExternalTo(v.toPath)){
    const prev=map.get(v.fromPath);map.set(v.fromPath,v.toPath);
    let cur=v.fromPath;loop=true;
    for(let hop=0;hop<10;hop++){
     const next=map.get(cur);
     if(!next||isExternalTo(next)){loop=false;break}
     if(next===v.fromPath)break;
     cur=next;
    }
    if(prev===undefined)map.delete(v.fromPath);else map.set(v.fromPath,prev);
   }
   if(loop){errors.push(`Row ${i+1} (${r.from}): That redirect would loop back on itself.`);continue}
   // isLivePath throws on DB failure (no catch-to-"not live" shadow):
   // fail this row closed with an honest error, keep importing others.
   if(!liveCache.has(v.fromPath)){
    try{liveCache.set(v.fromPath,await isLivePath(ctx.store.id,v.fromPath))}
    catch{errors.push(`Row ${i+1} (${r.from}): could not check whether this is a live page. Retry the import.`);continue}}
   if(liveCache.get(v.fromPath)){
    errors.push(`Row ${i+1} (${r.from}): "${v.fromPath}" is a live page in your store — unpublish or rename it first.`);continue}
   await prisma.urlRedirect.upsert({
    where:{storeId_fromPath:{storeId:ctx.store.id,fromPath:v.fromPath}},
    update:{toPath:v.toPath,statusCode:v.statusCode},
    create:{storeId:ctx.store.id,fromPath:v.fromPath,toPath:v.toPath,statusCode:v.statusCode}});
   map.set(v.fromPath,v.toPath);
   saved++;
  }
  await logActivity(ctx.user.email,'redirects.import',`${slug} saved=${saved} errors=${errors.length}`);
  return NextResponse.json({ok:true,saved,errors:errors.slice(0,50)});
 }
 const v=await validateRedirectForStore(ctx.store.id,body.fromPath,body.toPath,body.statusCode,slug);
 if(!v.ok)return NextResponse.json({error:v.error},{status:400});
 if(await prisma.urlRedirect.count({where:{storeId:ctx.store.id}})>=MAX_REDIRECTS)
  return NextResponse.json({error:`Redirect limit reached (${MAX_REDIRECTS}). Delete one first.`},{status:409});
 try{
  const data=await prisma.urlRedirect.create({
   data:{storeId:ctx.store.id,fromPath:v.fromPath,toPath:v.toPath,statusCode:v.statusCode}});
  // Creating a redirect for a monitored 404 clears it from the list.
  await prisma.notFoundHit.deleteMany({where:{storeId:ctx.store.id,path:v.fromPath}});
  await logActivity(ctx.user.email,'redirects.create',`${slug} ${v.fromPath} -> ${v.toPath} ${v.statusCode}`);
  return NextResponse.json({ok:true,data});
 }catch{return NextResponse.json({error:'A redirect for that old address already exists.'},{status:400})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
