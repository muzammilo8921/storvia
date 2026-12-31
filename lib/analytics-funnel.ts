import { prisma } from '@/lib/prisma';
import { ensureDashboardSchemaSafe } from './dashboard-schema';
import { csvCell } from './sanitize';
import { isCountedOrder, netItemFactor, primaryCurrency, revenueByCurrency,
  orderCurrency, normalizeTimezone, zonedDayKey, zonedDayStart, shiftDayKey,
  type CurrencyRevenue } from './analytics-insights';
import { storeAnalyticsSettings } from './store-analytics';
import { sanitizeTelemetryPath } from './telemetry-url'; // dec30-next88

/**
 * Store analytics funnel — real events only, no demo numbers.
 * Events are persisted in the existing ActivityLog table (no schema change):
 * action=`funnel.<step>`, actor=<storeId>,
 * detail=JSON {s:sessionId,p?:productId,v?:value,path?}.
 * Purchase/revenue truth is cross-checked against real Order rows using the
 * shared counted-order predicate + net revenue, grouped by currency (scalar
 * revenue is the primary currency only), on store-timezone day boundaries.
 * Includes previous-period comparison, per-product view→cart→buy join and
 * landing/top pages (parity 14 C6/C9/F1).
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
  productId?: string; value?: number; path?: string; orderId?: string;
}, db: any = prisma) {
  const sessionId = clean(input.sessionId, 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) return false;
  const detail = JSON.stringify({
    s: sessionId,
    ...(input.productId ? { p: clean(input.productId, 64) } : {}),
    ...(Number.isFinite(input.value) ? { v: Math.max(0, Math.min(10_000_000, Number(input.value))) } : {}),
    ...(input.path ? { path: sanitizeTelemetryPath(clean(input.path, 300), 160) } : {}), // dec30-next88: no discount-code segment / proof query in the log
    ...(input.orderId ? { o: clean(input.orderId, 64) } : {}),
  }).slice(0, 480);
  await db.activityLog.create({
    data: { actor: input.storeId, action: `funnel.${input.step}`, detail },
  });
  return true;
}

export type FunnelRow = {
  key: FunnelStep; label: string; events: number; sessions: number;
  pctOfFirst: number; pctOfPrev: number | null; dropOff: number;
  prevSessions: number; changePct: number | null;
};
export type ProductFunnelRow = {
  productId: string; title: string; views: number; viewSessions: number;
  cartSessions: number; units: number; orders: number; revenue: number; currency: string;
  /** orders ÷ product-view sessions (last-touch-free, labelled in UI). */
  viewToBuyPct: number | null;
};
export type StoreFunnel = {
  days: number; generatedAt: string; hasData: boolean; truncated: boolean;
  timezone: string; currency: string;
  byCurrency: CurrencyRevenue[]; prevByCurrency: CurrencyRevenue[];
  steps: FunnelRow[]; overallConversionPct: number | null;
  prevOverallConversionPct: number | null;
  orders: number; revenue: number; aov: number;
  prevOrders: number; prevRevenue: number;
  ordersChangePct: number | null; revenueChangePct: number | null;
  daily: { date: string; label: string; visits: number; purchases: number }[];
  topViewed: { productId: string; title: string; views: number }[];
  productFunnel: ProductFunnelRow[];
  landingPages: { path: string; sessions: number }[];
  topPages: { path: string; views: number }[];
};

const keyOf = (d: Date, tz: string) => zonedDayKey(d, tz);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const changePct = (cur: number, prev: number) =>
  prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10;

