// Owner revenue reports — pure aggregation over real Order/Store/Plan rows.
// No demo data: callers pass rows read from Prisma. GMV excludes
// cancelled/refunded/returned orders (matches owner overview's cancelled rule).
export type RevenueOrder = {
  id: string; number: string; storeId: string; status: string;
  paymentMethod: string; subtotal: number; discount: number;
  shipping: number; tax: number; total: number; createdAt: Date;
  refundedMinor?: number; currency?: string;
  store?: { name: string; slug: string; plan?: string } | null;
  items?: { title: string; price: number; quantity: number }[];
};
export type RevenueStore = { id: string; name: string; slug: string; plan: string; status: string };
export type RevenuePlan = { name: string; price: number; active: boolean };

export const REVENUE_RANGES = [7, 30, 90, 365] as const;
export type RevenueRange = (typeof REVENUE_RANGES)[number] | 'all';
export const parseRange = (v: string | null | undefined): RevenueRange =>
  v === 'all' ? 'all' : (REVENUE_RANGES as readonly number[]).includes(Number(v)) ? (Number(v) as RevenueRange) : 30;

export const netRevenue = (o: { total: number; refundedMinor?: number; currency?: string }) =>
  Math.max(0, (Number(o.total) || 0) - Math.max(0, Number(o.refundedMinor) || 0) / 100);
