import { prisma } from '@/lib/prisma';

/**
 * Owner platform analytics — every number comes from the real database
 * (orders/users/stores/products). No demo or estimated figures: where the
 * platform has no data source (e.g. page visits) nothing is invented.
 * Cancelled orders never count toward revenue.
 */
export type DayPoint = { date: string; label: string; revenue: number; orders: number; newUsers: number; newStores: number };
export type Slice = { label: string; value: number };
export type TopStore = { id: string; name: string; slug: string; plan: string; ownerEmail: string; revenue: number; orders: number; products: number };
export type TopProduct = { title: string; units: number; revenue: number };

export type OwnerAnalytics = {
  days: number;
  generatedAt: string;
  totals: { revenue: number; orders: number; users: number; stores: number; products: number; subscribers: number; aov: number; cancelled: number };
  period: { revenue: number; orders: number; newUsers: number; newStores: number };
  previous: { revenue: number; orders: number; newUsers: number; newStores: number };
  deltaPct: { revenue: number | null; orders: number | null; newUsers: number | null; newStores: number | null };
  series: DayPoint[];
  orderStatus: Slice[];
  paymentMethods: Slice[];
  planDistribution: Slice[];
  storeStatus: Slice[];
  topStores: TopStore[];
  topProducts: TopProduct[];
};

const DAY = 86_400_000;
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pct = (cur: number, prev: number): number | null => (prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10);

export function clampDays(raw: unknown): number {
  const n = Number(raw);
  return [7, 30, 90, 365].includes(n) ? n : 30;
}

