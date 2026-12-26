import { prisma } from './prisma';
import { DEFAULT_PLANS, normalizePlanName } from './plans';
import { isOwnerUserLike } from './owner-role';

/**
 * Owner plan-limits enforcement (complete100 #010).
 *
 * The owner sets limits in /owner/plans (Plan.productLimit, 0 = unlimited)
 * and assigns plans per store (Store.plan = Plan.name). Until now nothing
 * checked those limits at creation time. This module is the single gate.
 *
 * Resolution order for a store's product limit:
 *  1. Platform owner (OWNER role + verified + active; an OWNER_EMAIL
 *     match alone grants nothing) owning the store -> unlimited, for
 *     the owner and for that store's staff.
 *  2. Plan row matching Store.plan (case-insensitive). Inactive rows still
 *     govern stores already on them (grandfathered); inactivity only blocks
 *     new assignment. productLimit <= 0 means unlimited.
 *  3. Built-in DEFAULT_PLANS (free 50, growth/pro unlimited) when no row
 *     exists yet. Unknown/deleted plan names fail closed to the free limit
 *     instead of silently becoming unlimited.
 *
 * Only creation is gated: a downgrade never deletes/hides products and
 * checkout/orders are never capped. An over-limit store just cannot add
 * more until it deletes some or the owner upgrades it.
 */

export type PlanLimitCheck = {
  ok: boolean;
  plan: string;
  limit: number; // 0 = unlimited
  used: number;
  remaining: number | null; // null = unlimited
  source: 'owner' | 'plan-row' | 'default' | 'free-fallback';
  error?: string;
  code?: 'PLAN_LIMIT';
};

type StoreLike = { id: string; plan?: string | null; ownerId?: string };
type UserLike = { id?: string; email: string; role?: string | null; status?: string | null; emailVerifiedAt?: Date | string | null } | null | undefined;

const FREE_LIMIT = 50; // no 'free' plan in catalogue; trial/unknown plans cap at 50

export async function resolveProductLimit(store: StoreLike, user?: UserLike) {
  const plan = normalizePlanName(store.plan || 'free') || 'free';
  if (isOwnerUserLike(user as any)) return { plan, limit: 0, source: 'owner' as const };
  if (store.ownerId && user?.id !== store.ownerId) {
    const owner = await prisma.user
      .findUnique({ where: { id: store.ownerId }, select: { email: true, role: true, status: true, emailVerifiedAt: true } })
      .catch(() => null);
    if (isOwnerUserLike(owner as any)) return { plan, limit: 0, source: 'owner' as const };
  }
  const rows = await prisma.plan.findMany().catch(() => [] as any[]);
  const row = rows.find((p: any) => normalizePlanName(p.name) === plan);
  if (row) return { plan, limit: Math.max(0, row.productLimit | 0), source: 'plan-row' as const };
  const dflt = DEFAULT_PLANS.find((p) => p.name === plan);
  if (dflt) return { plan, limit: dflt.productLimit, source: 'default' as const };
  return { plan, limit: FREE_LIMIT, source: 'free-fallback' as const };
}

export async function checkProductLimit(store: StoreLike, user?: UserLike): Promise<PlanLimitCheck> {
  const { plan, limit, source } = await resolveProductLimit(store, user);
  const used = await prisma.product.count({ where: { storeId: store.id } });
  if (limit === 0) return { ok: true, plan, limit, used, remaining: null, source };
  const ok = used < limit;
  return {
    ok, plan, limit, used, remaining: Math.max(0, limit - used), source,
    ...(ok ? {} : {
      code: 'PLAN_LIMIT' as const,
      error: `Product limit reached (${used}/${limit} on the ${plan} plan). ` +
        'Delete a product or ask the platform owner to upgrade your plan.',
    }),
  };
}

/** Usage snapshot for dashboard/owner UI (GET .../plan-usage). */
export async function planUsage(store: StoreLike, user?: UserLike) {
  const [products, staff, orders] = await Promise.all([
    checkProductLimit(store, user),
    prisma.staff.count({ where: { storeId: store.id } }),
    prisma.order.count({ where: { storeId: store.id } }),
  ]);
  return {
    plan: products.plan,
    source: products.source,
    products: {
      used: products.used, limit: products.limit, remaining: products.remaining,
      percent: products.limit === 0 ? 0 : Math.min(100, Math.round((products.used / products.limit) * 100)),
      overLimit: products.limit > 0 && products.used > products.limit,
      canAdd: products.ok,
    },
    staff: { used: staff },
    orders: { used: orders, limit: 0 }, // orders are never capped
  };
}
