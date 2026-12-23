// Analytics insights (parity 14: B1/B2/B9, A5, D2/D3): ONE money definition
// plus COD-vs-prepaid split, COD refusal, top products and period-compare
// windows. Pure functions over plain order rows — no DB, unit-testable.
//
// Money definition (used by store-analytics, sales-report and the funnel):
//   counted  = status not in cancelled/refunded/returned/refused
//   booked   = counted revenue (incl. still-pending COD — labelled as such)
//   confirmed= counted revenue in confirmed/shipped/delivered
//   collected= counted revenue with paymentStatus=paid or status=delivered
// There is no 'refused' order status yet; returned COD parcels are the
// refusal proxy and are labelled that way in the UI. If a refused status
// lands (orders area), it is already counted here.
export type InsightOrder = {
  id: string; status: string; paymentMethod: string; paymentStatus?: string;
  city?: string; total: number; createdAt: Date; refundedMinor?: number; currency?: string;
  items: { title: string; variant?: string; price: number; quantity: number; productId?: string | null }[];
};

export const EXCLUDED_STATUSES = ['cancelled', 'refunded', 'returned', 'refused'] as const;
/** Net revenue after refunds (parity 05 P0): partial refunds keep the
 *  remainder as revenue instead of excluding the whole order. */
export const netOrderRevenue = (o: { total: number; refundedMinor?: number; currency?: string }) => {
  const exp = ['JPY','KRW','VND'].includes((o.currency || 'PKR').toUpperCase()) ? 0 : 2;
  return Math.max(0, (Number(o.total) || 0) - Math.max(0, Number(o.refundedMinor) || 0) / 10 ** exp);
};
export const isCountedOrder = (o: { status: string; total?: number; refundedMinor?: number; currency?: string }) => {
  if (['cancelled', 'refused', 'draft'].includes(o.status)) return false;
  if (['refunded', 'returned'].includes(o.status))
    // Legacy one-shot flips have refundedMinor=0 (full); ledger full refunds
    // net to ~0. A partial amount recorded on a terminal status still counts
    // its remainder.
    return (o.refundedMinor || 0) > 0 && netOrderRevenue(o as any) > 0.005;
  return true;
};
export const isCodOrder = (o: { paymentMethod: string }) =>
  ['cod', 'cash_on_delivery', 'cash'].includes((o.paymentMethod || '').toLowerCase());
export const isRefusedOrder = (o: { status: string }) =>
  o.status === 'returned' || o.status === 'refused';
const isConfirmed = (o: InsightOrder) => ['confirmed', 'shipped', 'delivered'].includes(o.status);
const isCollected = (o: InsightOrder) =>
  (o.paymentStatus || '').toLowerCase() === 'paid' || o.status === 'delivered';
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export type PaymentSlice = {
  key: 'cod' | 'prepaid'; label: string; allOrders: number; orders: number;
  revenue: number; sharePct: number; aov: number; units: number;
  pending: number; confirmedRevenue: number; collectedRevenue: number;
  delivered: number; returned: number; cancelled: number;
  /** returned ÷ (delivered + returned); null until a parcel resolves. */
  refusalRate: number | null; deliveryRate: number | null;
};

function paymentSlice(key: 'cod' | 'prepaid', all: InsightOrder[], totalRevenue: number): PaymentSlice {
  const mine = all.filter((o) => (key === 'cod') === isCodOrder(o));
  const ok = mine.filter(isCountedOrder);
  const revenue = sum(ok.map((o) => netOrderRevenue(o)));
  const delivered = mine.filter((o) => o.status === 'delivered').length;
  const returned = mine.filter(isRefusedOrder).length;
  return {
    key, label: key === 'cod' ? 'Cash on Delivery' : 'Prepaid',
    allOrders: mine.length, orders: ok.length, revenue,
    sharePct: totalRevenue > 0 ? (revenue / totalRevenue) * 100 : 0,
    aov: ok.length ? revenue / ok.length : 0,
    units: sum(ok.flatMap((o) => o.items.map((i) => i.quantity))),
    pending: ok.filter((o) => o.status === 'pending').length,
    confirmedRevenue: sum(ok.filter(isConfirmed).map((o) => netOrderRevenue(o))),
    collectedRevenue: sum(ok.filter(isCollected).map((o) => netOrderRevenue(o))),
    delivered, returned,
    cancelled: mine.filter((o) => o.status === 'cancelled').length,
    refusalRate: pct(returned, delivered + returned),
    deliveryRate: pct(delivered, delivered + returned),
  };
}

