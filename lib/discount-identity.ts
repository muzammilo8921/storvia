// Discount identity (first-order / per-customer) — ONE definition shared by
// preview and checkout so they can never disagree about who the customer is.
//
// Identity is email OR phone, matched on BOTH when both are given: a repeat
// shopper who types a fresh email but the same mobile (or a fresh mobile
// with the same email) is still the same customer. Phone matching is
// format-insensitive (03xx… == +923xx… == 00923xx…, spaces/dashes ignored)
// via a last-9-digits suffix query + exact normalized compare — the same
// pattern checkout already uses for the blocked-customer phone check.
// No identity at all => firstOrder/customerUses stay undefined and the
// discount engine fails closed for identity-bound discounts (preview must
// not promise, or reveal, a first-order/per-customer code to nobody).
// Residual by design: a shopper with BOTH a fresh email and a fresh mobile
// is a new customer — guest checkout has no stronger identity to bind to.

/** Digits only, PK trunk/country unified. Mirrors lib/fraud normalizePhone
 *  (duplicated so this helper stays free of the prisma import in fraud). */
/** Email identity: trailing-dot domain (a@gmail.com.) is the same mailbox. */
export const normalizeDiscountEmail=(raw:string|null|undefined)=>
 String(raw||'').trim().toLowerCase().replace(/\.+$/,'');
export function normalizeDiscountPhone(raw: string | null | undefined): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('92') && d.length === 12) d = '0' + d.slice(2);
  return d;
}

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
    ...(email ? [{ email: { equals: email, mode: 'insensitive' } }] : []),
    ...(phone ? [{ phone: { contains: phone.slice(-9) } }] : []),
  ];
  const matches = (r: any) =>
    (!!email && normalizeDiscountEmail(r?.email) === email) ||
    (!!phone && normalizeDiscountPhone(r?.phone) === phone);
  const [orders, redemptions] = await Promise.all([
    db.order.findMany({
      where: { storeId, status: { notIn: ['cancelled', 'refunded', 'returned'] }, OR: or },
      select: { email: true, phone: true }, take: 500,
    }),
    db.discountRedemption.findMany({
      where: { storeId, OR: or },
      select: { discountId: true, email: true, phone: true }, take: 2000,
    }), // no .catch(() => []): a failed redemption lookup read as "0 uses"
    // and per-customer discount caps were bypassed (orders leg throws)
  ]);
  const customerUses: Record<string, number> = {};
  for (const r of redemptions as any[])
    if (matches(r)) customerUses[r.discountId] = (customerUses[r.discountId] || 0) + 1;
  return {
    hasIdentity: true, email, phone,
    firstOrder: !(orders as any[]).some(matches),
    customerUses,
  };
}
