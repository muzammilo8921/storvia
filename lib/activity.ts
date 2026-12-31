import {prisma} from '@/lib/prisma';
import {csvCell} from './sanitize';
import {redactTelemetryUrlsInText} from './telemetry-url'; // dec30-next88
import {maskedActorIdentity} from './whatsapp-otp-shared'; // dec31-next118
import {activitySearchWhere, actorSearchWhere} from './activity-search'; // dec31-next127
import {activityRangeStart, parseActivityRange, type ActivityRange} from './activity-range'; // dec31-next132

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
// module (query + CSV) AND at write time (dec30-next98:
// maskActivityDetailForStorage via lib/auth.ts logActivity) — read-only
// masking left raw PII/secret-shaped strings at rest for 365 days and
// the ?q= substring search ran against the raw stored text, so guessed
// fragments confirmed presence in rows that displayed masked. `actor`
// is a structured account identifier on an owner-only surface and is
// kept so audit rows stay attributable. New emitters should still build
// detail with activityDetail() instead of interpolating raw PII.
const SENSITIVE_KEY = /^(e-?mail|phone|mobile|name|customer|address|city|postal|zip|token|secret|password|otp|code|card|iban|account|ip|referrer|note|message|proof)$/i; // dec30-next88: order proof= is a bearer
// Compound keys (giftCardCode, checkoutKey, apiKey, resetToken, …) rode
// past the exact-key set above.
// dec31-next139: this was the 5th copy of the secret-key shape list and
// never got the next25/40 + batch63-65 alignment the other four
// (store-settings/export-all/webhooks-out/backup-manifest) received —
// smtpPass=, privateKey=, storeCreditCode= (spendable bearer), pin=,
// sessionId=, masterKey=, hashValue=, databaseUrl= survived write-time
// masking into ActivityLog.detail (365-day retention) and every
// read/CSV copy. Same shapes/boundaries as isSecretSettingsKey now:
// shipping/panel/author/cookieConsent/certain/monkey/keyboard and the
// shopper-visible bankDetails/bankTransferEnabled stay readable.
const SENSITIVE_KEY_PART = /(token|secret|password|passwd|passphrase|otp|totp|giftcard|storecreditcode|checkoutkey|paymentref|api[-_]?key|iban|pwd|oauth|cookie(?!consent)|private|session|jwt|bearer|credential|authorization|securedkey|hashkey|keyhash|codehash|codeenc|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn|certificate|signature|mnemonic)/i; // batch64 pwd/cookie/auth (auth camel-boundary below, /i would catch author*)
const SENSITIVE_AUTH_KEY = /[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/;
// Boundary shapes: smtpPass (Pass capital), bare key / *Key compounds,
// *Code compounds (recoveryCode…), pin/cvv/cvc/cardNumber, and the
// batch65 cert/sig/hash/auth/pwd compounds (clientCert, hashValue…).
const SENSITIVE_KEY_SHAPE = /(^|[^a-z])(pass|key|pin|cvv|cvc|cert|sig|hash|auth|pwd)([^a-z]|$)|Pass(?![a-z])|Key(?![a-z])|Code(?![a-z])|pinCode|cardNumber|cardNo$|KEY(?![a-z])|CODE(?![a-z])|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/;
const isSensitiveKey = (k: string) => k === 'slugHistory'
  || (/^bank/i.test(k) && k !== 'bankDetails' && k !== 'bankTransferEnabled')
  || SENSITIVE_KEY.test(k) || SENSITIVE_KEY_PART.test(k)
  || SENSITIVE_AUTH_KEY.test(k) || SENSITIVE_KEY_SHAPE.test(k);

// dec31-next140: webhook.create logs the full subscription URL, and
// Slack/Discord/Zapier/Make-style endpoints carry the bearer secret in
// the URL *path* — userinfo/query masking left it stored for 365 days,
// visible in the platform-owner log (a seller's webhook secret,
// cross-tenant), seller activity JSON and both CSVs. Redact every
// segment after a webhook-context key (short Zapier catch keys are
// indistinguishable from words without the context) and token-shaped
// segments anywhere in a path; readable slugs stay (probe-asserted).
// One definition inside maskPii covers write-time storage, read and
// CSV, including display of rows written before this fix.
const URL_CONTEXT_KEYS = new Set([
  'webhook', 'webhooks', 'hook', 'hooks', 'services', 'catch',
  'discount', 'download', 'recover', 'unsubscribe', 'preview',
  'gift-card', 'giftcard', 'confirm-subscription', 'subscriptions',
]);
const decodedSeg = (seg: string) => {
  try { return decodeURIComponent(seg); } catch { return seg; }
};
const tokenLikeSegment = (seg: string): boolean => {
  const d = decodedSeg(seg).replace(/[.,;:)]+$/, '');
  if (d.includes('@')) return true;
  if (/^bot\d+:[\w-]{20,}$/i.test(d)) return true; // Telegram bot token
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d)) return true;
  if (d.length < 24 || !/^[A-Za-z0-9_-]+$/.test(d)) return false;
  if (/^[a-z]{2,}(?:-[a-z0-9]+)+$/.test(d)) return false; // readable slug
  return /[0-9]/.test(d) || (/[a-z]/.test(d) && /[A-Z]/.test(d))
    || /^[A-Z_-]+$/.test(d) || d.includes('_');
};
const redactPathSegments = (path: string): string => {
  let afterContext = false;
  // Encoded separators are the same smuggle telemetry-url guards.
  return path.replace(/%2f/gi, '/').replace(/%5c/gi, '/').split('/').map(seg => {
    if (!seg) return seg;
    const trail = /[.,;:)]+$/.exec(seg)?.[0] || '';
    const core = trail ? seg.slice(0, -trail.length) : seg;
    if (afterContext) return '…' + trail;
    if (URL_CONTEXT_KEYS.has(decodedSeg(core).toLowerCase())) {
      afterContext = true; return seg;
    }
    return tokenLikeSegment(core) ? '…' + trail : seg;
  }).join('/');
};

