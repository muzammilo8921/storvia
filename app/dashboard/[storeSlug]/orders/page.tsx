import CustomSelect from '../../../../components/custom-select';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { money, parseJSON, defaultSettings } from '@/lib/utils';
import { ORDER_LIST_STATUSES, ORDERS_PAGE_SIZE, parseOrdersListParams, ordersWhere, ordersOrderBy, ordersQuery } from '@/lib/orders-list';
import OrdersTable from '@/components/orders-table';
import OrderDraftCreate from '@/components/order-draft-create';
import { OrderImport } from '@/components/order-import';
import AbandonedActions from '@/components/abandoned-actions';
import { parseTags } from '@/lib/customer-segments';
import { hasApp } from '@/lib/apps';
import { abandonedStats, parseCartItems } from '@/lib/abandoned-cart';
import { isOwnerAdmin } from '@/lib/tenant';
import { assessOrdersRisk, riskPill } from '@/lib/fraud';
import { EmptyState } from '@/components/empty-state';
import styles from './orders.module.css';
import { PanelPagination } from '@/components/panel-pagination';
import { parsePerPage } from '@/components/panel-pagination-util';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const sp = await searchParams;
  const perPage = parsePerPage(sp.per, ORDERS_PAGE_SIZE);
  const p = { ...parseOrdersListParams(sp), per: perPage };
  const currency = parseJSON((ctx.store as any).settings, defaultSettings).currency || 'Rs';
  const where = ordersWhere(ctx.store.id, p);

  const [total, statusGroups, revenueAgg] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.groupBy({ by: ['status'], where: { storeId: ctx.store.id }, _count: { _all: true } }),
    prisma.order.aggregate({ where: { ...where, status: p.status || { notIn: ['cancelled','refunded','returned','draft'] } }, _sum: { total: true }, _avg: { total: true }, _count: { _all: true } }),
  ]);
  const counts: Record<string, number> = {};
  let allCount = 0;
  for (const g of statusGroups) { counts[g.status] = g._count._all; allCount += g._count._all; }

  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(p.page, pages);
  const orders = await prisma.order.findMany({
    // Stable order (sort + id tiebreak): pages never duplicate/skip rows.
    where, orderBy: [ordersOrderBy(p.sort), { id: 'desc' }], include: { items: true },
    skip: (page - 1) * perPage, take: perPage,
  });
  const risks = await assessOrdersRisk(ctx.store.id, orders).catch(() => new Map());
  const base = `/dashboard/${storeSlug}/orders`;
  const filtered = !!(p.q || p.status || p.tag);
  const admin = isOwnerAdmin(ctx.role);
  // Draft-create catalog + tag filter options + abandoned recovery panel.
  const [draftProducts, tagRows, abandonedCarts] = await Promise.all([
    admin ? prisma.product.findMany({ where: { storeId: ctx.store.id, status: 'active' },
      select: { id: true, title: true, price: true, stock: true,
        variants: { select: { id: true, title: true, price: true, stock: true } } },
      orderBy: { title: 'asc' }, take: 200 }).catch(() => []) : Promise.resolve([]),
    prisma.order.findMany({ where: { storeId: ctx.store.id, NOT: { tags: '[]' } } as any,
      select: { tags: true } as any, orderBy: { createdAt: 'desc' }, take: 1000 }).catch(() => []),
    admin ? prisma.abandonedCart.findMany({ where: { storeId: ctx.store.id, recovered: false },
      orderBy: { createdAt: 'desc' }, take: 50 }).catch(() => []) : Promise.resolve([]),
  ]);
  const allTags = [...new Set((tagRows as any[]).flatMap((r) => parseTags(r.tags)))].sort();
  const abandoned = abandonedStats(abandonedCarts as any);

  const tab = (label: string, status: typeof p.status, count: number) => (
    <Link key={label} href={`${base}${ordersQuery(p, { status, page: 1 })}`}
      aria-current={p.status === status ? 'page' : undefined}
      className={`${styles.tab}${p.status === status ? ` ${styles.tabActive}` : ''}`}>
      {label} <span className={styles.tabCount}>· {count}</span>
    </Link>
  );

  const awaiting = (counts.pending || 0) + (counts.confirmed || 0) + (counts.ready_for_pickup || 0);
  const statCards = [
    { label: filtered ? 'Matching orders' : 'Total orders', value: String(total), hint: `${allCount} all-time in this store` },
    ...(p.status !== 'cancelled' ? [
      { label: 'Revenue', value: money(revenueAgg._sum.total || 0, currency), hint: filtered ? 'For current filter' : 'Excl. cancelled/refunded/draft' },
      { label: 'Average order', value: money(revenueAgg._avg.total || 0, currency), hint: revenueAgg._count._all > 0 ? `Across ${revenueAgg._count._all} order${revenueAgg._count._all === 1 ? '' : 's'}${p.status ? '' : ' (excl. cancelled)'}` : 'No orders yet' },
    ] : []),
    { label: 'Awaiting action', value: String(awaiting), hint: awaiting > 0
      ? `${counts.pending || 0} to confirm · ${counts.confirmed || 0} to pack · ${counts.ready_for_pickup || 0} ready`
      : 'All caught up' },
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
        <div className="row" style={{ flexWrap:'wrap', overflowX:'visible', gap: 8, width: 'auto' }}>
          {admin && <OrderDraftCreate slug={storeSlug} products={draftProducts as any} currency={currency} />}
          {admin && <a className={styles.export} href={`/api/dashboard/${storeSlug}/export-orders${ordersQuery(p,{page:1})}`}>Export all CSV ↓</a>}
          {admin && <OrderImport slug={storeSlug} />}
        </div>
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
        {ORDER_LIST_STATUSES.map((s) => tab(s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()), s, counts[s] || 0))}
      </div>

      <form method="get" action={base} className={styles.toolbar}>
        {p.status && <input type="hidden" name="status" value={p.status} />}
        <input type="hidden" name="per" value={perPage} />
        <input className={`input ${styles.search}`} type="search" name="q" defaultValue={p.q} aria-label="Search orders" autoComplete="off" placeholder="Order no, customer, email, phone, city…" />
        <CustomSelect className={`input ${styles.sort}`} name="sort" defaultValue={p.sort} aria-label="Sort orders">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="total-desc">Total: high to low</option>
          <option value="total-asc">Total: low to high</option>
        </CustomSelect>
        {allTags.length > 0 && (
          <CustomSelect className={`input ${styles.sort}`} name="tag" defaultValue={p.tag} aria-label="Filter by tag">
            <option value="">All tags</option>
            {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </CustomSelect>
        )}
        <button className="btn" type="submit">Filter</button>
        {filtered && <Link className="btn secondary" href={`${base}${ordersQuery({ ...p, q: '', status: '', tag: '' }, { page: 1 })}`}>Clear</Link>}
      </form>

      <div className={`card ${styles.tableWrap}`}>
        {orders.length === 0 ? (
          <EmptyState compact bare kind="orders" filtered={!!filtered}
            action={filtered ? { label: 'Clear filters', href: base } : { label: 'View your store', href: `/s/${storeSlug}` }} />
        ) : (
          <OrdersTable slug={storeSlug} currency={currency} canExport={admin}
            rows={orders.map((o) => {
              const pill = riskPill(risks.get(o.id));
              return {
                id: o.id, number: o.number, name: o.name, email: o.email, phone: o.phone, city: o.city,
                status: o.status, paymentMethod: o.paymentMethod, channel: (o as any).channel || 'online',
                tags: parseTags((o as any).tags),
                itemsCount: o.items.reduce((a, it) => a + it.quantity, 0),
                subtotal: o.subtotal, discount: o.discount, shipping: o.shipping, tax: o.tax,
                total: o.total, discountCode: o.discountCode, createdAt: o.createdAt.toISOString(),
                risk: pill ? { ...pill, title: risks.get(o.id)!.flags.map((x: any) => x.label).join('; ') } : null,
              };
            })} />
        )}
      </div>

      {admin && (
        <AbandonedActions slug={storeSlug} currency={currency}
          installed={hasApp(ctx.store as any, 'abandoned')}
          waiting={abandoned.waiting} recoverable={abandoned.recoverableValue}
          carts={(abandonedCarts as any[]).slice(0, 5).map((c) => ({
            id: c.id, email: c.email, total: c.total,
            emailedAt: c.emailedAt ? c.emailedAt.toISOString() : null,
            createdAt: c.createdAt.toISOString(), items: parseCartItems(c.cart),
          }))} />
      )}

      <PanelPagination page={page} perPage={perPage} total={total} label="Orders pages"
        hrefTemplate={`${base}${ordersQuery({ ...p, per: undefined }, { page: 1 })}${ordersQuery({ ...p, per: undefined }, { page: 1 }) ? '&' : '?'}page={page}&per={per}`} />
    </div>
  );
}
