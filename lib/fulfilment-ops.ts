// Fulfilment operations: batch pick list, packing-slip data, dispatch SLA
// queue (parity §04 #34 pick list, #38 packing slip, #29 in-progress queue).
// Pure, dependency-free — callers pass orders they already loaded (store-
// scoped + authorised there); this module only aggregates and prioritises.

export type OpsLine = {
  title: string; variantTitle?: string | null; sku?: string | null;
  quantity: number; price?: number; binLocation?: string | null;
  productId?: string | null; variantId?: string | null;
};

export type OpsOrder = {
  id: string; orderNumber?: string | number | null;
  createdAt: string | Date; status?: string;
  customerName?: string; city?: string;
  total?: number; codAmount?: number; currency?: string;
  express?: boolean; items: OpsLine[];
};

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

export type PickLine = {
  key: string; sku: string; title: string; variantTitle: string;
  binLocation: string; zone: string;
  totalQuantity: number; orderCount: number;
  orders: { orderId: string; orderRef: string; quantity: number }[];
  missingSku: boolean;
};

export type PickList = {
  lines: PickLine[];
  zones: { zone: string; lines: number; units: number }[];
  totalUnits: number; totalOrders: number; distinctSkus: number;
  exceptions: { orderRef: string; title: string; reason: string }[];
};

const orderRef = (o: OpsOrder) => String(o.orderNumber ?? o.id);
const zoneOf = (bin: string) => {
  const m = bin.trim().match(/^[A-Za-z]+/);
  return m ? m[0].toUpperCase() : 'Unsorted';
};

/**
 * Aggregate selected orders into one pick walk: same SKU/variant merged,
 * sorted by bin location (zone → aisle) so staff walk the shelves once.
 * Lines with no SKU or a non-positive quantity are flagged, never dropped
 * silently — quantity problems land in `exceptions`.
 */
export function buildPickList(orders: OpsOrder[]): PickList {
  const byKey = new Map<string, PickLine>();
  const exceptions: PickList['exceptions'] = [];
  let totalUnits = 0;

  for (const order of orders) {
    for (const item of order.items ?? []) {
      const qty = Math.floor(num(item.quantity));
      const title = String(item.title ?? '').trim() || 'Untitled item';
      if (qty <= 0) {
        exceptions.push({ orderRef: orderRef(order), title, reason: 'Quantity is zero or missing' });
        continue;
      }
      const sku = String(item.sku ?? '').trim();
      const variantTitle = String(item.variantTitle ?? '').trim();
      const key = sku
        ? `sku:${sku.toLowerCase()}`
        : `item:${item.variantId ?? item.productId ?? `${title}|${variantTitle}`}`;
      const bin = String(item.binLocation ?? '').trim();
      let line = byKey.get(key);
      if (!line) {
        line = {
          key, sku, title, variantTitle, binLocation: bin, zone: zoneOf(bin),
          totalQuantity: 0, orderCount: 0, orders: [], missingSku: !sku,
        };
        byKey.set(key, line);
      }
      if (!line.binLocation && bin) { line.binLocation = bin; line.zone = zoneOf(bin); }
      line.totalQuantity += qty;
      totalUnits += qty;
      const existing = line.orders.find((o) => o.orderId === order.id);
      if (existing) existing.quantity += qty;
      else { line.orders.push({ orderId: order.id, orderRef: orderRef(order), quantity: qty }); line.orderCount++; }
    }
  }

  const lines = [...byKey.values()].sort((a, b) =>
    (a.binLocation || '￿').localeCompare(b.binLocation || '￿', undefined, { numeric: true })
    || a.title.localeCompare(b.title) || a.variantTitle.localeCompare(b.variantTitle));

  const zoneMap = new Map<string, { zone: string; lines: number; units: number }>();
  for (const line of lines) {
    const z = zoneMap.get(line.zone) ?? { zone: line.zone, lines: 0, units: 0 };
    z.lines++; z.units += line.totalQuantity;
    zoneMap.set(line.zone, z);
  }
  return {
    lines,
    zones: [...zoneMap.values()].sort((a, b) => a.zone.localeCompare(b.zone)),
    totalUnits, totalOrders: orders.length, distinctSkus: lines.length, exceptions,
  };
}