export async function getOwnerAnalytics(daysInput: unknown = 30): Promise<OwnerAnalytics> {
  const days = clampDays(daysInput);
  const today = startOfDay(new Date());
  const periodStart = new Date(today.getTime() - (days - 1) * DAY);
  const prevStart = new Date(periodStart.getTime() - days * DAY);
  const notCancelled = { status: { not: 'cancelled' } };

  const [
    revenueAgg, orderCount, cancelled, userCount, storeCount, productCount, subscriberCount,
    windowOrders, windowUsers, windowStores,
    statusGroups, paymentGroups, planGroups, storeStatusGroups,
    topStoreGroups, topProductGroups,
  ] = await Promise.all([
    prisma.order.aggregate({ where: notCancelled, _sum: { total: true } }),
    prisma.order.count({ where: notCancelled }),
    prisma.order.count({ where: { status: 'cancelled' } }),
    prisma.user.count(),
    prisma.store.count(),
    prisma.product.count(),
    prisma.subscriber.count(),
    prisma.order.findMany({ where: { createdAt: { gte: prevStart } }, select: { total: true, status: true, createdAt: true } }),
    prisma.user.findMany({ where: { createdAt: { gte: prevStart } }, select: { createdAt: true } }),
    prisma.store.findMany({ where: { createdAt: { gte: prevStart } }, select: { createdAt: true } }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.groupBy({ by: ['paymentMethod'], where: notCancelled, _count: { _all: true }, _sum: { total: true } }),
    prisma.store.groupBy({ by: ['plan'], _count: { _all: true } }),
    prisma.store.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.groupBy({ by: ['storeId'], where: { ...notCancelled, createdAt: { gte: periodStart } }, _sum: { total: true }, _count: { _all: true }, orderBy: { _sum: { total: 'desc' } }, take: 8 }),
    prisma.orderItem.groupBy({ by: ['title'], where: { order: { ...notCancelled, createdAt: { gte: periodStart } } }, _sum: { quantity: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 8 }),
  ]);

  // Top-product revenue needs price*quantity, which groupBy cannot express.
  const productRevenue = new Map<string, number>();
  if (topProductGroups.length) {
    const items = await prisma.orderItem.findMany({
      where: { title: { in: topProductGroups.map(g => g.title) }, order: { ...notCancelled, createdAt: { gte: periodStart } } },
      select: { title: true, price: true, quantity: true },
    });
    for (const i of items) productRevenue.set(i.title, (productRevenue.get(i.title) || 0) + i.price * i.quantity);
  }

  const storeRows = topStoreGroups.length
    ? await prisma.store.findMany({
        where: { id: { in: topStoreGroups.map(g => g.storeId) } },
        select: { id: true, name: true, slug: true, plan: true, owner: { select: { email: true } }, _count: { select: { products: true } } },
      })
    : [];
  const storeById = new Map(storeRows.map(s => [s.id, s]));

  const series: DayPoint[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(periodStart.getTime() + i * DAY);
    return { date: key(d), label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), revenue: 0, orders: 0, newUsers: 0, newStores: 0 };
  });
  const byDate = new Map(series.map(p => [p.date, p]));
  const period = { revenue: 0, orders: 0, newUsers: 0, newStores: 0 };
  const previous = { revenue: 0, orders: 0, newUsers: 0, newStores: 0 };
  const bucket = (d: Date) => (d >= periodStart ? period : previous);

  for (const o of windowOrders) {
    if (o.status === 'cancelled') continue;
    const b = bucket(o.createdAt); b.revenue += o.total; b.orders += 1;
    const p = byDate.get(key(o.createdAt)); if (p) { p.revenue += o.total; p.orders += 1; }
  }
  for (const u of windowUsers) { bucket(u.createdAt).newUsers += 1; const p = byDate.get(key(u.createdAt)); if (p) p.newUsers += 1; }
  for (const s of windowStores) { bucket(s.createdAt).newStores += 1; const p = byDate.get(key(s.createdAt)); if (p) p.newStores += 1; }

  const revenue = revenueAgg._sum.total || 0;
  const slices = (rows: { label: string; value: number }[]) => rows.filter(r => r.value > 0).sort((a, b) => b.value - a.value);

  return {
    days,
    generatedAt: new Date().toISOString(),
    totals: { revenue, orders: orderCount, users: userCount, stores: storeCount, products: productCount, subscribers: subscriberCount, aov: orderCount ? revenue / orderCount : 0, cancelled },
    period, previous,
    deltaPct: { revenue: pct(period.revenue, previous.revenue), orders: pct(period.orders, previous.orders), newUsers: pct(period.newUsers, previous.newUsers), newStores: pct(period.newStores, previous.newStores) },
    series,
    orderStatus: slices(statusGroups.map(g => ({ label: g.status, value: g._count._all }))),
    paymentMethods: slices(paymentGroups.map(g => ({ label: g.paymentMethod, value: g._count._all }))),
    planDistribution: slices(planGroups.map(g => ({ label: g.plan || 'free', value: g._count._all }))),
    storeStatus: slices(storeStatusGroups.map(g => ({ label: g.status, value: g._count._all }))),
    topStores: topStoreGroups.flatMap(g => {
      const s = storeById.get(g.storeId); if (!s) return [];
      return [{ id: s.id, name: s.name, slug: s.slug, plan: s.plan, ownerEmail: s.owner.email, revenue: g._sum.total || 0, orders: g._count._all, products: s._count.products }];
    }),
    topProducts: topProductGroups.map(g => ({ title: g.title, units: g._sum.quantity || 0, revenue: productRevenue.get(g.title) || 0 })),
  };
}

/** Daily-series CSV for the owner analytics export (same figures as the charts;
 *  totals row is the sum of the exported rows so the file is self-consistent). */
export function ownerAnalyticsCsv(a: OwnerAnalytics): string {
  const head = 'Date,Revenue,Orders,New users,New stores';
  const rows = a.series.map(p => [p.date, p.revenue.toFixed(2), p.orders, p.newUsers, p.newStores].join(','));
  const sum = (pick: (p: DayPoint) => number) => a.series.reduce((t, p) => t + pick(p), 0);
  const total = ['Total', sum(p => p.revenue).toFixed(2), sum(p => p.orders), sum(p => p.newUsers), sum(p => p.newStores)].join(',');
  return [head, ...rows, total].join('\n') + '\n';
}
