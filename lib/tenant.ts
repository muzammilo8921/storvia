// Tenant scope helpers: staff roles, sellable-store gate, settings merge,
// safe store DTO, campaign caps. Single source so every route agrees.

export const isOwnerAdmin = (role: unknown) => role === 'owner' || role === 'admin';

/** Campaign send caps (per send + frequency). */
export const STORE_CAMPAIGN_MAX_RECIPIENTS = 1000;
export const STORE_CAMPAIGN_MAX_PER_DAY = 3;
export const OWNER_CAMPAIGN_MAX_RECIPIENTS = 5000;
export const OWNER_CAMPAIGN_MAX_PER_DAY = 3;

import {getPlanAccess,planRecordFromStore} from './plan-state';
import {isOnValue} from './validation';
type StoreLike = { status?: string | null; settings?: string | null; plan?: string|null; planStatus?: string|null; trialStartedAt?: Date|string|null; currentPeriodEndsAt?: Date|string|null; paymentPending?: boolean|null; paymentPendingSince?: Date|string|null; pausedAt?: Date|string|null; createdAt?: Date|string|null };
type SettingsLike = { storeOpen?: unknown; pausedMessage?: unknown } | null | undefined;

export type Sellable = { ok: true } | { ok: false; status: number; error: string; code?: string };

/** Clear seller-facing suspension error (storefronts keep the vague
 *  assertStoreSellable message — customers are not told why). */
export const STORE_SUSPENDED_CODE = 'STORE_SUSPENDED';
export const STORE_SUSPENDED_ERROR =
  'This store is suspended, so changes are blocked. Contact support to restore access. You can still view and export your data, contact support, and manage billing.';

/**
 * Gate for anything that can create/price an order. A suspended store takes
 * NO orders (checkout, discount/gift-card preview, shipping quote); a paused
 * store (storeOpen=false) likewise. Call before any order/stock/money work.
 */
export function assertStoreSellable(store: StoreLike | null | undefined, settings?: SettingsLike): Sellable {
  if (!store) return { ok: false, status: 404, error: 'Store not found' };
  // Default-deny: only an explicitly active store sells. Suspended and
  // any unknown/legacy/missing status are unavailable (never fail open
  // because a status string was not exactly 'suspended').
  if (store.status !== 'active')
    return { ok: false, status: 403, error: 'This store is temporarily unavailable.' };
  let s: any = settings;
  // Corrupt/non-object settings blob must not read as {}: storeOpen
  // (paused store) lives in that blob, so {} re-opened a paused store
  // for orders. Check the stored blob even when the caller passed a
  // parsed-from-it object (parseJSON already swallowed the corruption).
  if (typeof store.settings === 'string' && store.settings.trim()) {
    let parsed: any;
    try { parsed = JSON.parse(store.settings); } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return { ok: false, status: 403, error: 'This store is temporarily unavailable.' };
    if (s === undefined) s = parsed;
  } else if (s === undefined) s = {};
  // Plan pause (free month + grace over, unpaid): no orders. Legacy stores
  // with no trial/period dates are NOT paused here (backfill first, jan:
  // existing stores must not instantly pause) unless explicitly paused.
  // Normalised status: planStatus:" PAUSED " with no dates skipped the
  // gate entirely and sold (next51).
  if (planRecordFromStore(store as any).status==='paused'||store.trialStartedAt||store.currentPeriodEndsAt){
    if(!getPlanAccess(planRecordFromStore(store as any)).storefrontLive)
      return { ok:false, status:403, error:'This store is temporarily unavailable.' };
  }
  // Wrong-type storeOpen ("false"/0/unknown present value) is CLOSED:
  // only an absent key or an explicit true-ish value sells.
  if (s && s.storeOpen !== undefined && !isOnValue(s.storeOpen))
    return { ok: false, status: 403, error: String(s.pausedMessage || 'This store is temporarily closed.') };
  return { ok: true };
}

/**
 * dec31-next110: is the public storefront closed? Route handlers bypass
 * the storefront layout's suspended/plan-paused/seller-closed gate, so
 * crawler/feed routes (blog RSS, per-store sitemap/robots) must ask the
 * same question checkout does — RSS had no check at all and sitemap/
 * robots missed plan-pause + corrupt settings, enumerating a closed
 * store's posts/products to the public. One definition: not sellable
 * = closed (status, corrupt blob, plan pause, storeOpen).
 */
export function isStorefrontClosed(
  store: StoreLike | null | undefined, settings?: SettingsLike,
): boolean {
  return !assertStoreSellable(store, settings).ok;
}

/** dec31-next112: Prisma select fragment carrying every field
 *  isStorefrontClosed reads. Shopper API routes selected only
 *  {id,status} (+apps), so seller-closed/plan-paused/corrupt stores
 *  read as open there even though pages/checkout blocked them.
 *  Spread into the store select: select:{id:true,...this}. */
