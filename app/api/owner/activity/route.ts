import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireOwner, logActivity} from '@/lib/auth';
import {activityWhere, activityToCsv, categoryOf, parseActivityFilter, queryActivity} from '@/lib/activity';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

// GET /api/owner/activity?q=&action=&category=&actor=&from=&to=&page=&pageSize=
// GET /api/owner/activity?format=csv&...   (same filters, max 5000 rows)
// DELETE /api/owner/activity?days=90       (prune entries older than N days)
async function GETHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const sp = new URL(req.url).searchParams;
  const filter = parseActivityFilter(sp);
  if (sp.get('format') === 'csv') {
    const logs = await prisma.activityLog.findMany({
      where: activityWhere(filter), orderBy: {createdAt: 'desc'}, take: 5000,
    });
    return csvDownloadResponse(activityToCsv(logs), `storvia-activity-${new Date().toISOString().slice(0, 10)}.csv`);
  }
  const {logs, total, page, pageSize, pages} = await queryActivity(filter);
  return NextResponse.json({
    total, page, pageSize, pages,
    logs: logs.map(l => ({...l, category: categoryOf(l.action)})),
  });
}

async function DELETEHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  // Pruning the audit log is destructive: fresh-bind the actor first.
  const {assertOwnerFresh}=await import('@/lib/owner-admin');
  const stale=await assertOwnerFresh(owner);
  if(stale)return NextResponse.json({error:stale.error},{status:stale.status});
  const days = Math.min(3650, Math.max(1, parseInt(new URL(req.url).searchParams.get('days') || '90', 10) || 90));
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000);
  const {count} = await prisma.activityLog.deleteMany({where: {createdAt: {lt: cutoff}}});
  await logActivity(owner.email, 'activity.prune', `deleted=${count} olderThanDays=${days}`);
  return NextResponse.json({ok: true, deleted: count, days});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const DELETE=jsonRoute(DELETEHandler);
