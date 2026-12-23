import CustomSelect from '../../../../components/custom-select';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { money, parseJSON, defaultSettings } from '@/lib/utils';
import { ORDER_STATUSES, ORDERS_PAGE_SIZE, parseOrdersListParams, ordersWhere, ordersOrderBy, ordersQuery } from '@/lib/orders-list';
import OrderStatusSelect from '@/components/order-status-select';
import { isOwnerAdmin } from '@/lib/tenant';
import { EmptyState } from '@/components/empty-state';
import styles from './orders.module.css';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const p = parseOrdersListParams(await searchParams);
  const currency = parseJSON((ctx.store as any).settings, defaultSettings).currency || 'Rs';
  const where = ordersWhere(ctx.store.id, p);

  const [total, statusGroups, revenueAgg] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.groupBy({ by: ['status'], where: { storeId: ctx.store.id }, _count: { _all: true } }),
    prisma.order.aggregate({ where: { ...where, status: p.status || { notIn: ['cancelled','refunded','returned'] } }, _sum: { total: true }, _avg: { total: true }, _count: { _all: true } }),
  ]);
  const counts: Record<string, number> = {};
  let allCount = 0;
  for (const g of statusGroups) { counts[g.status] = g._count._all; allCount += g._count._all; }

  const pages = Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));
  const page = Math.min(p.page, pages);
  const orders = await prisma.order.findMany({
    where, orderBy: ordersOrderBy(p.sort), include: { items: true },
    skip: (page - 1) * ORDERS_PAGE_SIZE, take: ORDERS_PAGE_SIZE,
  });
  const base = `/dashboard/${storeSlug}/orders`;
  const filtered = !!(p.q || p.status);

  const tab = (label: string, status: typeof p.status, count: number) => (
    <Link key={label} href={`${base}${ordersQuery(p, { status, page: 1 })}`}
      aria-current={p.status === status ? 'page' : undefined}
      className={`${styles.tab}${p.status === status ? ` ${styles.tabActive}` : ''}`}>
      {label} <span className={styles.tabCount}>· {count}</span>
    </Link>
  );

  const statCards = [
    { label: filtered ? 'Matching orders' : 'Total orders', value: String(total), hint: `${allCount} all-time in this store` },
    ...(p.status !== 'cancelled' ? [
      { label: 'Revenue', value: money(revenueAgg._sum.total || 0, currency), hint: filtered ? 'For current filter' : 'Excl. cancelled/refunded' },
      { label: 'Average order', value: money(revenueAgg._avg.total || 0, currency), hint: revenueAgg._count._all > 0 ? `Across ${revenueAgg._count._all} order${revenueAgg._count._all === 1 ? '' : 's'}${p.status ? '' : ' (excl. cancelled)'}` : 'No orders yet' },
    ] : []),
    { label: 'Awaiting action', value: String(counts.pending || 0), hint: (counts.pending || 0) > 0 ? 'Pending orders to confirm' : 'All caught up' },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Orders</h1>
          <p className="muted">
            {total} {filtered ? 'matching ' : ''}order{total === 1 ? '' : 's'}
            {p.q && <> for “{p.q}”</>}
          </p>
        </div>
        {isOwnerAdmin(ctx.role)&&<a className={styles.export} href={`/api/dashboard/${storeSlug}/export-orders${ordersQuery(p,{page:1})}`}>Export CSV ↓</a>}
      </div>

      <div className={styles.stats}>
        {statCards.map((s, i) => (
          <div key={s.label} className={styles.stat} style={{ animationDelay: `${i * 70}ms` }}>
            <div className={styles.statLabel}>{s.label}</div>
            <div className={styles.statValue}>{s.value}</div>
            <div className={styles.statHint}>{s.hint}</div>
          </div>
        ))}
      </div>

      <div className={styles.tabs}>
        {tab('All', '', allCount)}
        {ORDER_STATUSES.map((s) => tab(s, s, counts[s] || 0))}
      </div>

      <form method="get" action={base} className={styles.toolbar}>
        {p.status && <input type="hidden" name="status" value={p.status} />}
        <input className={`input ${styles.search}`} type="search" name="q" defaultValue={p.q} aria-label="Search orders" autoComplete="off" placeholder="Search order no, customer, email, phone, city…" />
        <CustomSelect className={`input ${styles.sort}`} name="sort" defaultValue={p.sort} aria-label="Sort orders">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="total-desc">Total: high to low</option>
          <option value="total-asc">Total: low to high</option>
        </CustomSelect>
        <button className="btn" type="submit">Search</button>
        {filtered && <Link className="btn secondary" href={base}>Clear</Link>}
      </form>

      <div className={`card ${styles.tableWrap}`}>
        {orders.length === 0 ? (
          <EmptyState compact bare kind="orders" filtered={!!filtered}
            action={filtered ? { label: 'Clear filters', href: base } : { label: 'View your store', href: `/s/${storeSlug}` }} />
        ) : (
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Payment</th><th>Status</th><th>Total</th><th>Date</th></tr></thead>
            <tbody>
              {orders.map((o, i) => (
                <tr key={o.id} className={styles.row} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                  <td><Link href={`${base}/${o.id}`} className={styles.orderLink}>{o.number}</Link></td>
                  <td><Link href={`${base}/${o.id}`} className={styles.orderLink}>{o.name}</Link><br /><span className="muted">{o.email}{o.city ? ` · ${o.city}` : ''}</span></td>
                  <td>{o.items.reduce((a, it) => a + it.quantity, 0)}</td>
                  <td style={{ textTransform: 'uppercase' }}>{o.paymentMethod || 'cod'}</td>
                  <td><OrderStatusSelect slug={storeSlug} id={o.id} status={o.status} number={o.number} /></td>
                  <td className={styles.total}>{money(o.total, currency)}</td>
                  <td className={styles.date} title={o.createdAt.toLocaleString()}>
                    {o.createdAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                    <br /><span className="muted">{o.createdAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <div className={styles.pager}>
          {page > 1 && <Link className="btn secondary small" href={`${base}${ordersQuery(p, { page: page - 1 })}`}>← Previous</Link>}
          <span className="muted">Page {page} of {pages}</span>
          {page < pages && <Link className="btn secondary small" href={`${base}${ordersQuery(p, { page: page + 1 })}`}>Next →</Link>}
        </div>
      )}
    </div>
  );
}
