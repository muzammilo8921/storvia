import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { csvRow } from '@/lib/sanitize';
import { csvDownloadResponse } from '@/lib/csv-export';
import { maskPii, legacyActivitySince } from '@/lib/activity';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next118
import {activitySearchWhere} from '@/lib/activity-search'; // dec31-next127

export const dynamic = 'force-dynamic';

/**
 * Seller-visible store audit log (FEATURE-PARITY #16 Phase 3).
 * Owner/admin see the whole store log; plain staff see only their own
 * actions. Rows are store-scoped by ActivityLog.storeId; legacy rows
 * (written before that column, and unscoped emitters since) match on the
 * "<slug> " detail prefix every store emitter used — bounded to when
 * THIS store held the slug (dec30-next80, lib/activity
 * legacyActivitySince): a slug freed by delete/rename is re-registerable
 * after 30 days while rows live 365, so unbounded prefix matching handed
 * the predecessor store's audit history to the slug's next holder.
 * ?q= searches actor/action/detail, ?format=csv exports.
 */
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 100);
  const take = Math.min(500, Math.max(1, parseInt(u.searchParams.get('take') || '', 10) || 100));
  // Slug-freeing markers bound the legacy prefix match (see header).
  // A failed/truncated marker read drops the legacy match entirely —
  // scoped rows still serve; never guess a predecessor boundary.
  const markers = await (prisma as any).activityLog.findMany({
    where: { action: { in: ['store.deleted', 'store.slug-reserved'] },
      detail: { contains: slug } },
    select: { action: true, detail: true, createdAt: true },
    orderBy: { createdAt: 'desc' }, take: 500,
  }).catch(() => null);
  const legacySince = markers && markers.length < 500
    ? legacyActivitySince((ctx.store as any).createdAt, markers, slug, ctx.store.id)
    : null;
  const storeScope = {
    OR: [
      { storeId: ctx.store.id },
      // csp.violation rows are public/unauthenticated: never legacy-match
      // them into a seller log (pre-fix rows could carry a forged slug).
      ...(legacySince ? [
        { storeId: null, detail: slug, action: { not: 'csp.violation' },
          createdAt: { gte: legacySince } },
        { storeId: null, detail: { startsWith: `${slug} ` },
          action: { not: 'csp.violation' }, createdAt: { gte: legacySince } },
      ] : []),
    ],
  };
  const where: any = { AND: [storeScope] };
  if (!isOwnerAdmin(ctx.role)) where.AND.push({ actor: ctx.user.email });
  // dec31-next127: folded-word search + digit-oracle guard (shared).
  const search = activitySearchWhere(q);
  if (search) where.AND.push(search);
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
      ...logs.map((l: any) => csvRow([new Date(l.createdAt).toISOString(), maskedActorIdentity(l.actor), l.action, maskPii(l.detail)]))].join('\n');
    return csvDownloadResponse(csv, `${slug}-activity.csv`);
  }
  // Same PII mask as the owner log: detail free-text routinely carries
  // customer emails/phones/codes; the seller CSV/JSON was the unmasked copy.
  return NextResponse.json({ data: logs.map((l: any) => ({ ...l, actor: maskedActorIdentity(l.actor), detail: maskPii(l.detail) })), scope: isOwnerAdmin(ctx.role) ? 'store' : 'own' },
    { headers: { 'Cache-Control': 'no-store' } });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
