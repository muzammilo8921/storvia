// Orders list (agent 34): shared constants + pure query parsing/building.
import { csvCell } from './sanitize';
import { panelSearchWordVariants } from './text-fold';
// Used by app/dashboard/[storeSlug]/orders/page.tsx. Status values must match
// the PATCH validator in app/api/dashboard/[slug]/[resource]/[id]/route.ts.
export const ORDER_STATUSES = ['pending', 'confirmed', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled', 'refunded', 'returned', 'partially_refunded'] as const;
export type OrderStatusValue = (typeof ORDER_STATUSES)[number];
/** Draft orders (seller-created, stock not taken yet) are a list filter/tab,
 *  not a fulfilment status: they never appear in status selects and only
 *  leave draft via orders-actions draft-convert (which takes stock). */
export const ORDER_LIST_STATUSES = ['draft', ...ORDER_STATUSES] as const;
export type OrderListStatus = (typeof ORDER_LIST_STATUSES)[number];
export const ORDER_SORTS = ['newest', 'oldest', 'total-desc', 'total-asc'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];
export const ORDERS_PAGE_SIZE = 20;

export type OrdersListParams = { q: string; status: OrderListStatus | ''; tag: string; sort: OrderSort; page: number; per?: number };

export function parseOrdersListParams(sp: Record<string, string | string[] | undefined> = {}): OrdersListParams {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
  const status = one(sp.status).toLowerCase();
  const sort = one(sp.sort);
  const page = Math.max(1, Math.min(10000, Math.floor(Number(one(sp.page))) || 1));
  return {
    q: one(sp.q).trim().slice(0, 100),
    status: (ORDER_LIST_STATUSES as readonly string[]).includes(status) ? (status as OrderListStatus) : '',
    tag: one(sp.tag).trim().slice(0, 40),
    sort: (ORDER_SORTS as readonly string[]).includes(sort) ? (sort as OrderSort) : 'newest',
    page,
  };
}

/** Prisma `where` for one store's orders. Always scoped by storeId (tenant isolation). */
export function ordersWhere(storeId: string, p: Pick<OrdersListParams, 'q' | 'status'> & { tag?: string }) {
  const where: any = { storeId };
  if (p.status) where.status = p.status;
  // tags is a JSON-array string (same shape as Customer.tags); match the
  // quoted tag so "vip" never matches "vip2". Case-sensitive by design —
  // the tag filter options come from stored tags verbatim.
  if (p.tag) where.tags = { contains: JSON.stringify(p.tag) };
  if (p.q) {
    // dec31-next119: every typed word must match some field, case-
    // insensitively, with phone trunk/country + Urdu-digit spellings
    // ("khan ahmed", "0300…", "#1001" hid the order before).
    where.AND = panelSearchWordVariants(p.q).map((vs) => ({
      OR: vs.flatMap((v) => ['number', 'name', 'email', 'phone', 'city']
        .map((f) => ({ [f]: { contains: v, mode: 'insensitive' } }))),
    }));
  }
  return where;
}

export function ordersOrderBy(sort: OrderSort) {
  switch (sort) {
    case 'oldest': return { createdAt: 'asc' as const };
    case 'total-desc': return { total: 'desc' as const };
    case 'total-asc': return { total: 'asc' as const };
    default: return { createdAt: 'desc' as const };
  }
}

/** Build a query string preserving filters (for tabs / pagination links). */
export function ordersQuery(p: OrdersListParams, patch: Partial<OrdersListParams> = {}): string {
  const m = { ...p, ...patch };
  const u = new URLSearchParams();
  if (m.q) u.set('q', m.q);
  if (m.status) u.set('status', m.status);
  if (m.tag) u.set('tag', m.tag);
  if (m.sort !== 'newest') u.set('sort', m.sort);
  if (m.page > 1) u.set('page', String(m.page));
  // Rows-per-page choice survives tab/filter/pagination links (was lost).
  if (m.per && m.per !== ORDERS_PAGE_SIZE) u.set('per', String(m.per));
  const s = u.toString();
  return s ? `?${s}` : '';
}

export type OrderCsvRow = {
  number: string; name: string; email: string; phone: string; city: string;
  status: string; paymentMethod: string; channel?: string; tags?: string[];
  subtotal: number; discount: number; shipping: number; tax: number; total: number;
  discountCode?: string; itemsCount: number; createdAt: string;
};

/** CSV for the seller's selected orders (bulk export). Formula-safe via the
 *  shared csvCell, BOM for Excel/Urdu names — same as customersCsv. */
export function ordersCsv(rows: OrderCsvRow[]): string {
  const head = 'number,name,email,phone,city,status,paymentMethod,channel,tags,items,subtotal,discount,shipping,tax,total,discountCode,createdAt';
  const lines = rows.map((r) => [r.number, r.name, r.email, r.phone, r.city, r.status,
    r.paymentMethod, r.channel || 'online', (r.tags || []).join('; '), r.itemsCount,
    Number(r.subtotal.toFixed(2)), Number(r.discount.toFixed(2)), Number(r.shipping.toFixed(2)),
    Number(r.tax.toFixed(2)), Number(r.total.toFixed(2)), r.discountCode || '', r.createdAt,
  ].map(csvCell).join(','));
  return '\uFEFF' + [head, ...lines].join('\r\n') + '\r\n';
}
