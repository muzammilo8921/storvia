import {prisma} from '@/lib/prisma';
import {csvCell} from './sanitize';

// Owner activity log: shared query/stats/CSV helpers for
// app/owner/activity/page.tsx and app/api/owner/activity/route.ts.
// Events are written via logActivity() in lib/auth.ts into ActivityLog
// (actor, action, detail, createdAt). Known emitters today: owner actions
// (app/api/owner), order.placed (checkout), theme.import, owner.promoted.
// Any new feature should call logActivity(actor, '<area>.<verb>', detail)
// so it appears here automatically — no schema change needed.

export const ACTIVITY_CATEGORIES: Record<string, string[]> = {
  owner: ['owner.', 'user.', 'store.suspend', 'store.activate', 'store.delete', 'store.plan', 'store.plan.', 'plan.', 'announcement.', 'setting.', 'newsletter.', 'subscriber.', 'activity.', 'support.'],
  orders: ['order.', 'orders.', 'courier.', 'pos.'],
  stores: ['store.', 'theme.', 'product.', 'products.', 'app.', 'loyalty.', 'email_templates.', 'staff.', 'discounts.', 'giftcards.', 'menus.', 'inventory.', 'customers.', 'collections.', 'pages.', 'posts.', 'reviews.', 'subscribers.'],
  auth: ['auth.', 'user.signup', 'user.login', 'user.password_reset', 'otp.'],
};

export function categoryOf(action: string): string {
  // Exact entries win over prefixes: user.signup is auth even though the
  // owner category claims the 'user.' prefix (user.suspend etc.), and
  // store.suspend is owner even though stores claims 'store.'.
  for (const [cat, prefixes] of Object.entries(ACTIVITY_CATEGORIES))
    if (prefixes.includes(action)) return cat;
  for (const [cat, prefixes] of Object.entries(ACTIVITY_CATEGORIES))
    if (prefixes.some(p => p.endsWith('.') && action.startsWith(p))) return cat;
  return 'other';
}

export function actionLabel(action: string): string {
  return action.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export interface ActivityFilter {
  q?: string; action?: string; category?: string; actor?: string;
  from?: string; to?: string; page?: number; pageSize?: number;
}

export function activityWhere(f: ActivityFilter): any {
  const where: any = {};
  if (f.action) where.action = f.action;
  else if (f.category && ACTIVITY_CATEGORIES[f.category]) {
    const prefixes = ACTIVITY_CATEGORIES[f.category];
    where.OR = prefixes.map(p =>
      p.endsWith('.') ? {action: {startsWith: p}} : {action: p});
    // Keep the filter consistent with categoryOf(): exact actions claimed
    // by another category (e.g. user.signup under auth) must not leak in
    // through this category's prefix (e.g. owner's 'user.').
    const claimedElsewhere = Object.entries(ACTIVITY_CATEGORIES)
      .filter(([cat]) => cat !== f.category)
      .flatMap(([, ps]) => ps.filter(p => !p.endsWith('.')))
      .filter(a => prefixes.some(p => p.endsWith('.') && a.startsWith(p)));
    if (claimedElsewhere.length) where.NOT = {action: {in: claimedElsewhere}};
  }
  if (f.actor) where.actor = {contains: f.actor};
  const range: any = {};
  if (f.from && !isNaN(Date.parse(f.from))) range.gte = new Date(f.from);
  if (f.to && !isNaN(Date.parse(f.to))) {
    const end = new Date(f.to);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.to)) end.setHours(23, 59, 59, 999);
    range.lte = end;
  }
  if (Object.keys(range).length) where.createdAt = range;
  if (f.q) {
    const search = {OR: [{actor: {contains: f.q}}, {action: {contains: f.q}}, {detail: {contains: f.q}}]};
    where.AND = [...(where.AND || []), search];
  }
  return where;
}

export async function queryActivity(f: ActivityFilter) {
  const pageSize = Math.min(200, Math.max(1, f.pageSize || 50));
  const page = Math.max(1, f.page || 1);
  const where = activityWhere(f);
  const [total, logs] = await Promise.all([
    prisma.activityLog.count({where}),
    prisma.activityLog.findMany({
      where, orderBy: {createdAt: 'desc'},
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  return {logs, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize))};
}

export async function activityStats() {
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [total, today, week, byAction, actors] = await Promise.all([
    prisma.activityLog.count(),
    prisma.activityLog.count({where: {createdAt: {gte: dayAgo}}}),
    prisma.activityLog.count({where: {createdAt: {gte: weekAgo}}}),
    prisma.activityLog.groupBy({by: ['action'], _count: {_all: true}, orderBy: {_count: {action: 'desc'}}, take: 30}),
    prisma.activityLog.groupBy({by: ['actor'], _count: {_all: true}, orderBy: {_count: {actor: 'desc'}}, take: 20}),
  ]);
  return {
    total, today, week,
    actions: byAction.map(a => ({action: a.action, count: a._count._all, category: categoryOf(a.action)})),
    actors: actors.map(a => ({actor: a.actor, count: a._count._all})),
  };
}


export function activityToCsv(logs: {id: string; createdAt: Date; actor: string; action: string; detail: string}[]): string {
  const rows = [['id', 'created_at', 'actor', 'action', 'category', 'detail'].join(',')];
  for (const l of logs)
    rows.push([l.id, l.createdAt.toISOString(), l.actor, l.action, categoryOf(l.action), l.detail].map(csvCell).join(','));
  return rows.join('\n');
}

export function parseActivityFilter(sp: URLSearchParams | Record<string, string | string[] | undefined>): ActivityFilter {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) ?? undefined : sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  return {
    q: get('q')?.slice(0, 200), action: get('action')?.slice(0, 60),
    category: get('category')?.slice(0, 30), actor: get('actor')?.slice(0, 200),
    from: get('from'), to: get('to'),
    page: parseInt(get('page') || '1', 10) || 1,
    pageSize: parseInt(get('pageSize') || '50', 10) || 50,
  };
}
