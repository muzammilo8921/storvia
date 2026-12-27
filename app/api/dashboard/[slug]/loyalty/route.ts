import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { loyaltyEnabled, loyaltyConfig, adjustPoints, tierFor } from '@/lib/loyalty';
import {jsonRoute,safeErrorMessage} from '@/lib/api-error';
import {updateStoreSettingsCas} from '@/lib/store-settings-cas';

/** Merchant loyalty admin: overview/liability, rule config, manual adjust. */
async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const cfg = loyaltyConfig(ctx.store as any);
  const [agg, top, holders] = await Promise.all([
    prisma.customer.aggregate({ where: { storeId: ctx.store.id }, _sum: { points: true } }),
    prisma.customer.findMany({ where: { storeId: ctx.store.id, points: { gt: 0 } },
      orderBy: { points: 'desc' }, take: 50, select: { id: true, name: true, email: true, points: true } }),
    prisma.customer.count({ where: { storeId: ctx.store.id, points: { gt: 0 } } }),
  ]);
  const outstanding = agg._sum.points ?? 0;
  const [ledger, tierRows] = await Promise.all([
    (prisma as any).loyaltyLedger.findMany({ where: { storeId: ctx.store.id },
      orderBy: { createdAt: 'desc' }, take: 50,
      include: { customer: { select: { name: true, email: true } } } }).catch(() => []),
    prisma.customer.findMany({ where: { storeId: ctx.store.id, points: { gt: 0 } },
      select: { points: true }, take: 5000 }),
  ]);
  const tiers: Record<string, number> = {};
  for (const c of tierRows) tiers[tierFor(c.points)] = (tiers[tierFor(c.points)] || 0) + 1;
  // Plain staff see aggregates, not shopper emails (same bar as
  // abandoned/back-in-stock lists): mask top/ledger addresses for them.
  const admin = ['owner', 'admin'].includes(ctx.role);
  const mask = (e: string) => admin ? e : String(e || '').replace(/^(.).*(@.*)$/, '$1•••$2');
  return NextResponse.json({ ok: true, enabled: loyaltyEnabled(ctx.store as any), config: cfg,
    outstandingPoints: outstanding, liability: outstanding * cfg.pointValue, holders, tiers,
    ledger: (ledger as any[]).map((l: any) => ({ ...l,
      customer: l.customer ? { ...l.customer, email: mask(l.customer.email) } : l.customer })),
    top: top.map(c => ({ ...c, email: mask(c.email), tier: tierFor(c.points) })) });
}
const Adjust = z.object({ customerId: z.string().min(1), delta: z.number().int().refine(n => n !== 0 && Math.abs(n) <= 1_000_000),
  reason: z.string().max(200).optional().default('') });
const Config = z.object({ earnPer: z.number().min(1).max(1_000_000), pointValue: z.number().min(0.01).max(10_000),
  minRedeem: z.number().int().min(1).max(1_000_000), maxRedeemPercent: z.number().min(1).max(100),
  reviewPoints: z.number().int().min(0).max(10_000).optional().default(0) });
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (!ctx || !['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const body = await readJsonCapped(req,1048576);
  if (body?.action === 'config') {
    const p = Config.safeParse(body.config);
    if (!p.success) return NextResponse.json({ error: 'Check loyalty settings.' }, { status: 400 });
    // CAS merge over fresh blob: stale-snapshot write resurrected keys
    // another tab had just removed (domain claim, pixel token, bank).
    const r = await updateStoreSettingsCas(ctx.store.id, ({settings}) =>
      ({settings: {...settings, loyalty: p.data}, value: null}));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    await logActivity(ctx.user.email, 'loyalty.config', slug);
    return NextResponse.json({ ok: true, config: loyaltyConfig({ settings: JSON.stringify(r.settings) }) });
  }
  const p = Adjust.safeParse(body);
  if (!p.success) return NextResponse.json({ error: 'Check adjustment details.' }, { status: 400 });
  try {
    const r = await adjustPoints(ctx.store.id, p.data.customerId, p.data.delta);
    await logActivity(ctx.user.email, 'loyalty.adjust', `${slug} ${p.data.customerId} ${r.applied} ${p.data.reason}`.trim());
    return NextResponse.json({ ok: true, ...r });
  } catch (e: any) { return NextResponse.json({ error: safeErrorMessage(e, 'Adjustment failed.') }, { status: 400 }); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
