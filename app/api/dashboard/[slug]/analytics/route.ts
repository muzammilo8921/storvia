import {NextResponse} from 'next/server';
import {requireStore,logActivity} from '@/lib/auth';import {isOwnerAdmin} from '@/lib/tenant';
import {getStoreAnalytics,parseRange,parseCompare,ordersCsv} from '@/lib/store-analytics';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/analytics?range=7|30|90|all
//   [&from=YYYY-MM-DD&to=YYYY-MM-DD][&compare=prev|year|none][&sort=revenue|units]
//   [&format=csv]  (orders in period, owner/admin)
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);const range=parseRange(u.searchParams.get('range'));
 const a=await getStoreAnalytics(ctx.store.id,range,{
  compare:parseCompare(u.searchParams.get('compare')),
  from:u.searchParams.get('from')||undefined,to:u.searchParams.get('to')||undefined,
  sort:u.searchParams.get('sort')==='units'?'units':'revenue'});
 if(u.searchParams.get('format')==='csv'){
  if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
  await logActivity(ctx.user.email,'store.export',`${slug} analytics-orders range=${range} rows=${a.ordersInRange.length} role=${ctx.role}`);
  return csvDownloadResponse(ordersCsv(a.ordersInRange), `${slug}-orders-${a.custom?`${a.period.from}_${a.period.to}`:range}.csv`);}
 const {ordersInRange,...data}=a;
 return NextResponse.json({data},{headers:{'Cache-Control':'no-store'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
