import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth';
import { loadRevenueReport } from '@/lib/owner-revenue-data';
import { revenueCsv } from '@/lib/owner-revenue';
import { csvDownloadResponse } from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';
// GET /api/owner/revenue?range=7|30|90|365|all          -> JSON report
// GET /api/owner/revenue?range=30&format=csv            -> CSV download
async function GETHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  const url = new URL(req.url);
  const { report, rangeOrders } = await loadRevenueReport(url.searchParams.get('range'));
  if (url.searchParams.get('format') === 'csv') {
    return csvDownloadResponse(revenueCsv(report, rangeOrders), `storvia-revenue-${report.range}.csv`);
  }
  return NextResponse.json(report);
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
