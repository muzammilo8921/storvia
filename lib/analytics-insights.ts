// Analytics insights: ONE money definition plus COD-vs-prepaid split, COD
// refusal, top products and period-compare windows. Pure functions over
// plain order rows — no DB, unit-testable.
//
// Money definition (used by store-analytics, sales-report, funnel, cohorts):
//   counted  = isCountedOrder (not draft/cancelled/refused; refunded/returned
//              only when a partial refund leaves a net remainder)
//   revenue  = netOrderRevenue (total minus refunded amount), never gross
//   booked   = counted revenue (incl. still-pending COD — labelled as such)
//   confirmed= counted revenue in confirmed/shipped/delivered
//   collected= counted revenue with paymentStatus=paid or status=delivered
// Currencies are NEVER summed together: every scalar money field is the
// PRIMARY currency only (store currency when it has counted orders, else the
// dominant counted currency; callers may pin it via opts.currency for period
// comparisons), and `byCurrency` carries each currency separately.
// Day/month boundaries use the store timezone (default Asia/Karachi), never
// server-local time. There is no 'refused' order status yet; returned COD
// parcels are the refusal proxy and are labelled that way in the UI.
export type InsightOrder = {
  id: string; status: string; paymentMethod: string; paymentStatus?: string;
  city?: string; total: number; createdAt: Date; refundedMinor?: number; currency?: string;
  items: { title: string; variant?: string; price: number; quantity: number; productId?: string | null }[];
};

export const EXCLUDED_STATUSES = ['cancelled', 'refunded', 'returned', 'refused'] as const;
/** Net revenue after refunds: partial refunds keep the remainder as revenue
 *  instead of excluding the whole order. */
export const netOrderRevenue = (o: { total: number; refundedMinor?: number; currency?: string }) => {
  const exp = ['JPY','KRW','VND'].includes((o.currency || 'PKR').toUpperCase()) ? 0 : 2;
  return Math.max(0, (Number(o.total) || 0) - Math.max(0, Number(o.refundedMinor) || 0) / 10 ** exp);
};
/** Item-revenue scale so product sums follow net revenue after a partial
 *  refund (item prices themselves are gross). 1 when no refund recorded. */
export const netItemFactor = (o: { total: number; refundedMinor?: number; currency?: string }) =>
  (o.refundedMinor || 0) > 0 && o.total > 0 ? netOrderRevenue(o) / o.total : 1;
/** THE counted-order predicate, shared by every analytics surface. */
export const isCountedOrder = (o: { status: string; total?: number; refundedMinor?: number; currency?: string }) => {
  const st = (o.status || '').toLowerCase();
  if (['cancelled', 'refused', 'draft'].includes(st)) return false;
  if (['refunded', 'returned'].includes(st))
    // Legacy one-shot flips have refundedMinor=0 (full); ledger full refunds
    // net to ~0. A partial amount recorded on a terminal status still counts
    // its remainder.
    return (o.refundedMinor || 0) > 0 && netOrderRevenue(o as any) > 0.005;
  return true;
};
export const isCodOrder = (o: { paymentMethod: string }) =>
  ['cod', 'cash_on_delivery', 'cash'].includes((o.paymentMethod || '').toLowerCase());
export const isRefusedOrder = (o: { status: string }) =>
  ['returned', 'refused'].includes((o.status || '').toLowerCase());
const isConfirmed = (o: InsightOrder) => ['confirmed', 'shipped', 'delivered'].includes(o.status);
const isCollected = (o: InsightOrder) =>
  (o.paymentStatus || '').toLowerCase() === 'paid' || o.status === 'delivered';
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

// ---- Currency grouping -----------------------------------------------------
const LEGACY_CURRENCY: Record<string, string> = {
  rs: 'PKR', 'rs.': 'PKR', pkr: 'PKR', $: 'USD', '€': 'EUR', '£': 'GBP',
};
/** Normalize a stored currency (code or legacy symbol) to an ISO code. */
export function normalizeCurrencyCode(v: unknown, fallback = 'PKR'): string {
  const raw = String(v ?? '').trim();
  const mapped = LEGACY_CURRENCY[raw.toLowerCase()];
  if (mapped) return mapped;
  if (/^[A-Za-z]{3}$/.test(raw)) return raw.toUpperCase();
  const fb = LEGACY_CURRENCY[String(fallback).trim().toLowerCase()];
  return fb || (/^[A-Za-z]{3}$/.test(fallback) ? fallback.toUpperCase() : 'PKR');
}
export const orderCurrency = (o: { currency?: string }, fallback = 'PKR') =>
  normalizeCurrencyCode(o.currency, fallback);

