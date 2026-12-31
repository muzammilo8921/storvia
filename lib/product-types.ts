import {isPublicHttpUrl} from './url-guard'; // dec29-next64: central public-host guard
import {parseStrictNumber,parseStrictDate} from './validation'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
// Product types parity (19 subscriptions/digital, 07 bundles): pure
// helpers shared by checkout, cart, dashboard and storefront. No DB here
// so scripts/check-product-types.mjs can unit-test them directly.
export const PRODUCT_KINDS = ['physical', 'digital', 'bundle', 'membership'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
export const normalizeKind = (k: unknown): ProductKind =>
  (PRODUCT_KINDS as readonly string[]).includes(String(k)) ? (String(k) as ProductKind) : 'physical';
/** Digital + membership are never shipped and never decrement stock. */
export const isVirtualKind = (k: unknown) => ['digital', 'membership'].includes(normalizeKind(k));

export const INTERVALS = ['day', 'week', 'month', 'year'] as const;
export type Interval = (typeof INTERVALS)[number];
export const normalizeInterval = (i: unknown): Interval =>
  (INTERVALS as readonly string[]).includes(String(i)) ? (String(i) as Interval) : 'month';
export const clampIntervalCount = (n: unknown) => {
  const v = parseStrictNumber(n); // next53: [24]/'0x18' manufactured interval
  return v !== null && v > 0 ? Math.min(24, Math.max(1, Math.floor(v))) : 1;
};

/** Add N intervals with month-end clamp (Jan 31 + 1 month = Feb 28/29,
 *  never Mar 3). Renewal-date drift is the classic subscription bug. */
export function addInterval(from: Date, interval: string, count: number): Date {
  const d = new Date(from.getTime());
  const n = clampIntervalCount(count);
  switch (normalizeInterval(interval)) {
    case 'day': d.setUTCDate(d.getUTCDate() + n); return d;
    case 'week': d.setUTCDate(d.getUTCDate() + 7 * n); return d;
    case 'year': {
      const day = d.getUTCDate();
      d.setUTCDate(1); d.setUTCFullYear(d.getUTCFullYear() + n);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last)); return d;
    }
    default: {
      const day = d.getUTCDate();
      d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last)); return d;
    }
  }
}
// dec28-next36: shopper-facing Roman interval — cart/recover planLabel
// said "Subscription every 1 month · 7d free trial" and the buy box
// "Har 1 month baad" in an otherwise Roman checkout. intervalLabel
// stays for order-note keys; this is display only.
export const romanIntervalLabel = (interval: string, count: number) => {
  const n = clampIntervalCount(count);
  const unit = ({day:'din',week:'hafta',month:'mahina',year:'saal'} as Record<string,string>)[normalizeInterval(interval)];
  return n === 1 ? `har ${unit}` : `har ${n} ${unit}`;
};
export const intervalLabel = (interval: string, count: number) => {
  const n = clampIntervalCount(count);
  const unit = normalizeInterval(interval);
  return n === 1 ? `every ${unit}` : `every ${n} ${unit}s`;
};
export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const clampPercent = (n: unknown, max = 100) => {
  const v = parseStrictNumber(n); // next53: [90] = 90% plan discount
  return v !== null ? Math.min(max, Math.max(0, v)) : 0;
};
/** Per-cycle subscription price from the one-time price. */
export const planPrice = (price: number, discountPercent: unknown) =>
  round2(Math.max(0, price) * (1 - clampPercent(discountPercent, 90) / 100));
/** Checkout line price for a selling plan (dec29-next66): the free
 *  trial cycle is a ONE-TIME benefit per mailbox+product — a repeat
 *  trial priced 0 forever (qty up to the cap, cancel not even needed).
 *  trialUsed (durable claim / legacy trial sub) reprices to the paid
 *  plan price; the subscription itself stays available. */
export const planLinePrice = (price: number, plan: any, trialUsed: boolean) =>
  plan && plan.trialDays > 0 && !trialUsed ? 0 : planPrice(price, plan?.discountPercent);

export type BundleComponent = { qty: number; stock: number; trackStock?: boolean; backorder?: string };
/** Sellable bundles = scarcest tracked component (floor). No components
 *  = 0, all-untracked/backorder = null (unlimited). dec28-next34:
 *  backorder-allow components sell past 0 at checkout, but counted as
 *  tracked here, so cart revalidation removed bundles checkout sells. */
export function bundleAvailability(components: BundleComponent[]): number | null {
  const tracked = components.filter(c => c.trackStock !== false && c.qty > 0
    && !(c.backorder==='allow'||c.backorder==='allow_notify'));
  if (!components.length) return 0;
  if (!tracked.length) return null;
  return Math.max(0, Math.min(...tracked.map(c => Math.floor(Math.max(0, c.stock) / c.qty))));
}

export const isPreorder = (p: { preorderReleaseAt?: Date | string | null }, now = new Date()) => {
  const d = p?.preorderReleaseAt ? parseStrictDate(p.preorderReleaseAt) : null;
  return !!d && d.getTime() > now.getTime(); // next53: [future] coerced virtual
};
/** Amount charged now for a preorder line; balance is due at release. */
export function preorderSplit(price: number, depositPercent: unknown) {
  // Corrupt/boolean deposit read as 0% = nothing charged now for a
  // preorder the seller wanted a deposit on. Absent = full price now
  // (legacy), present-but-invalid = full price now too, never 0.
  const parsed = parseStrictNumber(depositPercent);
  const pct = parsed === null || parsed < 0 ? 100 // next53: []/[0]/'0x0' read 0% deposit; dec29-next59: -50 clamped to 0% too
    : Math.min(100, Math.max(0, parsed));
  const deposit = round2(Math.max(0, price) * pct / 100);
  return { deposit, balance: round2(Math.max(0, price) - deposit), percent: pct };
}
/** dec30-next107: a preorder with a balance still outstanding (release
 *  in the future + deposit under 100%) has NOT been paid for yet —
 *  checkout charged the deposit only, so entitlement activation
 *  (download grant, membership, subscription) must wait for the
 *  seller to fulfil the reservation (balance collected), exactly as
 *  POS refuses preorders as "not a delivered till sale". A 100% (or
 *  absent/corrupt = full-price-now) deposit and a released preorder
 *  are not held: those flows are unchanged. */
export const preorderEntitlementHeld = (
  p: { preorderReleaseAt?: Date | string | null; preorderDepositPercent?: unknown },
  now = new Date(),
) => isPreorder(p, now) && preorderSplit(100, p?.preorderDepositPercent).percent < 100;
export const kindLabel = (k: unknown) =>
  ({ physical: 'Physical', digital: 'Digital download', bundle: 'Bundle', membership: 'Membership' } as Record<string, string>)[normalizeKind(k)];
export const isHttpsUrl = (u: unknown) =>
  // Delivery requires a public https URL: loopback/private/link-local
  // hosts strand the file on the customer's own machine/LAN, userinfo
  // disguises the real host (dec29-next64 central guard).
  typeof u === 'string' && isPublicHttpUrl(u, { httpsOnly: true });