/** Structured packing-slip content (print view renders this; prices optional). */
export function packingSlip(order: OpsOrder, opts: { hidePrices?: boolean; storeName?: string } = {}) {
  const hide = opts.hidePrices ?? true; // gift-safe default, Shopify/Woo behaviour
  const lines = (order.items ?? [])
    .filter((i) => Math.floor(num(i.quantity)) > 0)
    .map((i) => ({
      title: String(i.title ?? ''), variantTitle: String(i.variantTitle ?? ''),
      sku: String(i.sku ?? ''), quantity: Math.floor(num(i.quantity)),
      ...(hide ? {} : { unitPrice: round2(num(i.price)), lineTotal: round2(num(i.price) * Math.floor(num(i.quantity))) }),
    }));
  return {
    storeName: opts.storeName ?? '', orderRef: orderRef(order),
    customerName: order.customerName ?? '', city: order.city ?? '',
    currency: order.currency ?? 'PKR', lines,
    totalUnits: lines.reduce((s, l) => s + l.quantity, 0),
    codAmount: Math.max(0, round2(num(order.codAmount))),
    ...(hide ? {} : { total: round2(num(order.total)) }),
  };
}

// ---- Dispatch SLA queue ----------------------------------------------------

export type SlaState = 'breached' | 'due_soon' | 'on_track' | 'done';
const DONE_STATUSES = new Set(['shipped', 'delivered', 'cancelled', 'refunded', 'returned', 'completed']);

export function slaStatus(
  order: OpsOrder, now: Date = new Date(), targetHours = 24, dueSoonHours = 4,
): { state: SlaState; ageHours: number; hoursLeft: number } {
  const created = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
  const ageHours = Number.isFinite(created.getTime())
    ? Math.max(0, round2((now.getTime() - created.getTime()) / 3_600_000)) : 0;
  const hoursLeft = round2(targetHours - ageHours);
  if (DONE_STATUSES.has(String(order.status ?? '').toLowerCase())) {
    return { state: 'done', ageHours, hoursLeft };
  }
  const state: SlaState = hoursLeft < 0 ? 'breached' : hoursLeft <= dueSoonHours ? 'due_soon' : 'on_track';
  return { state, ageHours, hoursLeft };
}

/**
 * Work queue in the order staff should pick it: breached first, then express,
 * then oldest. Done orders are excluded. Returns orders + their SLA facts.
 */
export function dispatchQueue(
  orders: OpsOrder[], now: Date = new Date(), targetHours = 24,
): { order: OpsOrder; sla: ReturnType<typeof slaStatus>; priority: number }[] {
  const rank: Record<SlaState, number> = { breached: 0, due_soon: 1, on_track: 2, done: 3 };
  return orders
    .map((order) => ({ order, sla: slaStatus(order, now, targetHours), priority: 0 }))
    .filter((r) => r.sla.state !== 'done')
    .sort((a, b) => rank[a.sla.state] - rank[b.sla.state]
      || Number(b.order.express ?? false) - Number(a.order.express ?? false)
      || b.sla.ageHours - a.sla.ageHours)
    .map((r, i) => ({ ...r, priority: i + 1 }));
}

export function slaSummary(orders: OpsOrder[], now: Date = new Date(), targetHours = 24) {
  const states = orders.map((o) => slaStatus(o, now, targetHours).state);
  const count = (s: SlaState) => states.filter((x) => x === s).length;
  const open = states.length - count('done');
  return {
    open, breached: count('breached'), dueSoon: count('due_soon'), onTrack: count('on_track'),
    breachRatePercent: open > 0 ? round2((count('breached') / open) * 100) : 0,
  };
}