export type CurrencyRevenue = { currency: string; orders: number; revenue: number; aov: number };
/** Counted net revenue grouped by currency — the only way revenue is summed. */
export function revenueByCurrency(
  orders: { status: string; total: number; refundedMinor?: number; currency?: string }[],
  fallbackCurrency = 'PKR',
): CurrencyRevenue[] {
  const m = new Map<string, { currency: string; orders: number; revenue: number }>();
  for (const o of orders) {
    if (!isCountedOrder(o)) continue;
    const c = orderCurrency(o, fallbackCurrency);
    const e = m.get(c) || { currency: c, orders: 0, revenue: 0 };
    e.orders++; e.revenue += netOrderRevenue(o); m.set(c, e);
  }
  return [...m.values()]
    .map((e) => ({ ...e, aov: e.orders ? e.revenue / e.orders : 0 }))
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue || a.currency.localeCompare(b.currency));
}
/** Primary currency for scalar fields: preferred (store) currency when it has
 *  counted orders, else the dominant counted currency, else preferred/PKR. */
export function primaryCurrency(
  orders: { status: string; total: number; refundedMinor?: number; currency?: string }[],
  preferred?: string,
): string {
  const by = revenueByCurrency(orders, preferred || 'PKR');
  if (preferred) {
    const pref = normalizeCurrencyCode(preferred);
    if (by.some((e) => e.currency === pref)) return pref;
    if (!by.length) return pref;
  }
  return by[0]?.currency || 'PKR';
}
export const inCurrency = <T extends { currency?: string }>(orders: T[], currency: string, fallback = 'PKR') =>
  orders.filter((o) => orderCurrency(o, fallback) === currency);

// ---- Store-timezone day boundaries -----------------------------------------
export const DEFAULT_TIMEZONE = 'Asia/Karachi';
export function normalizeTimezone(v: unknown): string {
  if (typeof v === 'string' && v.trim()) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: v.trim() }); return v.trim(); }
    catch { /* fall through */ }
  }
  return DEFAULT_TIMEZONE;
}
const formatters = new Map<string, Intl.DateTimeFormat>();
const formatter = (tz: string) => {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23', weekday: 'short',
    });
    formatters.set(tz, f);
  }
  return f;
};
export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number };
export function zonedParts(d: Date, tz: string): ZonedParts {
  const p: Record<string, string> = {};
  for (const part of formatter(normalizeTimezone(tz)).formatToParts(d)) p[part.type] = part.value;
  return {
    year: +p.year, month: +p.month, day: +p.day,
    hour: +p.hour % 24, minute: +p.minute, second: +p.second,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
  };
}
const pad = (n: number) => String(n).padStart(2, '0');
export const zonedDayKey = (d: Date, tz: string = DEFAULT_TIMEZONE) => {
  const p = zonedParts(d, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};
export const shiftDayKey = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86_400_000).toISOString().slice(0, 10);
};
export const dayKeyDiff = (a: string, b: string) => { // b - a, in days
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86_400_000);
};
/** UTC instant of a wall-clock time in `tz` (iterative offset resolution,
 *  DST-safe; nonexistent spring-forward times resolve near the transition). */
export function zonedTimeToUtc(
  y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number, tz: string,
): Date {
  const zone = normalizeTimezone(tz);
  const target = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  let utc = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(utc), zone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const next = target - (asUtc - Math.floor(utc / 1000) * 1000);
    if (next === utc) break;
    utc = next;
  }
  return new Date(utc);
}
/** UTC instant of local midnight for a YYYY-MM-DD day key (or a Date's zoned day). */
export function zonedDayStart(day: string | Date, tz: string = DEFAULT_TIMEZONE): Date {
  const key = typeof day === 'string' ? day : zonedDayKey(day, tz);
  const [y, m, d] = key.split('-').map(Number);
  return zonedTimeToUtc(y, m, d, 0, 0, 0, 0, tz);
}
/** Same zoned wall-clock time, shifted by calendar days / years. */
export function shiftZoned(d: Date, tz: string, days = 0, years = 0): Date {
  const p = zonedParts(d, tz);
  const key = shiftDayKey(`${p.year + years}-${pad(p.month)}-${pad(p.day)}`, days);
  const [y, m, dd] = key.split('-').map(Number);
  return zonedTimeToUtc(y, m, dd, p.hour, p.minute, p.second, d.getMilliseconds(), tz);
}
export const zonedMonthIndex = (d: Date, tz: string = DEFAULT_TIMEZONE) => {
  const p = zonedParts(d, tz);
  return p.year * 12 + (p.month - 1);
};