export const isRevenueOrder = (o: { status: string; total?: number; refundedMinor?: number }) => {
  const st = o.status.toLowerCase();
  if (['cancelled', 'refused', 'draft'].includes(st)) return false;
  if (['refunded', 'returned'].includes(st)) return (o.refundedMinor || 0) > 0 && netRevenue(o as any) > 0.005;
  return true;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function buildRevenueReport(orders: RevenueOrder[], stores: RevenueStore[], plans: RevenuePlan[],
  range: RevenueRange, now = new Date()) {
  const start = range === 'all' ? null : new Date(now.getTime() - range * 86400_000);
  const prevStart = range === 'all' ? null : new Date(now.getTime() - 2 * range * 86400_000);
  const inRange = orders.filter(o => !start || o.createdAt >= start);
  const prev = start && prevStart ? orders.filter(o => o.createdAt >= prevStart && o.createdAt < start) : [];
  const valid = inRange.filter(isRevenueOrder);
  const sum = (rows: RevenueOrder[], k: 'total'|'subtotal'|'discount'|'shipping'|'tax') =>
    r2(rows.reduce((a, o) => a + (Number(o[k]) || 0), 0));
  const gmv = r2(valid.reduce((a,o)=>a+netRevenue(o),0)), prevGmv = r2(prev.filter(isRevenueOrder).reduce((a,o)=>a+netRevenue(o),0));
  const deltaPct = prevGmv > 0 ? r2(((gmv - prevGmv) / prevGmv) * 100) : null;

  const group = <K extends string>(rows: RevenueOrder[], key: (o: RevenueOrder) => K) => {
    const m = new Map<K, { key: K; orders: number; revenue: number }>();
    for (const o of rows) { const k = key(o); const e = m.get(k) || { key: k, orders: 0, revenue: 0 };
      e.orders++; e.revenue = r2(e.revenue + netRevenue(o)); m.set(k, e); }
    return [...m.values()].sort((a, b) => b.revenue - a.revenue);
  };

  // Daily series (zero-filled for finite ranges; sparse days for 'all')
  const dailyMap = new Map<string, { date: string; orders: number; revenue: number }>();
  if (start && range !== 'all') for (let i = range - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400_000); dailyMap.set(dayKey(d), { date: dayKey(d), orders: 0, revenue: 0 });
  }
  for (const o of valid) { const k = dayKey(o.createdAt);
    const e = dailyMap.get(k) || { date: k, orders: 0, revenue: 0 };
    e.orders++; e.revenue = r2(e.revenue + netRevenue(o)); dailyMap.set(k, e); }
  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const monthlyMap = new Map<string, { month: string; orders: number; revenue: number }>();
  // Zero-fill months inside a finite range (like daily above) so the
  // by-month chart doesn't silently drop zero-sales months and make
  // non-adjacent months look consecutive. 'all' stays sparse to avoid
  // unbounded bars for very old first orders.
  if (start) {
    const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    while (cur.getTime() <= end) {
      const k = dayKey(cur).slice(0, 7);
      monthlyMap.set(k, { month: k, orders: 0, revenue: 0 });
      cur.setUTCMonth(cur.getUTCMonth() + 1);
    }
  }
  for (const o of valid) { const k = dayKey(o.createdAt).slice(0, 7);
    const e = monthlyMap.get(k) || { month: k, orders: 0, revenue: 0 };
    e.orders++; e.revenue = r2(e.revenue + netRevenue(o)); monthlyMap.set(k, e); }

  const storeRows = group(valid, o => o.storeId).map(g => {
    const s = stores.find(x => x.id === g.key);
    return { storeId: g.key, name: s?.name || valid.find(o => o.storeId === g.key)?.store?.name || g.key,
      slug: s?.slug || '', plan: s?.plan || 'free', orders: g.orders, revenue: g.revenue,
      sharePct: gmv > 0 ? r2((g.revenue / gmv) * 100) : 0 };
  });

  const prodMap = new Map<string, { title: string; units: number; revenue: number }>();
  for (const o of valid) for (const it of o.items || []) {
    const e = prodMap.get(it.title) || { title: it.title, units: 0, revenue: 0 };
    e.units += it.quantity; e.revenue = r2(e.revenue + it.price * it.quantity); prodMap.set(it.title, e);
  }

  // Plan MRR estimate: active stores on a priced plan x plan price.
  // Honest label: plans are owner-assigned (no online purchase), so this is
  // contracted/expected MRR, not collected subscription revenue.
  const priceOf = (name: string) => plans.find(p => p.name.toLowerCase() === (name || 'free').toLowerCase())?.price || 0;
  const planRows = [...new Set(stores.map(s => s.plan || 'free'))].map(name => {
    const onPlan = stores.filter(s => (s.plan || 'free') === name);
    const active = onPlan.filter(s => s.status === 'active').length;
    return { plan: name, price: priceOf(name), stores: onPlan.length, activeStores: active,
      mrr: r2(active * priceOf(name)),
      gmv: r2(valid.filter(o => (stores.find(s => s.id === o.storeId)?.plan || 'free') === name)
        .reduce((a, o) => a + netRevenue(o), 0)) };
  }).sort((a, b) => b.mrr - a.mrr || b.gmv - a.gmv);

  return {
    range, generatedAt: now.toISOString(),
    totals: { gmv, orders: valid.length, allOrders: inRange.length,
      cancelled: inRange.length - valid.length,
      aov: valid.length ? r2(gmv / valid.length) : 0,
      subtotal: sum(valid, 'subtotal'), discounts: sum(valid, 'discount'),
      shipping: sum(valid, 'shipping'), tax: sum(valid, 'tax'),
      prevGmv, deltaPct, storesWithSales: storeRows.length,
      mrrEstimate: r2(planRows.reduce((a, p) => a + p.mrr, 0)),
      arrEstimate: r2(planRows.reduce((a, p) => a + p.mrr, 0) * 12) },
    daily, monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    byStatus: group(inRange, o => o.status.toLowerCase()),
    byPayment: group(valid, o => (o.paymentMethod || 'cod').toLowerCase()),
    topStores: storeRows.slice(0, 20),
    topProducts: [...prodMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 20),
    plans: planRows,
  };
}
export type RevenueReport = ReturnType<typeof buildRevenueReport>;

import { csvCell } from './sanitize';
export function revenueCsv(report: RevenueReport, orders: RevenueOrder[]): string {
  const lines = ['order,store,slug,plan,status,payment,subtotal,discount,shipping,tax,total,created_at'];
  for (const o of orders) lines.push([o.number, o.store?.name || '', o.store?.slug || '',
    o.store?.plan || '', o.status, o.paymentMethod, o.subtotal, o.discount, o.shipping,
    o.tax, o.total, o.createdAt.toISOString()].map(csvCell).join(','));
  lines.push('', `summary_gmv,${report.totals.gmv}`, `summary_orders,${report.totals.orders}`,
    `summary_mrr_estimate,${report.totals.mrrEstimate}`);
  return lines.join('\n');
}
