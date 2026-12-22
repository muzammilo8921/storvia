import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { parseJSON, defaultSettings } from '@/lib/utils';
import CustomersList from '@/components/customers-list';
import Link from 'next/link';
import type { CustomerRow } from '@/lib/customers-list';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const sid = ctx.store.id;
  const currency = parseJSON((ctx.store as any).settings, defaultSettings).currency || 'Rs';

  const [customers, orders] = await Promise.all([
    prisma.customer.findMany({ where: { storeId: sid }, orderBy: { createdAt: 'desc' } }),
    prisma.order.findMany({
      where: { storeId: sid },
      select: { id: true, number: true, status: true, total: true, createdAt: true, customerId: true, email: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // Link orders by customerId; fall back to email for older/unlinked orders in this store.
  const byCustomer = new Map<string, typeof orders>();
  const byEmail = new Map(customers.map((c) => [c.email.toLowerCase(), c.id]));
  for (const o of orders) {
    const cid = o.customerId || byEmail.get((o.email || '').toLowerCase());
    if (!cid) continue;
    const list = byCustomer.get(cid) || [];
    list.push(o);
    byCustomer.set(cid, list);
  }

  const rows: CustomerRow[] = customers.map((c) => {
    const mine = byCustomer.get(c.id) || [];
    const paid = mine.filter((o) => o.status !== 'cancelled');
    const totalSpent = paid.reduce((s, o) => s + o.total, 0);
    return {
      id: c.id, name: c.name, email: c.email, phone: c.phone, address: c.address, city: c.city,
      points: (c as any).points ?? 0, createdAt: c.createdAt.toISOString(),
      ordersCount: paid.length, cancelledCount: mine.length - paid.length,
      totalSpent, avgOrder: paid.length ? totalSpent / paid.length : 0,
      lastOrderAt: paid[0]?.createdAt.toISOString() ?? null,
      recentOrders: mine.slice(0, 10).map((o) => ({
        id: o.id, number: o.number, status: o.status, total: o.total, createdAt: o.createdAt.toISOString(),
      })),
    };
  });

  return (
    <div>
      <h1>Customers</h1>
      <p className="muted">
        Everyone who has bought from your store — added automatically at checkout — plus anyone you add manually.
        Search, segment by loyalty, see spend and order history, and export to CSV.
      </p>
      {customers.length>0&&<div className="row" style={{flexWrap:'wrap',gap:8,margin:'12px 0'}}><span className="muted">Open profile:</span>{customers.map(c=><Link key={c.id} className="pill" href={`/dashboard/${storeSlug}/customers/${c.id}`}>{c.name}</Link>)}</div>}
      <CustomersList slug={storeSlug} rows={rows} currency={currency} />
    </div>
  );
}
