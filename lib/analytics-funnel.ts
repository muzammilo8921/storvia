import { prisma } from '@/lib/prisma';

/**
 * Store analytics funnel (agent 71) — real events only, no demo numbers.
 * Events are persisted in the existing ActivityLog table (no schema change,
 * so no migration can break the build): action=`funnel.<step>`,
 * actor=<storeId>, detail=JSON {s:sessionId,p?:productId,v?:value,path?}.
 * Purchase/revenue truth is cross-checked against real Order rows.
 */
export const FUNNEL_STEPS = [
  { key: 'page_view', label: 'Visited store' },
  { key: 'product_view', label: 'Viewed a product' },
  { key: 'add_to_cart', label: 'Added to cart' },
  { key: 'checkout_start', label: 'Started checkout' },
  { key: 'purchase', label: 'Purchased' },
] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number]['key'];
export const isFunnelStep = (v: unknown): v is FunnelStep =>
  FUNNEL_STEPS.some((s) => s.key === v);
export const clampFunnelDays = (raw: unknown) =>
  [7, 30, 90].includes(Number(raw)) ? Number(raw) : 30;

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[^\w\-./?=&% ]/g, '').slice(0, max);

export async function recordFunnelEvent(input: {
  storeId: string; step: FunnelStep; sessionId: string;
  productId?: string; value?: number; path?: string;
}) {
  const sessionId = clean(input.sessionId, 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) return false;
  const detail = JSON.stringify({
    s: sessionId,
    ...(input.productId ? { p: clean(input.productId, 64) } : {}),
    ...(Number.isFinite(input.value) ? { v: Math.max(0, Math.min(10_000_000, Number(input.value))) } : {}),
    ...(input.path ? { path: clean(input.path, 160) } : {}),
  }).slice(0, 480);
  await prisma.activityLog.create({
    data: { actor: input.storeId, action: `funnel.${input.step}`, detail },
  });
  return true;
}

export type FunnelRow = {
  key: FunnelStep; label: string; events: number; sessions: number;
  pctOfFirst: number; pctOfPrev: number | null; dropOff: number;
};
export type StoreFunnel = {
  days: number; generatedAt: string; hasData: boolean; truncated: boolean;
  steps: FunnelRow[]; overallConversionPct: number | null;
  orders: number; revenue: number; aov: number;
  daily: { date: string; label: string; visits: number; purchases: number }[];
  topViewed: { productId: string; title: string; views: number }[];
};

const DAY = 86_400_000;
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export async function getStoreFunnel(storeId: string, daysInput: unknown = 30): Promise<StoreFunnel> {
  const days = clampFunnelDays(daysInput);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today.getTime() - (days - 1) * DAY);
  const CAP = 20000;
  const [events, orderAgg] = await Promise.all([
    prisma.activityLog.findMany({
      where: { actor: storeId, action: { startsWith: 'funnel.' }, createdAt: { gte: start } },
      select: { action: true, detail: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: CAP + 1,
    }),
    prisma.order.aggregate({
      where: { storeId, status: { not: 'cancelled' }, createdAt: { gte: start } },
      _sum: { total: true }, _count: { _all: true },
    }),
  ]);
  const truncated = events.length > CAP;
  const rows = truncated ? events.slice(0, CAP) : events;

  const byStep = new Map<FunnelStep, { events: number; sessions: Set<string> }>(
    FUNNEL_STEPS.map((s) => [s.key, { events: 0, sessions: new Set() }]),
  );
  const dailyMap = new Map<string, { visits: Set<string>; purchases: number }>();
  const viewed = new Map<string, number>();
  for (const e of rows) {
    const step = e.action.slice('funnel.'.length);
    if (!isFunnelStep(step)) continue;
    let d: any = {}; try { d = JSON.parse(e.detail || '{}'); } catch { /* ignore */ }
    const bucket = byStep.get(step)!;
    bucket.events += 1;
    if (typeof d.s === 'string' && d.s) bucket.sessions.add(d.s);
    const dk = keyOf(e.createdAt);
    if (!dailyMap.has(dk)) dailyMap.set(dk, { visits: new Set(), purchases: 0 });
    const day = dailyMap.get(dk)!;
    if (step === 'page_view' && d.s) day.visits.add(d.s);
    if (step === 'purchase') day.purchases += 1;
    if (step === 'product_view' && typeof d.p === 'string' && d.p)
      viewed.set(d.p, (viewed.get(d.p) || 0) + 1);
  }

  const firstSessions = byStep.get('page_view')!.sessions.size;
  let prevSessions: number | null = null;
  const steps: FunnelRow[] = FUNNEL_STEPS.map((s) => {
    const b = byStep.get(s.key)!;
    const row: FunnelRow = {
      key: s.key, label: s.label, events: b.events, sessions: b.sessions.size,
      pctOfFirst: pct(b.sessions.size, firstSessions) ?? 0,
      pctOfPrev: prevSessions === null ? null : pct(b.sessions.size, prevSessions),
      dropOff: prevSessions === null ? 0 : Math.max(0, prevSessions - b.sessions.size),
    };
    prevSessions = b.sessions.size;
    return row;
  });

  const topIds = [...viewed.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const products = topIds.length
    ? await prisma.product.findMany({
        where: { storeId, id: { in: topIds.map(([id]) => id) } },
        select: { id: true, title: true },
      })
    : [];
  const titleById = new Map(products.map((p) => [p.id, p.title]));

  const orders = orderAgg._count._all;
  const revenue = orderAgg._sum.total || 0;
  return {
    days, generatedAt: new Date().toISOString(),
    hasData: rows.length > 0, truncated, steps,
    overallConversionPct: pct(byStep.get('purchase')!.sessions.size, firstSessions),
    orders, revenue, aov: orders ? revenue / orders : 0,
    daily: Array.from({ length: days }, (_, i) => {
      const d = new Date(start.getTime() + i * DAY);
      const v = dailyMap.get(keyOf(d));
      return {
        date: keyOf(d),
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        visits: v ? v.visits.size : 0, purchases: v ? v.purchases : 0,
      };
    }),
    topViewed: topIds.flatMap(([id, views]) =>
      titleById.has(id) ? [{ productId: id, title: titleById.get(id)!, views }] : []),
  };
}
