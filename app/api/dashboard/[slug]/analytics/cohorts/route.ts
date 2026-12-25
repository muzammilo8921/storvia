import {NextResponse} from 'next/server';
import {requireStore,logActivity} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {getStoreCustomerCohorts,cohortsCsv} from '@/lib/analytics-cohorts';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/analytics/cohorts?months=6|12|18|24[&format=csv]
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);
 const report=await getStoreCustomerCohorts(ctx.store.id,u.searchParams.get('months'));
 if(u.searchParams.get('format')==='csv'){
  if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
  await logActivity(ctx.user.email,'store.export',`${slug} cohorts role=${ctx.role}`);
  return csvDownloadResponse(cohortsCsv(report), `${slug}-cohorts.csv`);}
 return NextResponse.json({data:report},{headers:{'Cache-Control':'no-store'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