export type PaymentSlice = {
  key: 'cod' | 'prepaid'; label: string; currency: string;
  /** allOrders/delivered/returned/cancelled count every currency (counts are
   *  currency-agnostic); orders/revenue/aov/units are primary-currency only. */
  allOrders: number; orders: number;
  revenue: number; sharePct: number; aov: number; units: number;
  pending: number; confirmedRevenue: number; collectedRevenue: number;
  delivered: number; returned: number; cancelled: number;
  /** returned ÷ (delivered + returned); null until a parcel resolves. */
  refusalRate: number | null; deliveryRate: number | null;
  byCurrency: CurrencyRevenue[];
};

function paymentSlice(key: 'cod' | 'prepaid', all: InsightOrder[], currency: string, primaryTotal: number): PaymentSlice {
  const mine = all.filter((o) => (key === 'cod') === isCodOrder(o));
  const okAll = mine.filter(isCountedOrder);
  const ok = inCurrency(okAll, currency);
  const revenue = sum(ok.map((o) => netOrderRevenue(o)));
  const delivered = mine.filter((o) => o.status === 'delivered').length;
  const returned = mine.filter(isRefusedOrder).length;
  return {
    key, label: key === 'cod' ? 'Cash on Delivery' : 'Prepaid', currency,
    allOrders: mine.length, orders: ok.length, revenue,
    sharePct: primaryTotal > 0 ? (revenue / primaryTotal) * 100 : 0,
    aov: ok.length ? revenue / ok.length : 0,
    units: sum(ok.flatMap((o) => o.items.map((i) => i.quantity))),
    pending: ok.filter((o) => o.status === 'pending').length,
    confirmedRevenue: sum(ok.filter(isConfirmed).map((o) => netOrderRevenue(o))),
    collectedRevenue: sum(ok.filter(isCollected).map((o) => netOrderRevenue(o))),
    delivered, returned,
    cancelled: mine.filter((o) => o.status === 'cancelled').length,
    refusalRate: pct(returned, delivered + returned),
    deliveryRate: pct(delivered, delivered + returned),
    byCurrency: revenueByCurrency(mine),
  };
}

export type CurrencyMoney = {
  currency: string; orders: number;
  bookedRevenue: number; confirmedRevenue: number; collectedRevenue: number;
};
export type CodSplit = {
  /** Scalar money fields are this currency only; see byCurrency for the rest. */
  currency: string;
  cod: PaymentSlice; prepaid: PaymentSlice;
  bookedRevenue: number; confirmedRevenue: number; collectedRevenue: number;
  byCurrency: CurrencyMoney[];
  byMethod: { method: string; currency: string; orders: number; revenue: number; sharePct: number }[];
};

/** COD vs prepaid split + booked→confirmed→collected, per currency.
 *  opts.currency pins the primary currency (period comparisons). */
export function codSplit(orders: InsightOrder[], opts: { currency?: string } = {}): CodSplit {
  const currency = opts.currency ? normalizeCurrencyCode(opts.currency) : primaryCurrency(orders);
  const ok = orders.filter(isCountedOrder);
  const okPrimary = inCurrency(ok, currency);
  const bookedRevenue = sum(okPrimary.map((o) => netOrderRevenue(o)));
  const byCurrency: CurrencyMoney[] = revenueByCurrency(orders).map((e) => {
    const rows = inCurrency(ok, e.currency);
    return {
      currency: e.currency, orders: e.orders, bookedRevenue: e.revenue,
      confirmedRevenue: sum(rows.filter(isConfirmed).map((o) => netOrderRevenue(o))),
      collectedRevenue: sum(rows.filter(isCollected).map((o) => netOrderRevenue(o))),
    };
  });
  const totalsByCurrency = new Map(byCurrency.map((e) => [e.currency, e.bookedRevenue]));
  const methods = new Map<string, { method: string; currency: string; orders: number; revenue: number }>();
  for (const o of ok) {
    const method = (o.paymentMethod || 'cod').toLowerCase();
    const c = orderCurrency(o);
    const k = `${method}|${c}`;
    const e = methods.get(k) || { method, currency: c, orders: 0, revenue: 0 };
    e.orders++; e.revenue += netOrderRevenue(o); methods.set(k, e);
  }
  return {
    currency,
    cod: paymentSlice('cod', orders, currency, bookedRevenue),
    prepaid: paymentSlice('prepaid', orders, currency, bookedRevenue),
    bookedRevenue,
    confirmedRevenue: sum(okPrimary.filter(isConfirmed).map((o) => netOrderRevenue(o))),
    collectedRevenue: sum(okPrimary.filter(isCollected).map((o) => netOrderRevenue(o))),
    byCurrency,
    byMethod: [...methods.values()]
      .map((m) => ({ ...m, sharePct: (totalsByCurrency.get(m.currency) || 0) > 0
        ? (m.revenue / (totalsByCurrency.get(m.currency) || 1)) * 100 : 0 }))
      .sort((a, b) => a.currency.localeCompare(b.currency) || b.revenue - a.revenue),
  };
}

