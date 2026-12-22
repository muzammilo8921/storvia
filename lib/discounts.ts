// Discount / coupon helpers (agent 38). Single source of truth for coupon
// evaluation so checkout and the storefront preview endpoint agree exactly.
export type DiscountLike = {
  code: string; type: string; value: number; minOrder: number;
  usageLimit: number | null; usedCount: number; active: boolean;
  expiresAt: Date | string | null;
};
export const normalizeCode = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');

/** Amount taken off `subtotal`; never negative, never more than the subtotal. */
export function discountAmount(d: Pick<DiscountLike, 'type' | 'value'>, subtotal: number): number {
  const base = Math.max(0, subtotal || 0);
  const raw = d.type === 'percent'
    ? base * Math.min(100, Math.max(0, d.value || 0)) / 100
    : Math.min(Math.max(0, d.value || 0), base);
  return Math.round(raw * 100) / 100;
}

export type DiscountEval =
  | { ok: true; amount: number; message: string }
  | { ok: false; amount: 0; reason: 'not_found' | 'inactive' | 'expired' | 'min_order' | 'usage_limit'; message: string; minOrder?: number };

/**
 * Effective expiry instant. The dashboard uses a date-only picker, stored as
 * UTC midnight — merchants mean "valid through that day", so a midnight
 * expiry is extended to end-of-day instead of dying at 00:01 on its last
 * day (improve100 r1-026). Timestamps with a real time are honoured as-is.
 */
export function expiryInstant(expiresAt: Date | string): Date {
  const d = new Date(expiresAt);
  if (!isNaN(d.getTime()) && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0)
    return new Date(d.getTime() + 24 * 60 * 60 * 1000 - 1);
  return d;
}

/** Validate a coupon against a subtotal WITHOUT consuming a use. */
export function evaluateDiscount(d: DiscountLike | null | undefined, subtotal: number, now = new Date()): DiscountEval {
  if (!d) return { ok: false, amount: 0, reason: 'not_found', message: 'Discount code is not valid.' };
  if (!d.active) return { ok: false, amount: 0, reason: 'inactive', message: 'This discount code is no longer active.' };
  if (d.expiresAt && expiryInstant(d.expiresAt) < now) return { ok: false, amount: 0, reason: 'expired', message: 'This discount code has expired.' };
  if (d.usageLimit != null && d.usedCount >= d.usageLimit) return { ok: false, amount: 0, reason: 'usage_limit', message: 'This discount code has reached its usage limit.' };
  if (subtotal < (d.minOrder || 0)) return { ok: false, amount: 0, reason: 'min_order', minOrder: d.minOrder, message: `This code needs a minimum order of ${d.minOrder}.` };
  const amount = discountAmount(d, subtotal);
  return { ok: true, amount, message: d.type === 'percent' ? `${d.value}% off applied.` : `${amount} off applied.` };
}

export const isExpired = (d: Pick<DiscountLike, 'expiresAt'>, now = new Date()) =>
  !!d.expiresAt && expiryInstant(d.expiresAt) < now;
export const isExhausted = (d: Pick<DiscountLike, 'usageLimit' | 'usedCount'>) =>
  d.usageLimit != null && d.usedCount >= d.usageLimit;

/** Human label e.g. "10% off", "Rs 500 off". */
export const discountLabel = (d: Pick<DiscountLike, 'type' | 'value'>, currency = '') =>
  d.type === 'percent' ? `${d.value}% off` : `${currency ? currency + ' ' : ''}${d.value} off`;

/** Random coupon code like SAVE-7K2QX9 (unambiguous alphabet). */
export function generateCode(prefix = 'SAVE'): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = new Uint8Array(6);
  (globalThis.crypto ?? require('node:crypto').webcrypto).getRandomValues(buf);
  for (const b of buf) s += alphabet[b % alphabet.length];
  return `${normalizeCode(prefix) || 'SAVE'}-${s}`;
}

/** Whole calendar days (UTC dates) until expiry: 0 = expires today, negative = past. */
export function daysUntilExpiry(d: Pick<DiscountLike, 'expiresAt'>, now = new Date()): number | null {
  if (!d.expiresAt) return null;
  const e = new Date(d.expiresAt);
  if (isNaN(e.getTime())) return null;
  const day = (x: Date) => Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  return Math.round((day(e) - day(now)) / 86400000);
}

/**
 * Dashboard status with urgency, so a code dying tomorrow or with one use
 * left doesn't read the same as a healthy "Live" code (improve100 r4-026).
 */
export function discountStatus(d: DiscountLike, now = new Date()): string {
  if (!d.active) return 'Paused';
  if (isExpired(d, now)) return 'Expired';
  if (isExhausted(d)) return 'Used up';
  const notes: string[] = [];
  const days = daysUntilExpiry(d, now);
  if (days != null && days <= 7) notes.push(days <= 0 ? 'expires today' : `expires in ${days} day${days === 1 ? '' : 's'}`);
  if (d.usageLimit != null) {
    const left = d.usageLimit - d.usedCount;
    if (left <= 3) notes.push(`${left} use${left === 1 ? '' : 's'} left`);
  }
  return notes.length ? `Live · ${notes.join(' · ')}` : 'Live';
}

/** "2026-12-25 · in 3 days" / "2026-12-25 · today" / "—" for table display. */
export function expiryLabel(d: Pick<DiscountLike, 'expiresAt'>, now = new Date()): string {
  if (!d.expiresAt) return '—';
  const iso = new Date(d.expiresAt).toISOString().slice(0, 10);
  const days = daysUntilExpiry(d, now);
  if (days == null) return iso;
  if (days < 0) return `${iso} · ${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return `${iso} · today`;
  if (days === 1) return `${iso} · tomorrow`;
  return `${iso} · in ${days} days`;
}
