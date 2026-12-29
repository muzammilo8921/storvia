import {isLoopbackHost} from './url-guard';
import {parseStrictNumber,parseStrictDate,isOffValue} from './validation'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
/** Customer-account parity helpers (C4/C8/C12/C13/C18): pure, unit-testable.
 * Wishlist shape on Customer.wishlist + guest localStorage merge, download
 * entitlement/expiry, reorder availability. No prisma import. */
export type WishEntry = { productId: string; variantId?: string; savedPrice: number; addedAt: string };
export const WISHLIST_MAX = 100;

const idOk = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

/** Parse stored wishlist JSON; accepts guest shape {id,price} too. */
export function parseWishlist(raw: unknown): WishEntry[] {
  let a: unknown = raw;
  if (typeof raw === 'string') { try { a = JSON.parse(raw || '[]'); } catch { return []; } }
  if (!Array.isArray(a)) return [];
  const seen = new Set<string>(); const out: WishEntry[] = [];
  for (const x of a as any[]) {
    const productId = x?.productId ?? x?.id;
    // dec28-next38: chosen variant is part of the entry identity — dedup
    // by product alone dropped the second saved size and resolved the
    // account row to the cheapest variant the shopper never picked.
    const variantId = idOk(x?.variantId) ? x.variantId : undefined;
    const key = `${productId}:${variantId || ''}`;
    if (!idOk(productId) || seen.has(key)) continue;
    seen.add(key);
    const price = Number(x?.savedPrice ?? x?.price);
    out.push({ productId, ...(variantId ? { variantId } : {}), savedPrice: Number.isFinite(price) && price >= 0 ? price : 0,
      addedAt: typeof x?.addedAt === 'string' ? x.addedAt : new Date(0).toISOString() });
    if (out.length >= WISHLIST_MAX) break;
  }
  return out;
}
/** Merge guest + account lists: union, earliest savedPrice wins (price-drop
 * badge keeps meaning), order = account first then guest-only. */
export function mergeWishlist(account: WishEntry[], guest: WishEntry[]): WishEntry[] {
  const by = new Map<string, WishEntry>();
  for (const e of [...account, ...guest]) { const k = `${e.productId}:${e.variantId || ''}`; if (!by.has(k)) by.set(k, e); }
  return [...by.values()].slice(0, WISHLIST_MAX);
}
export const serializeWishlist = (l: WishEntry[]) => JSON.stringify(l.slice(0, WISHLIST_MAX));

/** Orders whose digital items may be downloaded: paid online, or COD once
 * the seller confirmed it. Pending/cancelled/refunded/returned/draft: no. */
export function downloadEligible(order: { status: string; paymentStatus?: string }): boolean {
  if (['cancelled', 'refunded', 'returned', 'draft', 'pending'].includes(order.status)) return false;
  if (order.paymentStatus === 'paid') return true;
  return ['confirmed', 'processing', 'shipped', 'delivered', 'partially_refunded'].includes(order.status);
}
export function downloadState(file: { downloadLimit: number; expiryDays: number },
  orderCreatedAt: Date | string, used: number, now = new Date()) {
  // next53: corrupt limit/expiry ([]/'x') read 0 = unlimited/eternal;
  // garbage order date made Invalid expiry = never expired. 0/absent
  // keeps legacy unlimited; present-corrupt cannot download.
  const limit = file.downloadLimit == null ? 0 : parseStrictNumber(file.downloadLimit);
  const days = file.expiryDays == null ? 0 : parseStrictNumber(file.expiryDays);
  const usedN = parseStrictNumber(used);
  const base = parseStrictDate(orderCreatedAt);
  if (limit === null || days === null || usedN === null || !base)
    return { expiresAt: null, expired: true, remaining: 0, canDownload: false };
  const expiresAt = days > 0 ? new Date(base.getTime() + days * 86400_000) : null;
  const expired = !!expiresAt && expiresAt.getTime() <= now.getTime();
  const remaining = limit > 0 ? Math.max(0, limit - usedN) : null; // null = unlimited
  return { expiresAt, expired, remaining, canDownload: !expired && (remaining === null || remaining > 0) };
}
export const isHttpsUrl = (v: unknown): v is string => {
  // Same full-loopback set as lib/product-types isHttpsUrl: this copy
  // gates digital-file creation + account download, and accepted
  // https://localhost./127.0.0.2/[::1]/0.0.0.1 (file stranded on the
  // customer's machine) and userinfo disguise (trusted@evil).
  try { const u = new URL(String(v));
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    const local = isLoopbackHost(host);
    return u.protocol === 'https:' && !!host && !local && !u.username && !u.password; }
  catch { return false; }
};

/** Reorder availability for one past line against the live product/variant.
 * Returns qty that can be added (capped by tracked stock) or a skip reason. */
export function reorderQty(want: number,
  product: { status: string; stock: number } | null,
  variant: { stock: number; trackStock?: boolean; backorder?: string; active?: boolean } | null,
  variantWanted: boolean): { qty: number; reason?: string } {
  if (!product || product.status !== 'active') return { qty: 0, reason: 'no longer sold' };
  if (variantWanted && (!variant || isOffValue(variant.active))) /* next53: active:"false"/"off" reorderable */ return { qty: 0, reason: 'option no longer available' };
  const track = variant ? variant.trackStock !== false : true;
  const stock = variant ? variant.stock : product.stock;
  const backorder = variant?.backorder === 'allow' || variant?.backorder === 'allow_notify'; // unknown enum != backorder
  if (track && stock <= 0 && !backorder) return { qty: 0, reason: 'sold out' };
  const cap = track && !backorder ? Math.min(99, stock) : 99;
  return { qty: Math.max(0, Math.min(Math.floor(want) || 1, cap)) };
}

/** Anonymised order identity after account deletion: totals/items kept for
 * seller accounting, every PII field scrubbed (jan batch 22 bar). */
export function anonymisedOrder(customerId: string) {
  return { customerId: null, name: 'Deleted customer',
    email: `deleted-${customerId}@deleted.invalid`, phone: '', address: '',
    city: '', province: '', postalCode: '', note: '', giftMessage: '', timeline: '[]' };
}
