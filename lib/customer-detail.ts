// Customer detail (agent 40): pure derivations for
// app/dashboard/[storeSlug]/customers/[id]/page.tsx. No DB access here so
// the maths is unit-testable and never fabricates data the schema lacks
// (Customer has no notes/tags/updatedAt — only contact fields, points,
// createdAt, and its orders).

export type CustomerOrderLike = {
  status: string;
  total: number;
  createdAt: Date | string;
  items?: { title: string; quantity: number; price: number }[];
};

export type CustomerStats = {
  orderCount: number;        // all orders incl. cancelled
  paidOrderCount: number;    // non-cancelled
  cancelledCount: number;
  totalSpent: number;        // non-cancelled totals only
  averageOrderValue: number; // totalSpent / paidOrderCount
  firstOrderAt: Date | null;
  lastOrderAt: Date | null;
  daysSinceLastOrder: number | null;
  byStatus: Record<string, number>;
  topProducts: { title: string; quantity: number; spent: number }[];
  segment: 'new' | 'repeat' | 'loyal' | 'at-risk' | 'no-orders';
  segmentLabel: string;
};

const DAY = 86_400_000;

export function customerStats(orders: CustomerOrderLike[], now = new Date()): CustomerStats {
  const sorted = [...orders].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const paid = sorted.filter((o) => o.status !== 'cancelled');
  const totalSpent = paid.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const byStatus: Record<string, number> = {};
  for (const o of sorted) byStatus[o.status] = (byStatus[o.status] || 0) + 1;

  const prod = new Map<string, { title: string; quantity: number; spent: number }>();
  for (const o of paid) for (const i of o.items || []) {
    const cur = prod.get(i.title) || { title: i.title, quantity: 0, spent: 0 };
    cur.quantity += i.quantity; cur.spent += i.price * i.quantity;
    prod.set(i.title, cur);
  }
  const topProducts = [...prod.values()]
    .sort((a, b) => b.quantity - a.quantity || b.spent - a.spent).slice(0, 5);

  const last = paid.length ? new Date(paid[paid.length - 1].createdAt) : null;
  const daysSinceLastOrder = last ? Math.max(0, Math.floor((now.getTime() - last.getTime()) / DAY)) : null;

  // Segment from real behaviour only: frequency + recency.
  let segment: CustomerStats['segment']; let segmentLabel: string;
  if (!paid.length) { segment = 'no-orders'; segmentLabel = 'No orders yet'; }
  else if (daysSinceLastOrder !== null && daysSinceLastOrder > 90 && paid.length >= 2) { segment = 'at-risk'; segmentLabel = 'At risk — no order in 90+ days'; }
  else if (paid.length >= 5) { segment = 'loyal'; segmentLabel = 'Loyal customer'; }
  else if (paid.length >= 2) { segment = 'repeat'; segmentLabel = 'Repeat customer'; }
  else { segment = 'new'; segmentLabel = 'New customer'; }

  return {
    orderCount: sorted.length,
    paidOrderCount: paid.length,
    cancelledCount: sorted.length - paid.length,
    totalSpent,
    averageOrderValue: paid.length ? totalSpent / paid.length : 0,
    firstOrderAt: sorted.length ? new Date(sorted[0].createdAt) : null,
    lastOrderAt: last,
    daysSinceLastOrder,
    byStatus,
    topProducts,
    segment,
    segmentLabel,
  };
}

/** wa.me link from a stored phone (digits only, leading 0 -> Pakistan 92). */
export function whatsappLink(phone: string | null | undefined): string | null {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('0')) d = '92' + d.slice(1);
  return d.length >= 10 ? `https://wa.me/${d}` : null;
}

export function customerInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
}
