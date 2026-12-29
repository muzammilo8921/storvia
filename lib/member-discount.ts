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
export function memberDiscountFor(
  lines: { price: number; quantity: number; kind?: string }[],
  merchandiseDiscount: number,
  discountPercent: number,
): number {
  const pct = strictPct(discountPercent);
  if (pct <= 0) return 0;
  const subtotal = lines.reduce((a, l) => a + lineTotal(l), 0);
  const eligible = lines
    .filter(l => l.kind !== 'membership')
    .reduce((a, l) => a + lineTotal(l), 0);
  const merch = parseStrictNumber(merchandiseDiscount);
  const out = Math.min(
    Math.max(0, subtotal - Math.max(0, merch ?? 0)),
    Math.round(eligible * pct) / 100,
  );
  return Number.isFinite(out) ? Math.max(0, out) : 0;
}
export function memberDiscountTitle(planName: string, discountPercent: number): string {
  const pct = strictPct(discountPercent);
  return `Member discount (${planName} — ${pct}% kam)`;
}
