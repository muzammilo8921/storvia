import { prisma } from '@/lib/prisma';
import { getPlanAccess, planRecordFromStore } from '@/lib/plan-state';
import { zonedDayKey, zonedDayStart, shiftDayKey, DEFAULT_TIMEZONE } from '@/lib/analytics-insights';
import { isOnValue } from '@/lib/validation';

// Owner dashboard KPIs — real aggregates from the database (no demo data).
// Revenue excludes orders that never kept money — cancelled, refunded,
 // returned and drafts — matching the seller dashboard definition.
const LIVE: { status: { notIn: string[] } } = { status: { notIn: ['cancelled', 'refunded', 'returned', 'draft'] } };
const DAY = 86400000;

export type OwnerKpis = Awaited<ReturnType<typeof getOwnerKpis>>;

export async function getOwnerKpis(now = new Date()) {
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d30 = new Date(now.getTime() - 30 * DAY);
  const d60 = new Date(now.getTime() - 60 * DAY);
  // Platform "today" = Asia/Karachi day, not server-local (UTC on Vercel).
  const todayKey = zonedDayKey(now, DEFAULT_TIMEZONE);
  const startToday = zonedDayStart(todayKey, DEFAULT_TIMEZONE);

  const [
    users, usersNew7, usersSuspended,
    stores, storesActive, storesNew7, storesSuspended, storeRows,
    openTickets, billingPending, _billingPausedRaw,
    products, subscribers,
    revAll, rev30, revPrev30, revToday,
    ordersTotal, orders30, ordersPending,
    byStatus, byPlan, plans,
    last7Orders, topStoreRows, recentStores, recentOrders,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: d7 } } }),
    prisma.user.count({ where: { status: 'suspended' } }),
    prisma.store.count(),
    prisma.store.count({ where: { status: 'active' } }),
    prisma.store.count({ where: { createdAt: { gte: d7 } } }),
    // Human home counts: suspended is its own status (not "not active"),
    // live = open to customers now, trial = inside the free month.
    prisma.store.count({ where: { status: 'suspended' } }),
    // Live/trial/paused are computed below from plan dates + storeOpen —
    // a raw planStatus count calls expired trials and closed stores "live".
    prisma.store.findMany({ select: { status: true, settings: true, plan: true, planStatus: true,
      trialStartedAt: true, currentPeriodEndsAt: true, paymentPending: true,
      paymentPendingSince: true, pausedAt: true } as any }).catch(() => [] as any[]),
    prisma.supportTicket.count({ where: { status: 'open' } }).catch(() => 0),
    (prisma as any).payment.count({ where: { status: 'pending' } }).catch(() => 0),
    Promise.resolve(0), // billingPaused computed from storeRows below
    prisma.product.count(),
    prisma.subscriber.count({ where: { storeId: null, status: 'subscribed' } }),
    prisma.order.aggregate({ where: LIVE, _sum: { total: true } }),
    prisma.order.aggregate({ where: { ...LIVE, createdAt: { gte: d30 } }, _sum: { total: true } }),
    prisma.order.aggregate({ where: { ...LIVE, createdAt: { gte: d60, lt: d30 } }, _sum: { total: true } }),
    prisma.order.aggregate({ where: { ...LIVE, createdAt: { gte: startToday } }, _sum: { total: true } }),
    prisma.order.count(),
    prisma.order.count({ where: { ...LIVE, createdAt: { gte: d30 } } }),
    prisma.order.count({ where: { status: 'pending' } }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true }, _sum: { total: true } }),
    prisma.store.groupBy({ by: ['plan'], _count: { _all: true } }),
    prisma.plan.findMany({ select: { name: true, price: true, active: true } }),
    prisma.order.findMany({
      where: { ...LIVE, createdAt: { gte: zonedDayStart(shiftDayKey(todayKey, -6), DEFAULT_TIMEZONE) } },
      select: { total: true, createdAt: true },
    }),
    prisma.order.groupBy({
      by: ['storeId'], where: LIVE, _sum: { total: true }, _count: { _all: true },
      orderBy: { _sum: { total: 'desc' } }, take: 5,
    }),
    prisma.store.findMany({
      orderBy: { createdAt: 'desc' }, take: 6,
      include: { owner: { select: { email: true } }, _count: { select: { products: true, orders: true } } },
    }),
    prisma.order.findMany({
      orderBy: { createdAt: 'desc' }, take: 6,
      include: { store: { select: { name: true, slug: true } } },
    }),
  ]);

  // Mirror the storefront gate: active + not closed by seller + plan live
  // (legacy stores with no plan dates are not paused by the plan clock).
  let storesLive = 0, storesTrial = 0, billingPaused = 0;
  for (const st of storeRows as any[]) {
    if (st.status !== 'active') continue;
    const gate = planRecordFromStore(st).status === 'paused' || st.trialStartedAt || st.currentPeriodEndsAt; // " PAUSED " counted live
    const access = gate ? getPlanAccess(planRecordFromStore(st), now) : null;
    const planLive = access ? access.storefrontLive : true;
    let open = true;
    // Align with the tenant gate: wrong-type storeOpen ("false"/0/
    // corrupt blob) is CLOSED there, so it must not count live here.
    try { const so = JSON.parse(st.settings || '{}').storeOpen;
      open = so === undefined || isOnValue(so); } catch { open = false; }
    if (planLive && open) storesLive++;
    // Legacy trialing rows with no plan dates are in their free month
    // (seller home says so) — count them too, not just dated trials.
    if (planRecordFromStore(st).status === 'trialing' && (!gate || access?.level === 'full')) storesTrial++;
    if (access && !access.storefrontLive) billingPaused++;
  }
  const revenue = revAll._sum.total ?? 0;
  const revenue30 = rev30._sum.total ?? 0;
  const revenuePrev30 = revPrev30._sum.total ?? 0;
  const liveOrders = byStatus.filter(s => !['cancelled','refunded','returned','draft'].includes(s.status))
    .reduce((a, s) => a + s._count._all, 0);

  // Estimated MRR: each store's plan name matched (case-insensitive) to Plan.price.
  const priceByPlan = new Map(plans.map(p => [p.name.toLowerCase(), p.price]));
  // MRR counts only stores actually paying now (planStatus active on a
  // priced plan). Trialing / paused / cancelled / suspended stores on a
  // paid plan name are not revenue yet — counting them inflated MRR.
  const payingByPlan = new Map<string, number>();
  for (const st of storeRows as any[]) {
    if (st.status !== 'active' || st.planStatus !== 'active') continue;
    const key = (st.plan || 'free').toLowerCase();
    if ((priceByPlan.get(key) ?? 0) > 0) payingByPlan.set(key, (payingByPlan.get(key) ?? 0) + 1);
  }
  const planRows = byPlan.map(r => {
    const price = priceByPlan.get((r.plan || 'free').toLowerCase()) ?? 0;
    const paying = payingByPlan.get((r.plan || 'free').toLowerCase()) ?? 0;
    return { plan: r.plan || 'free', stores: r._count._all, paying, price, mrr: price * paying };
  }).sort((a, b) => b.mrr - a.mrr || b.stores - a.stores);
  const mrr = planRows.reduce((a, r) => a + r.mrr, 0);
  const paidStores = planRows.reduce((a, r) => a + r.paying, 0);

  const days = [...Array(7)].map((_, i) => zonedDayStart(shiftDayKey(todayKey, -(6 - i)), DEFAULT_TIMEZONE));
  const dayTotals = days.map((d, i) => last7Orders
    .filter(o => o.createdAt >= d && o.createdAt < (days[i + 1] ?? new Date(d.getTime() + DAY)))
    .reduce((a, o) => a + o.total, 0));

  const topStoresRaw = await prisma.store.findMany({
    where: { id: { in: topStoreRows.map(r => r.storeId) } },
    select: { id: true, name: true, slug: true, plan: true },
  });
  const storeById = new Map(topStoresRaw.map(s => [s.id, s]));
  const topStores = topStoreRows.map(r => ({
    store: storeById.get(r.storeId), revenue: r._sum.total ?? 0, orders: r._count._all,
  })).filter(r => r.store);

  return {
    users, usersNew7, usersSuspended,
    stores, storesActive, storesSuspended, storesTrial, storesLive, storesNew7,
    openTickets, billingPending, billingPaused,
    products, subscribers,
    revenue, revenue30, revenuePrev30, revenueToday: revToday._sum.total ?? 0,
    revenueDeltaPct: revenuePrev30 > 0
      ? Math.round(((revenue30 - revenuePrev30) / revenuePrev30) * 100)
      : (revenue30 > 0 ? 100 : 0),
    ordersTotal, orders30, ordersPending, liveOrders,
    aov: liveOrders > 0 ? revenue / liveOrders : 0,
    mrr, paidStores, planRows,
    statusRows: byStatus.map(s => ({ status: s.status, count: s._count._all, total: s._sum.total ?? 0 }))
      .sort((a, b) => b.count - a.count),
    days, dayTotals, topStores, recentStores, recentOrders,
  };
}
