import { NextResponse } from 'next/server';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { getStoreFunnel, funnelCsv } from '@/lib/analytics-funnel';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { csvDownloadResponse } from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

/** Funnel JSON/CSV (?days=7|30|90): owner/admin only (analytics parity). */
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx || !isOwnerAdmin(ctx.role)) return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const u = new URL(req.url);
  const f = await getStoreFunnel(ctx.store.id, u.searchParams.get('days') ?? 30);
  if (u.searchParams.get('format') === 'csv') {
    if (!isOwnerAdmin(ctx.role))
      return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
    const settings = { ...defaultSettings, ...parseJSON<any>(ctx.store.settings, {}) };
    await logActivity(ctx.user.email, 'store.export',
      `${slug} funnel days=${f.days} role=${ctx.role}`);
    return csvDownloadResponse(
      funnelCsv(f, { store: ctx.store.name, currency: settings.currency || 'Rs' }),
      `${slug}-funnel-${f.days}d.csv`);
  }
  return NextResponse.json(f, { headers: { 'Cache-Control': 'no-store' } });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
