// Customer detail: pure derivations for the profile page. Paid/segment
// definitions come from lib/customer-segments (single source, §06 B1).

import { builtinSegment, isPaidOrder } from './customer-segments';

export type CustomerOrderLike = {
  status: string;
  total: number;
  createdAt: Date | string;
  items?: { title: string; quantity: number; price: number }[];
};

export type CustomerStats = {
  orderCount: number;        // all orders incl. cancelled
  paidOrderCount: number;    // paid (not cancelled/refunded/returned)
  cancelledCount: number;
  totalSpent: number;        // paid totals only
  averageOrderValue: number; // totalSpent / paidOrderCount
  firstOrderAt: Date | null;
  lastOrderAt: Date | null;
  daysSinceLastOrder: number | null;
  byStatus: Record<string, number>;
  topProducts: { title: string; quantity: number; spent: number }[];
  segment: 'new' | 'repeat' | 'vip' | 'at-risk' | 'no-orders';
  segmentLabel: string;
};

const DAY = 86_400_000;

export function customerStats(orders: CustomerOrderLike[], now = new Date()): CustomerStats {
  const sorted = [...orders].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const paid = sorted.filter((o) => isPaidOrder(o.status));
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

  const segment = builtinSegment({ ordersCount: paid.length, totalSpent,
    lastOrderAt: last ? last.toISOString() : null }, now.getTime());
  const segmentLabel = ({ 'no-orders': 'No orders yet', 'at-risk': 'At risk — no order in 90+ days',
    vip: 'VIP customer', repeat: 'Repeat customer', new: 'New customer' } as const)[segment];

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
