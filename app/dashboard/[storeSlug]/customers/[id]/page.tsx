import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { money, parseJSON, defaultSettings } from '@/lib/utils';
import { customerStats, whatsappLink, customerInitials } from '@/lib/customer-detail';
import { paymentMethodLabel } from '@/lib/order-detail';
import { CustomerDetailEdit } from '@/components/customer-detail-edit';
import { CustomerCrmPanel } from '@/components/customer-crm-panel';
import { parseTags } from '@/lib/customer-segments';
import { listAddresses } from '@/lib/customer-crm';

export const dynamic = 'force-dynamic';

// Customer detail (agent 40). Store-scoped: a customer id from another store
// 404s. Orders are matched by customerId OR email (checkout upserts by email,
// but older/manual orders may have customerId=null). Reviews, newsletter
// status and abandoned cart are matched by email within this store.
export default async function Page({ params }: { params: Promise<{ storeSlug: string; id: string }> }) {
  const { storeSlug, id } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const sid = ctx.store.id;
  const customer = await prisma.customer.findFirst({ where: { id, storeId: sid } });
  if (!customer) notFound();

  const [orders, reviews, subscriber, cart] = await Promise.all([
    prisma.order.findMany({
      where: { storeId: sid, OR: [{ customerId: customer.id }, { email: customer.email }] },
      include: { items: true }, orderBy: { createdAt: 'desc' },
    }),
    prisma.review.findMany({
      where: { storeId: sid, authorEmail: customer.email },
      include: { product: { select: { title: true, slug: true } } },
      orderBy: { createdAt: 'desc' }, take: 10,
    }).catch(() => []),
    prisma.subscriber.findFirst({ where: { storeId: sid, email: customer.email } }).catch(() => null),
    prisma.abandonedCart.findFirst({ where: { storeId: sid, email: customer.email, recovered: false } }).catch(() => null),
  ]);

  const [events, addresses] = await Promise.all([
    prisma.customerEvent.findMany({ where: { storeId: sid, customerId: customer.id }, orderBy: { createdAt: 'desc' }, take: 100 }).catch(() => []),
    listAddresses(customer).catch(() => []),
  ]);
  const timeline = [
    ...events.map((e) => ({ id: e.id, kind: e.type, body: e.body, actor: e.actor, at: e.createdAt.toISOString() })),
    ...orders.map((o) => ({ id: `order-${o.id}`, kind: 'order', body: `Order ${o.number} · ${o.status} · ${o.total}`, actor: '', at: o.createdAt.toISOString() })),
    ...reviews.map((r) => ({ id: `review-${r.id}`, kind: 'review', body: `${r.rating}★ ${r.title || 'Review'} (${r.status})`, actor: '', at: r.createdAt.toISOString() })),
    { id: 'joined', kind: 'created', body: 'Customer added', actor: '', at: customer.createdAt.toISOString() },
  ].sort((a, b) => b.at.localeCompare(a.at));
  const currency = parseJSON((ctx.store as any).settings, defaultSettings).currency || 'Rs';
  const s = customerStats(orders);
  const wa = whatsappLink(customer.phone);
  const canDelete = ['owner', 'admin'].includes(ctx.role);
  const kpi = (label: string, value: string) => (
    <div className="card kpi"><span className="muted">{label}</span><b>{value}</b></div>
  );

  return <div>
    <Link href={`/dashboard/${storeSlug}/customers`} className="muted">← Back to customers</Link>
    <div className="row" style={{ marginTop: 12, alignItems: 'center', gap: 14 }}>
      <span aria-hidden style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 700, background: 'rgba(124,58,237,.15)', color: '#7c3aed' }}>{customerInitials(customer.name)}</span>
      <div>
        <h1 style={{ margin: 0 }}>{customer.name} <span className="pill">{s.segmentLabel}</span></h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Customer since {customer.createdAt.toLocaleDateString()} · {customer.points} loyalty points
          {subscriber ? ` · Newsletter: ${subscriber.status}` : ' · Not subscribed to newsletter'}
        </p>
      </div>
    </div>

    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))', marginTop: 20 }}>
      {kpi('Total spent', money(s.totalSpent, currency))}
      {kpi('Orders', `${s.paidOrderCount}${s.cancelledCount ? ` (+${s.cancelledCount} cancelled)` : ''}`)}
      {kpi('Avg order', money(s.averageOrderValue, currency))}
      {kpi('Last order', s.lastOrderAt ? `${s.lastOrderAt.toLocaleDateString()}${s.daysSinceLastOrder !== null ? ` (${s.daysSinceLastOrder}d ago)` : ''}` : '—')}
    </div>

    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', marginTop: 20, alignItems: 'start' }}>
      <div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Contact</h3>
          <p>
            <a href={`mailto:${customer.email}`}>{customer.email}</a>
            {customer.phone && <><br /><a href={`tel:${customer.phone}`}>{customer.phone}</a>
              {wa && <> · <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a></>}</>}
            {(customer.address || customer.city) && <><br />{[customer.address, customer.city].filter(Boolean).join(', ')}</>}
          </p>
          {cart && <p style={{ color: '#92400e', fontWeight: 600, fontSize: 13 }}>
            Abandoned cart worth {money(cart.total, currency)} since {cart.createdAt.toLocaleDateString()} — worth a follow-up.
          </p>}
        </div>

        <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>Edit customer</h3>
          <CustomerDetailEdit slug={storeSlug} canDelete={canDelete}
            customer={{ id: customer.id, name: customer.name, email: customer.email, phone: customer.phone, address: customer.address, city: customer.city, status: (customer as any).status }} />
        </div>

        {s.topProducts.length > 0 && <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>Most bought</h3>
          <table><tbody>{s.topProducts.map((p) => (
            <tr key={p.title}><td>{p.title}</td><td>×{p.quantity}</td><td>{money(p.spent, currency)}</td></tr>
          ))}</tbody></table>
        </div>}

        <div style={{ marginTop: 18 }}>
          <CustomerCrmPanel slug={storeSlug} customerId={customer.id} canManage={canDelete}
            initialTags={parseTags((customer as any).tags)} initialNote={(customer as any).note ?? ''}
            initialAddresses={addresses.map((a) => ({ id: a.id, label: a.label, name: a.name, phone: a.phone, line: a.line, city: a.city, country: a.country, isDefault: a.isDefault }))}
            initialTimeline={timeline} />
        </div>

        {reviews.length > 0 && <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>Reviews ({reviews.length})</h3>
          {reviews.map((r) => <p key={r.id} style={{ margin: '10px 0' }}>
            {'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)} <b>{r.title || r.product.title}</b>
            <span className="pill" style={{ marginLeft: 8 }}>{r.status}</span><br />
            <span className="muted">{r.body} — on {r.product.title}, {r.createdAt.toLocaleDateString()}</span>
          </p>)}
        </div>}
      </div>

      <div className="card" style={{ overflowX:'visible' }}>
        <h3 style={{ marginTop: 0 }}>Order history ({s.orderCount})</h3>
        {orders.length === 0
          ? <p className="muted">No orders yet. Orders from checkout with this email will appear here automatically.</p>
          : <table>
            <thead><tr><th>Order</th><th>Items</th><th>Payment</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
            <tbody>{orders.map((o) => <tr key={o.id}>
              <td><Link href={`/dashboard/${storeSlug}/orders/${o.id}`}>{o.number}</Link></td>
              <td>{o.items.reduce((n, i) => n + i.quantity, 0)}</td>
              <td>{paymentMethodLabel(o.paymentMethod)}</td>
              <td><span className="pill">{o.status}</span></td>
              <td>{money(o.total, currency)}</td>
              <td>{o.createdAt.toLocaleDateString()}</td>
            </tr>)}</tbody>
          </table>}
        {s.firstOrderAt && <p className="muted" style={{ fontSize: 13 }}>
          First order {s.firstOrderAt.toLocaleDateString()}
          {Object.keys(s.byStatus).length > 1 && <> · {Object.entries(s.byStatus).map(([k, v]) => `${v} ${k}`).join(', ')}</>}
        </p>}
      </div>
    </div>
  </div>;
}
