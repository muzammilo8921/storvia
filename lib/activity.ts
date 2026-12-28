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

// ---- PII masking -----------------------------------------------------------
// `detail` is free text written by ~68 emitters and routinely interpolates
// customer emails/names/phones. It is masked on every read path in this
// module (query + CSV); `actor` is a structured account identifier on an
// owner-only surface and is kept so audit rows stay attributable. New
// emitters should build detail with activityDetail() (structured key=value,
// sensitive keys masked at write time) instead of interpolating raw PII —
// lib/auth.ts logActivity() should also run maskPii() before insert.
const SENSITIVE_KEY = /^(e-?mail|phone|mobile|name|customer|address|city|postal|zip|token|secret|password|otp|code|card|iban|account|ip|referrer|note|message)$/i;
// Compound keys (giftCardCode, checkoutKey, apiKey, resetToken, …) rode
// past the exact-key set above.
const SENSITIVE_KEY_PART = /(token|secret|password|passwd|otp|giftcard|checkoutkey|paymentref|api[-_]?key|iban|pwd|oauth|cookie(?!consent))/i; // batch64 pwd/cookie/auth (auth camel-boundary below, /i would catch author*)
const SENSITIVE_AUTH_KEY = /[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/;
const isSensitiveKey = (k: string) => SENSITIVE_KEY.test(k) || SENSITIVE_KEY_PART.test(k) || SENSITIVE_AUTH_KEY.test(k);

export function maskPii(text: unknown): string {
  let s = String(text ?? '');
  // key=value / key: value pairs with a sensitive key.
  s = s.replace(/\b([A-Za-z][A-Za-z0-9_-]*)=([^\s,;]+)/g,
    (m, k, v) => (isSensitiveKey(k) ? `${k}=***` : m));
  // URL userinfo (https://user:pass@host) before the email mask below
  // half-masks it into a still-readable password fragment.
  s = s.replace(/(https?:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, '$1***@');
  // Emails keep first letter + domain (enough to tell staff domains apart).
  s = s.replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, '$1***@$2');
  // Bearer/secret-shaped strings.
  // svk_ is this platform's own API-key prefix — it was missing here.
  s = s.replace(/\b(?:whsec|svk|sk|rk|pk)_[A-Za-z0-9_-]{6,}\b/g, '***')
       .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '***')
       .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***');
  // IPv4.
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '***.***.***.***');
  // Phone / card / account digit runs: >=10 digits (dates and order numbers
  // stay readable), separators allowed between digits.
  s = s.replace(/\+?\d(?:[\s-]?\d){6,}/g, (m) =>
    m.replace(/\D/g, '').length >= 10 ? '***' : m);
  // URL query strings can carry tokens/emails; keep scheme+host+path only.
  s = s.replace(/(https?:\/\/[^\s?#]+)\?[^\s]*/g, '$1?…');
  return s;
}

/** Structured detail builder: `activityDetail({store: slug, order: number,
 *  email})` → "store=x order=1001 email=***". Values are single-line,
 *  length-capped, and sensitive keys are masked before they are stored. */
export function activityDetail(fields: Record<string, unknown>): string {
  return Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${isSensitiveKey(k) ? '***' : String(v).replace(/[\s=]+/g, '_').slice(0, 80)}`)
    .join(' ').slice(0, 500);
}

// ---- Retention -------------------------------------------------------------
// Hard cap so the log cannot grow (and retain PII) forever: rows older than
// ACTIVITY_RETENTION_DAYS or beyond the newest ACTIVITY_MAX_ROWS are pruned.
// Triggered opportunistically (at most once/day/instance) from queryActivity
// since there is no cron wiring in this module; pruneActivityLog() is also
// exported for the owner route / a scheduler to call directly.
export const ACTIVITY_RETENTION_DAYS = 365;
export const ACTIVITY_MAX_ROWS = 500_000;
let lastPruneAt = 0;

export async function pruneActivityLog(
  days = ACTIVITY_RETENTION_DAYS, maxRows = ACTIVITY_MAX_ROWS,
): Promise<{deleted: number}> {
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000);
  let deleted = 0;
  const old = await prisma.activityLog.deleteMany({where: {createdAt: {lt: cutoff}}});
  deleted += old.count;
  const total = await prisma.activityLog.count();
  if (total > maxRows) {
    // Oldest row still inside the cap = the (maxRows)th newest.
    const boundary = await prisma.activityLog.findMany({
      orderBy: {createdAt: 'desc'}, skip: maxRows - 1, take: 1, select: {createdAt: true},
    });
    if (boundary.length) {
      const excess = await prisma.activityLog.deleteMany(
        {where: {createdAt: {lt: boundary[0].createdAt}}});
      deleted += excess.count;
    }
  }
  return {deleted};
}

function maybePruneActivity() {
  const now = Date.now();
  if (now - lastPruneAt < 24 * 3600 * 1000) return;
  lastPruneAt = now;
  pruneActivityLog().catch(() => {});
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
  maybePruneActivity();
  const pageSize = Math.min(200, Math.max(1, f.pageSize || 50));
  const page = Math.min(2000, Math.max(1, f.page || 1)); // bounded OFFSET
  const where = activityWhere(f);
  const [total, logs] = await Promise.all([
    prisma.activityLog.count({where}),
    prisma.activityLog.findMany({
      where, orderBy: {createdAt: 'desc'},
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  return {
    logs: logs.map(l => ({...l, detail: maskPii(l.detail)})),
    total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)),
  };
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
    rows.push([l.id, l.createdAt.toISOString(), l.actor, l.action, categoryOf(l.action), maskPii(l.detail)].map(csvCell).join(','));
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
