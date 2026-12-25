import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {validateRedirectForStore,parseRedirectCsv,redirectsToCsv} from '@/lib/redirects';
import {jsonRoute} from '@/lib/api-error';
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
  return new Response(redirectsToCsv(redirects),{headers:{
   'Content-Type':'text/csv; charset=utf-8',
   'Content-Disposition':`attachment; filename="${slug}-redirects.csv"`}});
 return NextResponse.json({data:{redirects,notFound}});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const body=await req.json().catch(()=>null);
 if(!body)return NextResponse.json({error:'Invalid input'},{status:400});
 // CSV import: per-row errors, valid rows upserted.
 if(typeof body.csv==='string'){
  const {rows,errors}=parseRedirectCsv(body.csv.slice(0,2_000_000));
  let saved=0;
  for(const [i,r] of rows.entries()){
   const v=await validateRedirectForStore(ctx.store.id,r.from,r.to,r.statusCode,slug);
   if(!v.ok){errors.push(`Row ${i+1} (${r.from}): ${v.error}`);continue}
   await prisma.urlRedirect.upsert({
    where:{storeId_fromPath:{storeId:ctx.store.id,fromPath:v.fromPath}},
    update:{toPath:v.toPath,statusCode:v.statusCode},
    create:{storeId:ctx.store.id,fromPath:v.fromPath,toPath:v.toPath,statusCode:v.statusCode}});
   saved++;
  }
  await logActivity(ctx.user.email,'redirects.import',`${slug} saved=${saved} errors=${errors.length}`);
  return NextResponse.json({ok:true,saved,errors:errors.slice(0,50)});
 }
 const v=await validateRedirectForStore(ctx.store.id,body.fromPath,body.toPath,body.statusCode,slug);
 if(!v.ok)return NextResponse.json({error:v.error},{status:400});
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