export function maskPii(text: unknown): string {
  let s = String(text ?? '');
  // key=value pairs with a sensitive key.
  s = s.replace(/\b([A-Za-z][A-Za-z0-9_-]*)=([^\s,;]+)/g,
    (m, k, v) => (isSensitiveKey(k) ? `${k}=***` : m));
  // Colon / JSON forms rode past the =-only rule: `password: hunter2`,
  // `{"giftCardCode":"ABCD-1234"}` shipped verbatim into the log/CSV.
  s = s.replace(/("?)([A-Za-z][A-Za-z0-9_-]*)\1\s*:\s*("[^"]*"|'[^']*'|[^\s,;}\]]+)/g,
    (m, q, k) => (isSensitiveKey(k) ? `${q}${k}${q}:***` : m));
  // IBAN (PK36SCBL…): the digit-run rule below only ate its tail,
  // leaving bank + account prefix readable.
  s = s.replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, '***');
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
  // stay readable), separators allowed between digits. Dots too:
  // 0300.123.4567 / 4242.4242.4242.4242 split the run and survived.
  s = s.replace(/\+?\d(?:[\s.-]?\d){6,}/g, (m) =>
    m.replace(/\D/g, '').length >= 10 ? '***' : m);
  // dec31-next140: secret-bearing URL path segments (webhook bearer
  // URLs, bot tokens) + bare long fragment tokens; host and readable
  // slug paths stay so the log remains useful. Relative paths too —
  // a provider error can carry /api/webhooks/<id>/<token>.
  s = s.replace(/https?:\/\/[^\s"'<>\]}]+/gi, url => {
    const m = /^(https?:\/\/[^/\s?#]+)(\/[^?\s#]*)?([?#][^\s]*)?$/i.exec(url);
    if (!m) return url;
    let suffix = m[3] || '';
    if (suffix.startsWith('#') && tokenLikeSegment(suffix.slice(1))) suffix = '#…';
    return m[1] + redactPathSegments(m[2] || '') + suffix;
  });
  s = s.replace(/(^|[\s"'(])(\/[^\s"'<>\]}]+)/g, (_m, pre, p) => {
    const q = p.search(/[?#]/);
    return pre + redactPathSegments(q < 0 ? p : p.slice(0, q)) + (q < 0 ? '' : p.slice(q));
  });
  // URL query strings can carry tokens/emails; keep scheme+host+path only.
  s = s.replace(/(https?:\/\/[^\s?#]+)\?[^\s]*/g, '$1?…');
  // dec30-next88: relative paths too (/confirmation?proof=…, funnel
  // detail JSON), plus secret route segments (/discount/<code>).
  s = redactTelemetryUrlsInText(s);
  return s;
}

/** dec30-next98: write-time form of maskPii for ActivityLog.detail.
 *  Two shape-preserving exceptions, both machine-parsed:
 *  - Marker actions (store.deleted / store.slug-reserved /
 *    store.deleted.blobs) carry slug=/history=/owner=/store= tokens
 *    slugReservedByOther + the blob sweep parse verbatim; masking the
 *    owner email would break the former-owner slug-reclaim exception.
 *    These details are server-composed from slug/id/email only.
 *  - The leading "<slug> " (or "<slug>: ") prefix legacy activity
 *    matching and campaign-cap counting key on: a slug with a >=10
 *    digit run ('1234567890a') would otherwise digit-mask and orphan
 *    the row. Only a slug-shaped first token containing a letter is
 *    preserved; the remainder is masked normally. */
const MARKER_ACTIONS = new Set(['store.deleted', 'store.slug-reserved', 'store.deleted.blobs']);
export function maskActivityDetailForStorage(action: unknown, detail: unknown): string {
  const s = String(detail ?? '');
  if (MARKER_ACTIONS.has(String(action || ''))) return s.slice(0, 500);
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)([ :].*)?$/s.exec(s);
  if (m && m[1].length <= 40 && /[a-z]/.test(m[1]))
    return (m[1] + maskPii(m[2] || '')).slice(0, 500);
  return maskPii(s).slice(0, 500);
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

/**
 * Earliest moment a legacy (storeId-null, "<slug> …" detail) activity row
 * may belong to the store that holds `slug` NOW (dec30-next80).
 *
 * Legacy rows are matched by slug alone, but a slug is a mutable,
 * reusable identifier: after delete/rename it is reserved only 30 days
 * (lib/store-domains SLUG_RESERVATION_MS) while activity rows live 365
 * days. Unbounded, whoever re-registered a freed slug — a brand-new
 * store, or an older store rename-adopting it — inherited the
 * predecessor's audit history (unmasked actor emails, order numbers,
 * staff/customer detail) in JSON and CSV.
 *
 * Bound: rows before this store existed cannot be its, and rows at or
 * before the last time a DIFFERENT store freed this slug (store.deleted
 * / store.slug-reserved marker naming it) cannot be its either — this
 * store could only adopt the slug after that freeing + reservation.
 * Its own rename-away marker (store=<this store>) does not bound it:
 * nobody else could hold the slug during its own reservation.
 * Returns null when the store's creation time is unreadable — caller
 * must then drop the legacy match entirely (fail closed; storeId-
 * scoped rows are unaffected, owner log keeps everything).
 */
export function legacyActivitySince(
  storeCreatedAt: unknown,
  markers: { action: string; detail: string; createdAt: Date | string }[],
  slug: string,
  storeId: string,
): Date | null {
  const created = new Date(storeCreatedAt as any).getTime();
  if (!Number.isFinite(created)) return null;
  let since = created;
  for (const m of markers || []) {
    const d = String(m?.detail || '');
    const slugs = [...d.matchAll(/(?:^| )(?:slug|history)=([^ ]+)/g)]
      .flatMap(x => x[1].split(','));
    if (!slugs.includes(slug)) continue;
    if (m.action === 'store.slug-reserved'
      && (/ store=([^ ]+)/.exec(d)?.[1] || '') === storeId) continue;
    const at = new Date(m.createdAt).getTime();
    // Strictly after the freeing: predecessor rows stop at the delete/
    // rename, this store's rows start at adoption (reservation later).
    if (Number.isFinite(at) && at + 1 > since) since = at + 1;
  }
  return new Date(since);
}

function maybePruneActivity() {
  const now = Date.now();
  if (now - lastPruneAt < 24 * 3600 * 1000) return;
  lastPruneAt = now;
  pruneActivityLog().catch(() => {});
}

export interface ActivityFilter {
  q?: string; action?: string; category?: string; actor?: string;
  from?: string; to?: string; range?: ActivityRange;
  page?: number; pageSize?: number;
}

// dec31-next127: search matching + digit-oracle guard live in
// lib/activity-search.ts, shared with the seller activity page/API.

export function activityWhere(f: ActivityFilter): any {
  const where: any = {};
  if (f.action) where.action = f.action;
  // dec30-next78: category=constructor resolved via the prototype chain
  // to a function and prefixes.map crashed the owner activity page/API.
  else if (f.category && Object.prototype.hasOwnProperty.call(ACTIVITY_CATEGORIES, f.category)) {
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
  if (f.actor) Object.assign(where, actorSearchWhere(f.actor));
  const range: any = {};
  if (f.from && !isNaN(Date.parse(f.from))) range.gte = new Date(f.from);
  // dec31-next132: stat-card rolling window; an explicit From date wins.
  if (!range.gte && f.range) range.gte = activityRangeStart(f.range);
  if (f.to && !isNaN(Date.parse(f.to))) {
    const end = new Date(f.to);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.to)) end.setHours(23, 59, 59, 999);
    range.lte = end;
  }
  if (Object.keys(range).length) where.createdAt = range;
  const search = activitySearchWhere(f.q);
  if (search) where.AND = [...(where.AND || []), search];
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
    logs: logs.map(l => ({...l, actor: maskedActorIdentity(l.actor), detail: maskPii(l.detail)})),
    total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function activityStats() {
  // Same rolling starts the stat-card links filter by (next132).
  const dayAgo = activityRangeStart('24h');
  const weekAgo = activityRangeStart('7d');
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
    actors: actors.map(a => ({actor: maskedActorIdentity(a.actor), count: a._count._all})),
  };
}


export function activityToCsv(logs: {id: string; createdAt: Date; actor: string; action: string; detail: string}[]): string {
  const rows = [['id', 'created_at', 'actor', 'action', 'category', 'detail'].join(',')];
  for (const l of logs)
    rows.push([l.id, l.createdAt.toISOString(), maskedActorIdentity(l.actor), l.action, categoryOf(l.action), maskPii(l.detail)].map(csvCell).join(','));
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
    from: get('from'), to: get('to'), range: parseActivityRange(get('range')),
    page: parseInt(get('page') || '1', 10) || 1,
    pageSize: parseInt(get('pageSize') || '50', 10) || 50,
  };
}
