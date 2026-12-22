import {NextResponse} from 'next/server';
import {requireStore} from '@/lib/auth';
import {getStoreCustomerCohorts,cohortsCsv} from '@/lib/analytics-cohorts';
import {csvDownloadResponse} from '@/lib/csv-export';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/analytics/cohorts?months=6|12|18|24[&format=csv]
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);
 const report=await getStoreCustomerCohorts(ctx.store.id,u.searchParams.get('months'));
 if(u.searchParams.get('format')==='csv')
  return csvDownloadResponse(cohortsCsv(report), `${slug}-cohorts.csv`);
 return NextResponse.json({data:report},{headers:{'Cache-Control':'no-store'}});
}
