import {NextResponse} from 'next/server';
import {requireOwner} from '@/lib/auth';
import {getPlatformSellerCohorts,cohortsCsv} from '@/lib/analytics-cohorts';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// GET /api/owner/analytics/cohorts?months=6|12|18|24[&format=csv] (owner only)
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const u=new URL(req.url);
 const report=await getPlatformSellerCohorts(u.searchParams.get('months'));
 if(u.searchParams.get('format')==='csv')
  return csvDownloadResponse(cohortsCsv(report), 'storvia-seller-cohorts.csv');
 return NextResponse.json({data:report},{headers:{'Cache-Control':'no-store'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
