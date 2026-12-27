import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { csvRow } from '@/lib/sanitize';
import { csvDownloadResponse } from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

/**
 * Seller-visible store audit log (FEATURE-PARITY #16 Phase 3).
 * Owner/admin see the whole store log; plain staff see only their own
 * actions. Rows are store-scoped by ActivityLog.storeId; legacy rows
 * (written before that column) match on the "<slug> " detail prefix every
 * store emitter used. ?q= searches actor/action/detail, ?format=csv exports.
 */
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 100);
  const take = Math.min(500, Math.max(1, parseInt(u.searchParams.get('take') || '', 10) || 100));
  const storeScope = {
    OR: [
      { storeId: ctx.store.id },
      // csp.violation rows are public/unauthenticated: never legacy-match
      // them into a seller log (pre-fix rows could carry a forged slug).
      { storeId: null, detail: slug, action: { not: 'csp.violation' } },
      { storeId: null, detail: { startsWith: `${slug} ` }, action: { not: 'csp.violation' } },
    ],
  };
  const where: any = { AND: [storeScope] };
  if (!isOwnerAdmin(ctx.role)) where.AND.push({ actor: ctx.user.email });
  if (q) where.AND.push({ OR: [
    { actor: { contains: q } }, { action: { contains: q } }, { detail: { contains: q } },
  ] });
  if (u.searchParams.get('format') === 'csv'
    && await sharedRateLimited(null, 'activity-export', ctx.store.id, 30, 3600_000))
    return NextResponse.json({ error: 'Too many exports. Try again in a while.' }, { status: 429 });
  const logs = await (prisma as any).activityLog.findMany({
    where, orderBy: { createdAt: 'desc' }, take: u.searchParams.get('format') === 'csv' ? 5000 : take,
    select: { id: true, actor: true, action: true, detail: true, resource: true, resourceId: true, createdAt: true },
  });
  if (u.searchParams.get('format') === 'csv') {
    await logActivity(ctx.user.email, 'store.export', `${slug} activity rows=${logs.length} role=${ctx.role}`, ctx.store.id);
    const csv = [csvRow(['createdAt', 'actor', 'action', 'detail']),
      ...logs.map((l: any) => csvRow([new Date(l.createdAt).toISOString(), l.actor, l.action, l.detail]))].join('\n');
    return csvDownloadResponse(csv, `${slug}-activity.csv`);
  }
  return NextResponse.json({ data: logs, scope: isOwnerAdmin(ctx.role) ? 'store' : 'own' },
    { headers: { 'Cache-Control': 'no-store' } });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
