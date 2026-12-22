import {NextResponse} from 'next/server';
import {requireStore} from '@/lib/auth';
import {getStoreAnalytics,parseRange,ordersCsv} from '@/lib/store-analytics';
import {csvDownloadResponse} from '@/lib/csv-export';
export const dynamic='force-dynamic';
// GET /api/dashboard/:slug/analytics?range=7|30|90|all[&format=csv]
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const u=new URL(req.url);const range=parseRange(u.searchParams.get('range'));
 const a=await getStoreAnalytics(ctx.store.id,range);
 if(u.searchParams.get('format')==='csv')
  return csvDownloadResponse(ordersCsv(a.ordersInRange), `${slug}-orders-${range}.csv`);
 const {ordersInRange,...data}=a;
 return NextResponse.json({data});
}