export const STOREFRONT_CLOSED_SELECT = {
  status: true, settings: true, plan: true, planStatus: true,
  trialStartedAt: true, currentPeriodEndsAt: true,
  paymentPending: true, paymentPendingSince: true, pausedAt: true,
  createdAt: true,
} as const;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Merge a settings patch over the stored JSON blob. Unknown keys owned by
 * other features (bankDetails, domainToken, checkout, shippingZones, pixel
 * tokens, …) survive a save that only knows about its own fields — a save
 * must never replace the whole blob. Prototype-polluting keys are dropped.
 */
const isPlainObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep-merge plain objects (checkout:{tip} must not wipe checkout:{terms});
 *  arrays/scalars/null replace, undefined leaves the stored value alone,
 *  prototype-polluting keys are dropped at every depth. */
function deepMerge(base: Record<string, unknown>, patch: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (UNSAFE_KEYS.has(k) || v === undefined) continue;
    out[k] = depth < 8 && isPlainObj(v) && isPlainObj(out[k])
      ? deepMerge(out[k] as Record<string, unknown>, v, depth + 1)
      : v;
  }
  return out;
}

const DOMAIN_KEYS = new Set(['customDomain','domainStatus','domainToken','domainVerifiedAt','domainClaimedAt','domainLiveAt','sslStatus','domainDetail','slugHistory']);
export function mergeSettingsBlob(storedJson: string | null | undefined, patch: Record<string, unknown>): Record<string, unknown> {
  let stored: any = {};
  try { stored = JSON.parse(storedJson || '{}'); } catch { stored = {}; }
  if (!isPlainObj(stored)) stored = {};
  // Domain claim keys belong to /api/domains alone (locked claim + TXT
  // proof); a generic settings patch must never squat/clear a domain.
  const safePatch = { ...(patch || {}) };
  for (const k of DOMAIN_KEYS) delete safePatch[k];
  return deepMerge(stored, safePatch);
}

/**
 * Allowlisted store DTO for /api/stores. Never leaks the settings/theme/
 * sections/apps blobs — those carry bankDetails, domainToken, payment and
 * pixel-token config that plain staff (and even owners, via this list API)
 * must not receive. Role is the caller's role in that store.
 */
export function storeDto(store: any, role: string) {
  return {
    id: store.id, name: store.name, slug: store.slug,
    category: store.category || 'General', description: store.description || '',
    // Default-deny: a missing/unknown status is never presented as
    // active (mirrors assertStoreSellable/requireWritableStore).
    status: store.status || 'unknown', plan: store.plan || 'free', role,
    createdAt: store.createdAt, updatedAt: store.updatedAt,
  };
}

/**
 * Central gate for EVERY seller/v1 write (uploads, imports, publish,
 * orders, refunds/returns, staff, apps, API keys/webhooks, domains,
 * settings, deletes, …). Call it after auth/role checks and before any
 * mutation, external send, or idempotency claim, and return
 * {error, code} with its status when it fails.
 *
 * A SUSPENDED store blocks all writes unconditionally — no option below
 * bypasses suspension. Reads (GET), exports, support, logout and billing
 * must NOT call this gate; they stay available while suspended.
 *
 * Options only relax the separate paused-plan read-only rule, never
 * suspension:
 *  - fulfil: order fulfilment/refunds on a plan-paused store.
 *  - suspendedOnly: routes that were plan-pause-exempt before this gate
 *    (e.g. disconnecting payment keys, deleting the store, domain
 *    changes) keep that exemption; suspension still blocks them.
 * Legacy rows without trial dates are not plan-paused here (backfill
 * first) unless explicitly paused.
 */
export function requireWritableStore(
  store: StoreLike | null | undefined,
  opts?: { fulfil?: boolean; suspendedOnly?: boolean },
): Sellable {
  if (!store) return { ok: false, status: 404, error: 'Store not found' };
  // Default-deny central gate: fulfil/suspendedOnly relax only the
  // plan-pause rule below; they NEVER bypass a non-active store.
  if (store.status !== 'active')
    return { ok: false, status: 403, error: STORE_SUSPENDED_ERROR, code: STORE_SUSPENDED_CODE };
  if (opts?.fulfil || opts?.suspendedOnly) return { ok: true };
  if (planRecordFromStore(store as any).status === 'paused' || store.trialStartedAt || store.currentPeriodEndsAt) {
    if (!getPlanAccess(planRecordFromStore(store as any)).canEdit)
      return { ok: false, status: 402, error: 'Store paused. Choose a plan to edit again. Your data is safe.', code: 'STORE_PAUSED' };
  }
  return { ok: true };
}

/** Back-compat name for existing callers; same central gate. */
export const assertStoreWritable = requireWritableStore;
