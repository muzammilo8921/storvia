import {NextResponse} from 'next/server';
import {requireStore,logActivity} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {parseReportType,parsePeriod,salesReportCsv} from '@/lib/sales-report';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/sales-report?type=summary|daily|products|customers|orders|payments|refusals
//   &range=7|30|90|all   OR   &from=YYYY-MM-DD&to=YYYY-MM-DD
// Downloads an aggregated sales-report CSV (counted orders: excl. cancelled/refunded/returned).
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 // Full-period order scan per hit; durable cap like export-all.
 if(await sharedRateLimited(null,'sales-report',ctx.store.id,30,3600_000))
  return NextResponse.json({error:'Too many reports. Try again in a while.'},{status:429});
 const sp=new URL(req.url).searchParams;
 const type=parseReportType(sp.get('type'));
 const settings={...defaultSettings,...parseJSON<any>(ctx.store.settings,{})};
 const period=parsePeriod(sp,new Date(),settings.timezone);
 if(!period)return NextResponse.json({error:'Invalid date range: from must be before to.'},{status:400});
 const csv=await salesReportCsv(ctx.store,type,period,settings.currency||'Rs',settings.timezone);
 const safeSlug=slug.replace(/[^a-z0-9-]/gi,'-');
 await logActivity(ctx.user.email,'store.export',`${slug} sales-report type=${type} period=${period.label} role=${ctx.role}`);
 return csvDownloadResponse(csv, `${safeSlug}-sales-${type}-${period.label}.csv`);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