export type CodSplit = {
  cod: PaymentSlice; prepaid: PaymentSlice;
  bookedRevenue: number; confirmedRevenue: number; collectedRevenue: number;
  byMethod: { method: string; orders: number; revenue: number; sharePct: number }[];
};

/** COD vs prepaid split (jan spec / parity B2+B9) + booked→confirmed→collected. */
export function codSplit(orders: InsightOrder[]): CodSplit {
  const ok = orders.filter(isCountedOrder);
  const bookedRevenue = sum(ok.map((o) => netOrderRevenue(o)));
  const methods = new Map<string, { method: string; orders: number; revenue: number }>();
  for (const o of ok) {
    const method = (o.paymentMethod || 'cod').toLowerCase();
    const e = methods.get(method) || { method, orders: 0, revenue: 0 };
    e.orders++; e.revenue += netOrderRevenue(o); methods.set(method, e);
  }
  return {
    cod: paymentSlice('cod', orders, bookedRevenue),
    prepaid: paymentSlice('prepaid', orders, bookedRevenue),
    bookedRevenue,
    confirmedRevenue: sum(ok.filter(isConfirmed).map((o) => netOrderRevenue(o))),
    collectedRevenue: sum(ok.filter(isCollected).map((o) => netOrderRevenue(o))),
    byMethod: [...methods.values()]
      .map((m) => ({ ...m, sharePct: bookedRevenue > 0 ? (m.revenue / bookedRevenue) * 100 : 0 }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

export type RefusalStats = {
  returned: number; delivered: number; inTransit: number; attempted: number;
  /** returned ÷ (delivered + returned) — resolved parcels only. */
  refusalRate: number | null;
  /** returned ÷ all orders in period. */
  returnRate: number | null;
  lostRevenue: number; codRefusalRate: number | null; prepaidRefusalRate: number | null;
  byCity: { city: string; delivered: number; returned: number; refusalRate: number | null }[];
  topProducts: { title: string; qty: number; orders: number; value: number }[];
};

/** Refusal/returns (parity B9): returned parcels are the refusal proxy. */
export function refusalStats(orders: InsightOrder[]): RefusalStats {
  const returnedOrders = orders.filter(isRefusedOrder);
  const delivered = orders.filter((o) => o.status === 'delivered').length;
  const returned = returnedOrders.length;
  const split = codSplit(orders);
  const cities = new Map<string, { city: string; delivered: number; returned: number }>();
  for (const o of orders) {
    if (o.status !== 'delivered' && !isRefusedOrder(o)) continue;
    const city = o.city || 'Unknown';
    const e = cities.get(city) || { city, delivered: 0, returned: 0 };
    if (o.status === 'delivered') e.delivered++; else e.returned++;
    cities.set(city, e);
  }
  const prods = new Map<string, { title: string; qty: number; orders: Set<string>; value: number }>();
  for (const o of returnedOrders) for (const i of o.items) {
    const e = prods.get(i.title) || { title: i.title, qty: 0, orders: new Set<string>(), value: 0 };
    e.qty += i.quantity; e.value += i.price * i.quantity; e.orders.add(o.id); prods.set(i.title, e);
  }
  return {
    returned, delivered,
    inTransit: orders.filter((o) => o.status === 'shipped').length,
    attempted: delivered + returned,
    refusalRate: pct(returned, delivered + returned),
    returnRate: pct(returned, orders.length),
    lostRevenue: sum(returnedOrders.map((o) => o.total)),
    codRefusalRate: split.cod.refusalRate, prepaidRefusalRate: split.prepaid.refusalRate,
    byCity: [...cities.values()]
      .map((c) => ({ ...c, refusalRate: pct(c.returned, c.delivered + c.returned) }))
      .sort((a, b) => b.returned - a.returned || (b.refusalRate ?? 0) - (a.refusalRate ?? 0))
      .slice(0, 8),
    topProducts: [...prods.values()]
      .map((p) => ({ title: p.title, qty: p.qty, orders: p.orders.size, value: p.value }))
      .sort((a, b) => b.qty - a.qty).slice(0, 8),
  };
}

export type TopProduct = {
  title: string; qty: number; revenue: number; orders: number;
  sharePct: number; avgPrice: number; topVariant: string;
  variants: { variant: string; qty: number; revenue: number }[];
  returnedQty: number; prevRevenue: number; changePct: number | null;
};

/** Top products with share, variant split, returns and vs-compare change. */
export function topProductsDetailed(
  current: InsightOrder[], previous: InsightOrder[] = [],
  opts: { limit?: number; sort?: 'revenue' | 'units' } = {},
): TopProduct[] {
  const ok = current.filter(isCountedOrder);
  const itemRevenue = sum(ok.flatMap((o) => o.items.map((i) => i.price * i.quantity)));
  const prevRev = new Map<string, number>();
  for (const o of previous.filter(isCountedOrder)) for (const i of o.items)
    prevRev.set(i.title, (prevRev.get(i.title) || 0) + i.price * i.quantity);
  const returnedQty = new Map<string, number>();
  for (const o of current.filter(isRefusedOrder)) for (const i of o.items)
    returnedQty.set(i.title, (returnedQty.get(i.title) || 0) + i.quantity);
  const m = new Map<string, {
    title: string; qty: number; revenue: number; orders: Set<string>;
    variants: Map<string, { variant: string; qty: number; revenue: number }>;
  }>();
  for (const o of ok) for (const i of o.items) {
    const e = m.get(i.title) || { title: i.title, qty: 0, revenue: 0, orders: new Set<string>(), variants: new Map() };
    e.qty += i.quantity; e.revenue += i.price * i.quantity; e.orders.add(o.id);
    const v = i.variant || '';
    const ve = e.variants.get(v) || { variant: v, qty: 0, revenue: 0 };
    ve.qty += i.quantity; ve.revenue += i.price * i.quantity; e.variants.set(v, ve);
    m.set(i.title, e);
  }
  const rows: TopProduct[] = [...m.values()].map((e) => {
    const variants = [...e.variants.values()].sort((a, b) => b.revenue - a.revenue);
    const prev = prevRev.get(e.title) || 0;
    return {
      title: e.title, qty: e.qty, revenue: e.revenue, orders: e.orders.size,
      sharePct: itemRevenue > 0 ? (e.revenue / itemRevenue) * 100 : 0,
      avgPrice: e.qty ? e.revenue / e.qty : 0,
      topVariant: variants[0]?.variant || '',
      variants: variants.slice(0, 5),
      returnedQty: returnedQty.get(e.title) || 0,
      prevRevenue: prev,
      changePct: prev === 0 ? (e.revenue === 0 ? 0 : null) : ((e.revenue - prev) / prev) * 100,
    };
  });
  rows.sort(opts.sort === 'units' ? (a, b) => b.qty - a.qty : (a, b) => b.revenue - a.revenue);
  return rows.slice(0, opts.limit ?? 10);
}

export type CompareMode = 'prev' | 'year' | 'none';
export const parseCompare = (v: string | null | undefined): CompareMode =>
  v === 'year' || v === 'none' ? v : 'prev';

/** Comparison window for [start,end]: previous equal-length period, same
 *  period last year, or none. Null start (all-time) has no comparison. */
export function compareWindow(
  start: Date | null, end: Date, mode: CompareMode,
): { start: Date; end: Date; label: string } | null {
  if (!start || mode === 'none') return null;
  if (mode === 'year') {
    const s = new Date(start); s.setFullYear(s.getFullYear() - 1);
    const e = new Date(end); e.setFullYear(e.getFullYear() - 1);
    return { start: s, end: e, label: 'same period last year' };
  }
  const span = end.getTime() - start.getTime();
  return {
    start: new Date(start.getTime() - span), end: new Date(start.getTime() - 1),
    label: 'previous period',
  };
}