type EventRow = { action: string; detail: string | null; createdAt: Date };
function parseEvents(rows: EventRow[], tz: string) {
  const byStep = new Map<FunnelStep, { events: number; sessions: Set<string> }>(
    FUNNEL_STEPS.map((s) => [s.key, { events: 0, sessions: new Set() }]),
  );
  const dailyMap = new Map<string, { visits: Set<string>; purchases: number }>();
  const viewed = new Map<string, { views: number; sessions: Set<string> }>();
  const carted = new Map<string, Set<string>>();
  const pageViews = new Map<string, number>();
  const firstPath = new Map<string, { path: string; at: number }>();
  for (const e of rows) {
    const step = e.action.slice('funnel.'.length);
    if (!isFunnelStep(step)) continue;
    let d: any = {}; try { d = JSON.parse(e.detail || '{}'); } catch { /* ignore */ }
    const bucket = byStep.get(step)!;
    bucket.events += 1;
    if (typeof d.s === 'string' && d.s) bucket.sessions.add(d.s);
    const dk = keyOf(e.createdAt, tz);
    if (!dailyMap.has(dk)) dailyMap.set(dk, { visits: new Set(), purchases: 0 });
    const day = dailyMap.get(dk)!;
    if (step === 'page_view' && d.s) day.visits.add(d.s);
    if (step === 'purchase') day.purchases += 1;
    if (step === 'product_view' && typeof d.p === 'string' && d.p) {
      const v = viewed.get(d.p) || { views: 0, sessions: new Set<string>() };
      v.views++; if (d.s) v.sessions.add(d.s); viewed.set(d.p, v);
    }
    if (step === 'add_to_cart' && typeof d.p === 'string' && d.p && d.s) {
      if (!carted.has(d.p)) carted.set(d.p, new Set());
      carted.get(d.p)!.add(d.s);
    }
    if (step === 'page_view' && typeof d.path === 'string' && d.path) {
      d.path = sanitizeTelemetryPath(d.path, 160); // dec30-next88: legacy rows
      pageViews.set(d.path, (pageViews.get(d.path) || 0) + 1);
      if (d.s) {
        const at = e.createdAt.getTime();
        const cur = firstPath.get(d.s);
        if (!cur || at < cur.at) firstPath.set(d.s, { path: d.path, at });
      }
    }
  }
  const landing = new Map<string, number>();
  for (const { path } of firstPath.values()) landing.set(path, (landing.get(path) || 0) + 1);
  return { byStep, dailyMap, viewed, carted, pageViews, landing };
}

