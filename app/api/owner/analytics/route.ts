import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth';
import { getOwnerAnalytics, ownerAnalyticsCsv, clampDays } from '@/lib/owner-analytics';
import { csvDownloadResponse } from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

/** Owner-only JSON for the analytics charts (e.g. ?days=7|30|90|365);
 *  &format=csv downloads the daily series as CSV (same pattern as cohorts). */
async function GETHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  const params = new URL(req.url).searchParams;
  const days = clampDays(params.get('days'));
  const analytics = await getOwnerAnalytics(days);
  if (params.get('format') === 'csv')
    return csvDownloadResponse(ownerAnalyticsCsv(analytics), `storvia-platform-analytics-${days}d.csv`);
  return NextResponse.json(analytics, { headers: { 'Cache-Control': 'no-store' } });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