export type RefusalStats = {
  returned: number; delivered: number; inTransit: number; attempted: number;
  /** returned ÷ (delivered + returned) — resolved parcels only. */
  refusalRate: number | null;
  /** returned ÷ all orders in period. */
  returnRate: number | null;
  /** Lost = returned total minus any net remainder kept, primary currency. */
  currency: string; lostRevenue: number;
  lostByCurrency: { currency: string; orders: number; lostRevenue: number }[];
  codRefusalRate: number | null; prepaidRefusalRate: number | null;
  byCity: { city: string; delivered: number; returned: number; refusalRate: number | null }[];
  topProducts: { title: string; currency: string; qty: number; orders: number; value: number }[];
};

/** Refusal/returns: returned parcels are the refusal proxy. */
export function refusalStats(orders: InsightOrder[], opts: { currency?: string } = {}): RefusalStats {
  const returnedOrders = orders.filter(isRefusedOrder);
  const delivered = orders.filter((o) => o.status === 'delivered').length;
  const returned = returnedOrders.length;
  const currency = opts.currency ? normalizeCurrencyCode(opts.currency)
    : orders.some(isCountedOrder) ? primaryCurrency(orders)
    : primaryCurrency(returnedOrders.map((o) => ({ ...o, status: 'delivered' })));
  const split = codSplit(orders, { currency });
  const cities = new Map<string, { city: string; delivered: number; returned: number }>();
  for (const o of orders) {
    if (o.status !== 'delivered' && !isRefusedOrder(o)) continue;
    const city = o.city || 'Unknown';
    const e = cities.get(city) || { city, delivered: 0, returned: 0 };
    if (o.status === 'delivered') e.delivered++; else e.returned++;
    cities.set(city, e);
  }
  // Kept remainder only counts when the shared predicate counts the order;
  // a fully returned/refunded parcel loses its whole total.
  const lostOf = (o: InsightOrder) =>
    Math.max(0, (Number(o.total) || 0) - (isCountedOrder(o) ? netOrderRevenue(o) : 0));
  const lostMap = new Map<string, { currency: string; orders: number; lostRevenue: number }>();
  for (const o of returnedOrders) {
    const c = orderCurrency(o);
    const e = lostMap.get(c) || { currency: c, orders: 0, lostRevenue: 0 };
    e.orders++; e.lostRevenue += lostOf(o); lostMap.set(c, e);
  }
  const lostByCurrency = [...lostMap.values()].sort((a, b) => b.orders - a.orders || a.currency.localeCompare(b.currency));
  const prods = new Map<string, { title: string; qty: number; orders: Set<string>; value: number }>();
  for (const o of inCurrency(returnedOrders, currency)) for (const i of o.items) {
    const e = prods.get(i.title) || { title: i.title, qty: 0, orders: new Set<string>(), value: 0 };
    e.qty += i.quantity; e.value += i.price * i.quantity * (o.total > 0 ? lostOf(o) / o.total : 0); e.orders.add(o.id); prods.set(i.title, e);
  }
  return {
    returned, delivered,
    inTransit: orders.filter((o) => o.status === 'shipped').length,
    attempted: delivered + returned,
    refusalRate: pct(returned, delivered + returned),
    returnRate: pct(returned, orders.length),
    currency,
    lostRevenue: lostMap.get(currency)?.lostRevenue || 0,
    lostByCurrency,
    codRefusalRate: split.cod.refusalRate, prepaidRefusalRate: split.prepaid.refusalRate,
    byCity: [...cities.values()]
      .map((c) => ({ ...c, refusalRate: pct(c.returned, c.delivered + c.returned) }))
      .sort((a, b) => b.returned - a.returned || (b.refusalRate ?? 0) - (a.refusalRate ?? 0))
      .slice(0, 8),
    topProducts: [...prods.values()]
      .map((p) => ({ title: p.title, currency, qty: p.qty, orders: p.orders.size, value: p.value }))
      .sort((a, b) => b.qty - a.qty).slice(0, 8),
  };
}

