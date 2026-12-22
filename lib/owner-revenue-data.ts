import { prisma } from '@/lib/prisma';
import { buildRevenueReport, parseRange, type RevenueOrder } from '@/lib/owner-revenue';

// Reads real rows only. Finite ranges fetch current + previous period so the
// delta is computed from the database, never estimated.
export async function loadRevenueReport(rangeParam?: string | null) {
  const range = parseRange(rangeParam);
  const since = range === 'all' ? undefined : new Date(Date.now() - 2 * range * 86400_000);
  const [orders, stores, plans] = await Promise.all([
    prisma.order.findMany({
      where: since ? { createdAt: { gte: since } } : undefined,
      orderBy: { createdAt: 'desc' },
      select: { id: true, number: true, storeId: true, status: true, paymentMethod: true,
        subtotal: true, discount: true, shipping: true, tax: true, total: true, createdAt: true,
        store: { select: { name: true, slug: true, plan: true } },
        items: { select: { title: true, price: true, quantity: true } } },
    }),
    prisma.store.findMany({ select: { id: true, name: true, slug: true, plan: true, status: true } }),
    prisma.plan.findMany({ select: { name: true, price: true, active: true } }),
  ]);
  const rows = orders as unknown as RevenueOrder[];
  const report = buildRevenueReport(rows, stores as any, plans, range);
  const start = range === 'all' ? null : new Date(Date.now() - range * 86400_000);
  const rangeOrders = start ? rows.filter(o => o.createdAt >= start) : rows;
  return { report, rangeOrders };
}
