/** Member pricing, one formula for checkout + discount preview.
 *  dec28-next40: checkout added the signed-in member's % on top of
 *  codes/automatics, but the preview endpoint never computed it — the
 *  checkout screen showed the full price, COD-minimum/tip/free-shipping/
 *  loyalty/tax bases were all pre-member, and the order then landed at
 *  a different total (or COD was rejected after the whole form).
 *  % off non-membership lines (charged price: preorder advance /
 *  subscription cycle price, trial = 0), capped so the total discount
 *  never exceeds the subtotal. Caller proves identity first: signed-in
 *  customer session for this store matching the checkout email — a
 *  typed email alone earns nothing. */
import {parseStrictNumber} from './validation';
// next52: pct [90]/"0x5a"/true manufactured a member discount and a
// corrupt merchandiseDiscount/line made the result NaN (checkout total
// NaN). Strict-parse every input; corrupt line contributes 0.
const strictPct=(v:unknown)=>{const n=parseStrictNumber(v);return n==null?0:Math.min(90,Math.max(0,n))};
const lineTotal=(l:{price:number;quantity:number})=>{const pr=parseStrictNumber(l?.price),q=parseStrictNumber(l?.quantity);return pr==null||q==null||pr<0||q<0?0:pr*q};
/** How much of the already-applied merchandise discount landed on
 *  member-eligible (non-membership) lines, from resolveDiscounts
 *  allocations (dec30-next87). Line index wins; productId is the
 *  fallback for allocations without one. */
export function eligibleDiscountFromAllocations(
  lines: { productId?: string; kind?: string }[],
  applied: { allocations?: { productId: string; amount: number; lineIndex?: number }[] }[],
): number {
  let total = 0;
  for (const a of applied || []) {
    for (const x of a.allocations || []) {
      const line = x.lineIndex != null ? lines[x.lineIndex]
        : lines.find(l => l.productId && l.productId === x.productId);
      if (line && line.kind !== 'membership') {
        const amt = parseStrictNumber(x.amount);
        if (amt != null && amt > 0) total += amt;
      }
    }
  }
  return Math.round(total * 100) / 100;
}
export function memberDiscountFor(
  lines: { price: number; quantity: number; kind?: string }[],
  merchandiseDiscount: number,
  discountPercent: number,
  eligibleDiscount?: number,
): number {
  const pct = strictPct(discountPercent);
  if (pct <= 0) return 0;
  const subtotal = lines.reduce((a, l) => a + lineTotal(l), 0);
  const eligible = lines
    .filter(l => l.kind !== 'membership')
    .reduce((a, l) => a + lineTotal(l), 0);
  const merch = parseStrictNumber(merchandiseDiscount);
  // dec30-next87: % applies to the eligible lines' REMAINING value.
  // Full eligible base capped only by total remaining let a code that
  // freed the shirt plus member 90% take another 90 off the membership
  // line. Callers pass the eligible share of the code discount from
  // allocations; absent that, fail closed and assume the whole
  // merchandise discount landed on eligible lines.
  const eligDiscRaw = eligibleDiscount === undefined
    ? Math.max(0, merch ?? 0)
    : parseStrictNumber(eligibleDiscount);
  const eligibleRemaining = Math.max(0,
    eligible - Math.min(eligible, Math.max(0, eligDiscRaw ?? eligible)));
  const out = Math.min(
    Math.max(0, subtotal - Math.max(0, merch ?? 0)),
    eligibleRemaining,
    Math.round(eligibleRemaining * pct) / 100,
  );
  return Number.isFinite(out) ? Math.max(0, out) : 0;
}
export function memberDiscountTitle(planName: string, discountPercent: number): string {
  const pct = strictPct(discountPercent);
  return `Member discount (${planName} — ${pct}% kam)`;
}