export async function getStoreFunnel(storeId: string, daysInput: unknown = 30,
  opts: { timezone?: string; currency?: string } = {}): Promise<StoreFunnel> {
  const days = clampFunnelDays(daysInput);
  const settings = await storeAnalyticsSettings(storeId, opts);
  const tz = normalizeTimezone(settings.timezone);
  const todayKey = zonedDayKey(new Date(), tz);
  const startKey = shiftDayKey(todayKey, -(days - 1));
  const start = zonedDayStart(startKey, tz);
  const prevStart = zonedDayStart(shiftDayKey(startKey, -days), tz);
  const CAP = 20000;
  await ensureDashboardSchemaSafe('store-funnel');
  // Orders are read narrow and filtered with the shared counted predicate in
  // JS (a DB status filter cannot express partial-refund remainders, and a
  // DB _sum would add currencies together and use gross totals).
  const orderSelect = { status: true, total: true, refundedMinor: true, currency: true } as const;
  const fetchOrders = (where: any) => prisma.order.findMany({ where, select: orderSelect })
    .catch(async () => (await prisma.order.findMany({
      where, select: { status: true, total: true },
    }).catch(() => [])).map((o: any) => ({ refundedMinor: 0, currency: settings.currency, ...o })));
  const [events, prevEvents, curOrders, prevOrdersRows, items] = await Promise.all([
    prisma.activityLog.findMany({
      where: { actor: storeId, action: { startsWith: 'funnel.' }, createdAt: { gte: start } },
      select: { action: true, detail: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: CAP + 1,
    }).catch(() => []),
    prisma.activityLog.findMany({
      where: { actor: storeId, action: { startsWith: 'funnel.' }, createdAt: { gte: prevStart, lt: start } },
      select: { action: true, detail: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: CAP,
    }).catch(() => []),
    fetchOrders({ storeId, createdAt: { gte: start } }),
    fetchOrders({ storeId, createdAt: { gte: prevStart, lt: start } }),
    prisma.orderItem.findMany({
      where: { order: { storeId, createdAt: { gte: start } }, productId: { not: null } },
      select: { productId: true, title: true, quantity: true, price: true, orderId: true,
        order: { select: orderSelect } },
      take: CAP,
    }).catch(async () => (await prisma.orderItem.findMany({
      where: { order: { storeId, createdAt: { gte: start } }, productId: { not: null } },
      select: { productId: true, title: true, quantity: true, price: true, orderId: true,
        order: { select: { status: true, total: true } } },
      take: CAP,
    }).catch(() => [])).map((i: any) => ({
      ...i, order: { refundedMinor: 0, currency: settings.currency, ...i.order },
    }))),
  ]);
  const truncated = events.length > CAP;
  const rows = truncated ? events.slice(0, CAP) : events;
  const cur = parseEvents(rows, tz);
  const prev = parseEvents(prevEvents, tz);

  const firstSessions = cur.byStep.get('page_view')!.sessions.size;
  const prevFirst = prev.byStep.get('page_view')!.sessions.size;
  let prevStepSessions: number | null = null;
  const steps: FunnelRow[] = FUNNEL_STEPS.map((s) => {
    const b = cur.byStep.get(s.key)!;
    const prevSessions = prev.byStep.get(s.key)!.sessions.size;
    const row: FunnelRow = {
      key: s.key, label: s.label, events: b.events, sessions: b.sessions.size,
      pctOfFirst: pct(b.sessions.size, firstSessions) ?? 0,
      pctOfPrev: prevStepSessions === null ? null : pct(b.sessions.size, prevStepSessions),
      dropOff: prevStepSessions === null ? 0 : Math.max(0, prevStepSessions - b.sessions.size),
      prevSessions, changePct: changePct(b.sessions.size, prevSessions),
    };
    prevStepSessions = b.sessions.size;
    return row;
  });

  const countedCur = curOrders.filter(isCountedOrder);
  const countedPrev = prevOrdersRows.filter(isCountedOrder);
  const currency = primaryCurrency(countedCur, settings.currency);
  const byCurrency = revenueByCurrency(countedCur);
  const prevByCurrency = revenueByCurrency(countedPrev);

  // Per-product funnel: views/cart sessions joined to real counted sales
  // (primary currency only; item prices are in the order's currency).
  const sales = new Map<string, { title: string; units: number; revenue: number; orders: Set<string> }>();
  for (const i of items) {
    if (!i.productId || !isCountedOrder(i.order) || orderCurrency(i.order) !== currency) continue;
    const e = sales.get(i.productId) || { title: i.title, units: 0, revenue: 0, orders: new Set<string>() };
    e.units += i.quantity; e.revenue += i.price * i.quantity * netItemFactor(i.order); e.orders.add(i.orderId);
    sales.set(i.productId, e);
  }
  const productIds = [...new Set([...cur.viewed.keys(), ...sales.keys()])];
  const products = productIds.length
    ? await prisma.product.findMany({
        where: { storeId, id: { in: productIds.slice(0, 200) } },
        select: { id: true, title: true },
      }).catch(() => [])
    : [];
  const titleById = new Map(products.map((p) => [p.id, p.title]));
  const productFunnel: ProductFunnelRow[] = productIds
    .flatMap((id) => {
      const title = titleById.get(id) || sales.get(id)?.title;
      if (!title) return [];
      const v = cur.viewed.get(id);
      const s = sales.get(id);
      const viewSessions = v?.sessions.size ?? 0;
      const orders = s?.orders.size ?? 0;
      return [{
        productId: id, title, views: v?.views ?? 0, viewSessions,
        cartSessions: cur.carted.get(id)?.size ?? 0,
        units: s?.units ?? 0, orders, revenue: s?.revenue ?? 0, currency,
        viewToBuyPct: pct(orders, viewSessions),
      }];
    })
    .sort((a, b) => b.views - a.views || b.revenue - a.revenue)
    .slice(0, 10);

  const orders = countedCur.length;
  const primary = byCurrency.find((e) => e.currency === currency);
  const revenue = primary?.revenue || 0;
  const prevOrders = countedPrev.length;
  const prevRevenue = prevByCurrency.find((e) => e.currency === currency)?.revenue || 0;
  return {
    days, generatedAt: new Date().toISOString(), timezone: tz, currency,
    byCurrency, prevByCurrency,
    hasData: rows.length > 0, truncated, steps,
    overallConversionPct: pct(cur.byStep.get('purchase')!.sessions.size, firstSessions),
    prevOverallConversionPct: pct(prev.byStep.get('purchase')!.sessions.size, prevFirst),
    orders, revenue, aov: primary?.orders ? revenue / primary.orders : 0,
    prevOrders, prevRevenue,
    ordersChangePct: changePct(orders, prevOrders),
    revenueChangePct: changePct(revenue, prevRevenue),
    daily: Array.from({ length: days }, (_, i) => {
      const date = shiftDayKey(startKey, i);
      const v = cur.dailyMap.get(date);
      const [y, m, d] = date.split('-').map(Number);
      return {
        date,
        label: new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined,
          { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        visits: v ? v.visits.size : 0, purchases: v ? v.purchases : 0,
      };
    }),
    topViewed: productFunnel.filter((p) => p.views > 0).slice(0, 8)
      .map((p) => ({ productId: p.productId, title: p.title, views: p.views })),
    productFunnel,
    landingPages: [...cur.landing.entries()]
      .map(([path, sessions]) => ({ path, sessions }))
      .sort((a, b) => b.sessions - a.sessions).slice(0, 8),
    topPages: [...cur.pageViews.entries()]
      .map(([path, views]) => ({ path, views }))
      .sort((a, b) => b.views - a.views).slice(0, 8),
  };
}

/** Funnel CSV (parity F1): steps vs previous period + product funnel + pages. */
export function funnelCsv(f: StoreFunnel, meta: { store: string; currency: string }): string {
  const row = (cells: unknown[]) => cells.map(csvCell).join(',');
  const lines = [
    row(['Store', meta.store]), row(['Report', 'funnel']),
    row(['Period', `last ${f.days} days`]), row(['Timezone', f.timezone]),
    row(['Currency (primary)', f.currency]),
    row(['Generated', f.generatedAt]),
    ...(f.truncated ? [row(['Note', 'Most recent 20,000 events only'])] : []), '',
    row(['Step', 'Sessions', 'Events', '% of visits', '% from previous step', 'Dropped off', 'Sessions previous period', 'Change %']),
    ...f.steps.map((s) => row([s.label, s.sessions, s.events, s.pctOfFirst,
      s.pctOfPrev ?? '', s.dropOff, s.prevSessions, s.changePct ?? ''])), '',
    row(['Overall conversion %', f.overallConversionPct ?? '']),
    row(['Overall conversion % previous period', f.prevOverallConversionPct ?? '']),
    row(['Orders (counted)', f.orders]),
    row([`Revenue (${f.currency})`, Math.round(f.revenue * 100) / 100]),
    row(['Orders previous period', f.prevOrders]),
    row([`Revenue previous period (${f.currency})`, Math.round(f.prevRevenue * 100) / 100]), '',
    row(['Currency', 'Orders (counted)', 'Revenue', 'Avg order value', 'Orders previous period', 'Revenue previous period']),
    ...f.byCurrency.map((e) => { const pe = f.prevByCurrency.find((x) => x.currency === e.currency);
      return row([e.currency, e.orders, Math.round(e.revenue * 100) / 100,
        Math.round(e.aov * 100) / 100, pe?.orders ?? 0,
        Math.round((pe?.revenue || 0) * 100) / 100]); }), '',
    row(['Product', 'Views', 'View sessions', 'Add-to-cart sessions', 'Units sold', 'Orders', 'Currency', 'Revenue', 'View-to-buy %']),
    ...f.productFunnel.map((p) => row([p.title, p.views, p.viewSessions, p.cartSessions,
      p.units, p.orders, p.currency, Math.round(p.revenue * 100) / 100, p.viewToBuyPct ?? ''])), '',
    row(['Landing page', 'Sessions']),
    ...f.landingPages.map((p) => row([p.path, p.sessions])), '',
    row(['Top page', 'Views']),
    ...f.topPages.map((p) => row([p.path, p.views])),
  ];
  return lines.join('\r\n');
}
