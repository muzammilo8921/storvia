// POS + B2B basics (Shopify POS / Shopify B2B parity, minimal).
// Pure pricing/tender helpers shared by the POS screen (preview) and the
// POS order API (authoritative recompute — client prices are never trusted).
//
// Price resolution order for a line:
//   1. explicit price-list item price for the product (fixed wholesale price)
//   2. price-list percentOff applied to the base (variant/product) price
//   3. base price
// All money is rounded to 2dp at line level so preview == charged total.

export const POS_PAYMENT_METHODS = ['pos_cash', 'pos_card', 'pos_bank', 'b2b_net'] as const;
export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number];

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export type PriceListLike = {
  percentOff?: number | null;
  items?: { productId: string; price: number }[] | null;
} | null | undefined;

/** Unit price for a product under an optional B2B price list. */
export function resolveUnitPrice(basePrice: number, productId: string, list: PriceListLike): number {
  const base = Math.max(0, Number(basePrice) || 0);
  if (!list) return round2(base);
  const item = (list.items || []).find((i) => i.productId === productId);
  if (item && Number.isFinite(item.price) && item.price >= 0) return round2(item.price);
  const pct = Math.min(100, Math.max(0, Number(list.percentOff) || 0));
  return round2(base * (1 - pct / 100));
}

export type PosLine = { unitPrice: number; quantity: number };

/** Subtotal, optional manual % discount (till discount), grand total. */
export function posTotals(lines: PosLine[], discountPercent = 0) {
  const subtotal = round2(lines.reduce((s, l) => s + round2(l.unitPrice) * Math.max(0, Math.floor(l.quantity) || 0), 0));
  const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  const discount = round2((subtotal * pct) / 100);
  return { subtotal, discount, total: round2(subtotal - discount) };
}

/** Manual till-discount cap for plain staff. DECISION (safe default,
 *  owner can revisit): staff may discount up to 20% at the till; above
 *  that needs owner/admin. Without a cap any staff login could sell the
 *  whole store at 100% off (total 0, stock gone). B2B price-list pricing
 *  is owner-configured and unaffected. */
export const POS_STAFF_DISCOUNT_CAP_PERCENT = 20;
export function posDiscountCapError(role: unknown, discountPercent: number): string | null {
  const pct = Number(discountPercent) || 0;
  if ((role === 'owner' || role === 'admin') || pct <= POS_STAFF_DISCOUNT_CAP_PERCENT) return null;
  return `Staff can give at most ${POS_STAFF_DISCOUNT_CAP_PERCENT}% discount at POS. Ask the owner/admin for a bigger discount.`;
}

/** Cash tender: change due, or null when tendered amount is short. */
export function cashChange(total: number, tendered: number): number | null {
  const t = round2(total), paid = round2(tendered);
  if (!Number.isFinite(paid) || paid < t) return null;
  return round2(paid - t);
}

/** Net-terms due date (company payment terms, e.g. Net 30). */
export function netTermsDueDate(from: Date, termsDays: number): Date {
  const days = Math.min(365, Math.max(0, Math.floor(Number(termsDays) || 0)));
  return new Date(from.getTime() + days * 86_400_000);
}

/** Net terms = giving goods on credit, delivered + unpaid. That is a
 *  credit decision, not a till action: owner/admin only. Plain staff
 *  could otherwise pick any company, take stock at wholesale price and
 *  leave a pending invoice nobody approved (bypassing the discount cap
 *  in spirit — the whole total is deferred, not just 20%). */
export function posNetTermsError(role: unknown, method: string): string | null {
  if (method !== 'b2b_net' || role === 'owner' || role === 'admin') return null;
  return 'Net terms need the owner/admin. Take payment now, or ask the owner/admin to create the invoice.';
}

/** b2b_net is only valid for a company account; walk-ins pay at the till. */
export function paymentMethodError(method: string, hasCompany: boolean): string | null {
  if (!(POS_PAYMENT_METHODS as readonly string[]).includes(method)) return 'Choose a payment method.';
  if (method === 'b2b_net' && !hasCompany) return 'Net terms need a company account. Pick a company or take payment now.';
  return null;
}

export const posPaymentLabel = (m: string) =>
  ({ pos_cash: 'Cash (POS)', pos_card: 'Card (POS)', pos_bank: 'Bank transfer (POS)', b2b_net: 'Net terms (B2B)' } as Record<string, string>)[m] || m;