export type TopProduct = {
  title: string; currency: string; qty: number; revenue: number; orders: number;
  sharePct: number; avgPrice: number; topVariant: string;
  variants: { variant: string; qty: number; revenue: number }[];
  returnedQty: number; prevRevenue: number; changePct: number | null;
};

/** Top products (primary currency only — item prices are in order currency)
 *  with share, variant split, returns and vs-compare change. */
export function topProductsDetailed(
  current: InsightOrder[], previous: InsightOrder[] = [],
  opts: { limit?: number; sort?: 'revenue' | 'units'; currency?: string } = {},
): TopProduct[] {
  const currency = opts.currency ? normalizeCurrencyCode(opts.currency)
    : current.some(isCountedOrder) ? primaryCurrency(current) : primaryCurrency(previous);
  const ok = inCurrency(current.filter(isCountedOrder), currency);
  const itemRevenue = sum(ok.flatMap((o) => o.items.map((i) => i.price * i.quantity * netItemFactor(o))));
  const prevRev = new Map<string, number>();
  for (const o of inCurrency(previous.filter(isCountedOrder), currency)) for (const i of o.items)
    prevRev.set(i.title, (prevRev.get(i.title) || 0) + i.price * i.quantity * netItemFactor(o));
  const returnedQty = new Map<string, number>();
  for (const o of inCurrency(current.filter(isRefusedOrder), currency)) for (const i of o.items)
    returnedQty.set(i.title, (returnedQty.get(i.title) || 0) + i.quantity);
  const m = new Map<string, {
    title: string; qty: number; revenue: number; orders: Set<string>;
    variants: Map<string, { variant: string; qty: number; revenue: number }>;
  }>();
  for (const o of ok) for (const i of o.items) {
    const e = m.get(i.title) || { title: i.title, qty: 0, revenue: 0, orders: new Set<string>(), variants: new Map() };
    const rev = i.price * i.quantity * netItemFactor(o);
    e.qty += i.quantity; e.revenue += rev; e.orders.add(o.id);
    const v = i.variant || '';
    const ve = e.variants.get(v) || { variant: v, qty: 0, revenue: 0 };
    ve.qty += i.quantity; ve.revenue += rev; e.variants.set(v, ve);
    m.set(i.title, e);
  }
  const rows: TopProduct[] = [...m.values()].map((e) => {
    const variants = [...e.variants.values()].sort((a, b) => b.revenue - a.revenue);
    const prev = prevRev.get(e.title) || 0;
    return {
      title: e.title, currency, qty: e.qty, revenue: e.revenue, orders: e.orders.size,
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
 *  period last year, or none. Null start (all-time) has no comparison.
 *  With a timezone, boundaries stay on store-local days (DST-safe): a
 *  midnight-aligned window compares against the same number of whole
 *  store days immediately before it; last-year keeps wall-clock times. */
export function compareWindow(
  start: Date | null, end: Date, mode: CompareMode, timezone: string = DEFAULT_TIMEZONE,
): { start: Date; end: Date; label: string } | null {
  if (!start || mode === 'none') return null;
  const tz = normalizeTimezone(timezone);
  if (mode === 'year') {
    return { start: shiftZoned(start, tz, 0, -1), end: shiftZoned(end, tz, 0, -1), label: 'same period last year' };
  }
  const p = zonedParts(start, tz);
  if (p.hour === 0 && p.minute === 0 && p.second === 0 && start.getMilliseconds() === 0) {
    const days = dayKeyDiff(zonedDayKey(start, tz), zonedDayKey(end, tz)) + 1;
    return {
      start: zonedDayStart(shiftDayKey(zonedDayKey(start, tz), -days), tz),
      end: new Date(start.getTime() - 1),
      label: 'previous period',
    };
  }
  const span = end.getTime() - start.getTime();
  return {
    start: new Date(start.getTime() - span), end: new Date(start.getTime() - 1),
    label: 'previous period',
  };
}
