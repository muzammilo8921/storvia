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
export function memberDiscountFor(
  lines: { price: number; quantity: number; kind?: string }[],
  merchandiseDiscount: number,
  discountPercent: number,
): number {
  const pct = Math.min(90, Math.max(0, Number(discountPercent) || 0));
  if (pct <= 0) return 0;
  const subtotal = lines.reduce((a, l) => a + l.price * l.quantity, 0);
  const eligible = lines
    .filter(l => l.kind !== 'membership')
    .reduce((a, l) => a + l.price * l.quantity, 0);
  return Math.min(
    Math.max(0, subtotal - Math.max(0, merchandiseDiscount)),
    Math.round(eligible * pct) / 100,
  );
}
export function memberDiscountTitle(planName: string, discountPercent: number): string {
  const pct = Math.min(90, Math.max(0, Number(discountPercent) || 0));
  return `Member discount (${planName} — ${pct}% kam)`;
}
