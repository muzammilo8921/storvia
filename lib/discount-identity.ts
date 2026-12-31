// Discount identity (first-order / per-customer) — ONE definition shared by
// preview and checkout so they can never disagree about who the customer is.
//
// Identity is email OR phone, matched on BOTH when both are given: a repeat
// shopper who types a fresh email but the same mobile (or a fresh mobile
// with the same email) is still the same customer. Phone matching is
// format-insensitive (03xx… == +923xx… == 00923xx… == +92 (0)3xx…, spaces/
// dashes ignored) via separator-grouping candidate patterns + exact
// normalized compare — the same pattern checkout uses for the blocked-
// customer phone check (lib/phone-identity.ts, dec29-next55).
// No identity at all => firstOrder/customerUses stay undefined and the
// discount engine fails closed for identity-bound discounts (preview must
// not promise, or reveal, a first-order/per-customer code to nobody).
// Residual by design: a shopper with BOTH a fresh email and a fresh mobile
// is a new customer — guest checkout has no stronger identity to bind to.

import { normalizePhoneIdentity, phoneCandidatePatterns } from './phone-identity';
import { canonicalEmailIdentity, emailCandidateWhere } from './email-identity';
import { findCandidate, collectCandidates } from './candidate-scan'; // dec29-next68

/** Digits only, PK trunk/country unified — the shared definition in
 *  lib/phone-identity.ts (pure, so this helper stays prisma-free). */
export const normalizeDiscountPhone = normalizePhoneIdentity;
/** Email identity: canonical mailbox (dec29-next56) — a.b+tag@gmail.com,
 *  ab@googlemail.com and ab@gmail.com. are the same customer as
 *  ab@gmail.com (lib/email-identity.ts, shared with the trial guard). */
export const normalizeDiscountEmail = canonicalEmailIdentity;

export type DiscountIdentity = {
  hasIdentity: boolean;
  email: string;                 // lowercased, '' when absent
  phone: string;                 // normalized, '' when absent/too short to bind
  firstOrder: boolean | undefined;            // undefined = no identity given
  customerUses: Record<string, number> | undefined;
};

/** Advisory-lock keys for serializing same-customer discount checkouts:
 *  one per identity leg, so changing only the email (same phone) still
 *  serializes against the earlier checkout. Sorted for deadlock safety. */
export function discountIdentityLockKeys(storeId: string, emailRaw?: string | null, phoneRaw?: string | null): string[] {
  const email = normalizeDiscountEmail(emailRaw);
  const phone = normalizeDiscountPhone(phoneRaw);
  const keys: string[] = [];
  if (email) keys.push(`discount-id:${storeId}:e:${email}`);
  if (phone.length >= 10) keys.push(`discount-id:${storeId}:p:${phone}`);
  return keys.sort();
}

/**
 * Prior-order / prior-redemption context for this customer in this store.
 * `db` is prisma or a transaction client. A prior order counts unless it
 * was cancelled/refunded/returned; there is deliberately NO recency window
 * (an order placed a minute ago still makes the next one not-first).
 */
export async function discountIdentityContext(
  db: any, storeId: string, emailRaw?: string | null, phoneRaw?: string | null,
): Promise<DiscountIdentity> {
  const email = normalizeDiscountEmail(emailRaw);
  const phoneNorm = normalizeDiscountPhone(phoneRaw);
  const phone = phoneNorm.length >= 10 ? phoneNorm : '';
  if (!email && !phone)
    return { hasIdentity: false, email, phone, firstOrder: undefined, customerUses: undefined };
  const or: any[] = [
    // dec29-next56: candidate clauses, not one equals — a stored alias
    // spelling (a.b+tag@gmail.com) was never fetched for a plain repeat,
    // so it read as first-order / 0 uses. Exact canonical compare below.
    ...(email ? emailCandidateWhere(emailRaw) : []),
    // dec29-next55: grouping patterns, not one last-9 run — a stored
    // "0300-1234567" prior order/redemption was never fetched, so the
    // repeat read as first-order / 0 uses. Exact compare below decides.
    ...(phone ? phoneCandidatePatterns(phone).map((p) => ({ phone: { contains: p } })) : []),
  ];
  const matches = (r: any) =>
    (!!email && normalizeDiscountEmail(r?.email) === email) ||
    (!!phone && normalizeDiscountPhone(r?.phone) === phone);
  // dec29-next68: paged scan, not take:500/2000 — candidate flooding
  // (short gmail local part) pushed the exact prior order/redemption
  // past the cap and manufactured first-order / 0 uses. Stable id
  // order for skip paging; truncation fails closed below.
  const [prior, redemptions] = await Promise.all([
    findCandidate((skip, take) => db.order.findMany({
      where: { storeId, status: { notIn: ['cancelled', 'refunded', 'returned'] }, OR: or },
      select: { email: true, phone: true }, orderBy: { id: 'asc' }, skip, take,
    }), matches),
    collectCandidates((skip, take) => db.discountRedemption.findMany({
      where: { storeId, OR: or },
      select: { discountId: true, email: true, phone: true }, orderBy: { id: 'asc' }, skip, take,
    }), matches), // no .catch(() => []): a failed redemption lookup read as "0 uses"
    // and per-customer discount caps were bypassed (orders leg throws)
  ]);
  // A truncated redemption scan cannot prove any per-customer count:
  // throw (checkout/preview fail closed) rather than under-count.
  if (redemptions.truncated)
    throw new Error('Discount identity lookup too large. Try again later.');
  const customerUses: Record<string, number> = {};
  for (const r of redemptions.rows as any[])
    customerUses[r.discountId] = (customerUses[r.discountId] || 0) + 1;
  return {
    hasIdentity: true, email, phone,
    // Truncated with no match seen is NOT a first order.
    firstOrder: !prior.row && !prior.truncated,
    customerUses,
  };
}
