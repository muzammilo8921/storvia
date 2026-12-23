// Orders list (agent 34): shared constants + pure query parsing/building.
// Used by app/dashboard/[storeSlug]/orders/page.tsx. Status values must match
// the PATCH validator in app/api/dashboard/[slug]/[resource]/[id]/route.ts.
export const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded', 'returned'] as const;
export type OrderStatusValue = (typeof ORDER_STATUSES)[number];
export const ORDER_SORTS = ['newest', 'oldest', 'total-desc', 'total-asc'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];
export const ORDERS_PAGE_SIZE = 20;

export type OrdersListParams = { q: string; status: OrderStatusValue | ''; sort: OrderSort; page: number };

export function parseOrdersListParams(sp: Record<string, string | string[] | undefined> = {}): OrdersListParams {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
  const status = one(sp.status).toLowerCase();
  const sort = one(sp.sort);
  const page = Math.max(1, Math.min(10000, Math.floor(Number(one(sp.page))) || 1));
  return {
    q: one(sp.q).trim().slice(0, 100),
    status: (ORDER_STATUSES as readonly string[]).includes(status) ? (status as OrderStatusValue) : '',
    sort: (ORDER_SORTS as readonly string[]).includes(sort) ? (sort as OrderSort) : 'newest',
    page,
  };
}

/** Prisma `where` for one store's orders. Always scoped by storeId (tenant isolation). */
export function ordersWhere(storeId: string, p: Pick<OrdersListParams, 'q' | 'status'>) {
  const where: any = { storeId };
  if (p.status) where.status = p.status;
  if (p.q) {
    where.OR = ['number', 'name', 'email', 'phone', 'city'].map((f) => ({ [f]: { contains: p.q } }));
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
  if (m.sort !== 'newest') u.set('sort', m.sort);
  if (m.page > 1) u.set('page', String(m.page));
  const s = u.toString();
  return s ? `?${s}` : '';
}
