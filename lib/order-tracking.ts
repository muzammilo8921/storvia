// Order tracking page (agent 88): public, privacy-safe view of an order.
// A customer proves ownership with order number + the email used at checkout;
// only the fields below ever leave the server (no address, phone, note, ids).
import { ORDER_STATUS_META, orderTimeline, paymentMethodLabel } from './order-detail';

export type TrackedOrder = {
  number: string;
  status: string;
  statusLabel: string;
  statusHint: string;
  timeline: ReturnType<typeof orderTimeline>;
  paymentMethod: string;
  paymentLabel: string;
  city: string;
  currency: string;
  subtotal: number;
  discount: number;
  // dec28-next35: split tenders + extras (confirmation already did) —
  // discount bundles promo+gift and loyalty/COD fee/tip/wrap were
  // missing, so printed lines never added up to the total.
  promoDiscount: number; giftCardAmount: number;
  loyaltyDiscount: number; loyaltyPointsRedeemed: number;
  discountCode: string; shippingDiscount: number;
  codFee: number; tip: number; giftWrap: boolean; giftWrapFee: number;
  taxLabel: string; taxRate: number; taxInclusive: boolean;
  shipping: number;
  tax: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  items: { id: string; productId: string; title: string; variant: string; variantOptions: string[]; price: number; quantity: number; lineTotal: number }[];
  /** Latest courier booking the seller recorded (manual AWB — Storvia
   *  never invents one). Null until the seller books/pastes it. */
  courier: { label: string; trackingNumber: string; trackingUrl: string; status: string } | null;
  /** What this store actually allows, so the returns form never offers
   *  a choice the server will reject. */
  returnOptions: { enabled: boolean; selfServe: boolean; storeCreditEnabled: boolean; exchangeEnabled: boolean };
  refundedMinor: number; paymentStatus: string;
  /** Preorder balance due at release; total is only the advance. */
  preorderBalance: number; preorderReleaseAt: string | null;
  shippingMethod: string; shippingRate: string; deliveryEstimate: string; pickupLocation: string;
  /** dec29-next49: har item download/membership (parcel nahi) — rider wording jhoot thi. */
  noShip: boolean;
};

/** Accept "sv-abc123", " SV-ABC123 " or just "ABC123" (prefix optional). */
export function normalizeOrderNumber(raw: string): string {
  const n = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!n) return '';
  return n.startsWith('SV-') ? n : `SV-${n.replace(/^SV/, '')}`;
}

/** Stored numbers to try: checkout orders are SV-…, but imported
 *  Shopify/WooCommerce orders keep their original number (e.g. "#1001",
 *  "12345", possibly suffixed -<storeslug> on collision). Tracking must
 *  accept the number exactly as the customer was given it. Email match
 *  in the route is still required, so extra candidates leak nothing. */
export function orderNumberCandidates(raw: string): string[] {
  const exact = String(raw || '').trim().replace(/\s+/g, '');
  if (!exact) return [];
  const bare = exact.replace(/^#/, '');
  return [...new Set([exact, exact.toUpperCase(), bare, bare.toUpperCase(),
    `#${bare}`, normalizeOrderNumber(exact)].filter(Boolean))];
}

/** dec30-next81: pick THE order a typed number + contact proof means.
 *  Alternate spellings collide across distinct orders in one store
 *  (#1001 imported vs 1001 imported vs SV-1001 native), and the old
 *  candidates.find(contactMatch) bound whichever row the DB returned
 *  first: typing your exact number could track / return / link a
 *  different order, and returns could combine an email proof for one
 *  order with a phone proof for another. Rules, fail-closed:
 *  - an exact typed-spelling candidate exists: only it may be picked,
 *    and only when the contact proof matches it (no substitution);
 *  - otherwise exactly one contact-matching candidate may be picked
 *    (the legit alternate-spelling lookup);
 *  - zero or several contact matches: null (generic not-found). */
export function pickOrderCandidate<T extends { number: string }>(
  candidates: T[], raw: string, contactMatches: (o: T) => boolean,
): T | null {
  const exact = String(raw || '').trim().replace(/\s+/g, '');
  const exactHit = candidates.find(o => o.number === exact);
  if (exactHit) return contactMatches(exactHit) ? exactHit : null;
  const hits = candidates.filter(contactMatches);
  return hits.length === 1 ? hits[0] : null;
}

export function toTrackedOrder(order: any, currency = 'Rs', extra: {
  courier?: TrackedOrder['courier'];
  variantOptionsByProduct?: Record<string, string[]>;
  returnOptions?: TrackedOrder['returnOptions'];
  preorderBalance?: number; preorderReleaseAt?: string | null; noShip?: boolean;
} = {}): TrackedOrder {
  const status = String(order?.status || 'pending').toLowerCase();
  const meta = (ORDER_STATUS_META as any)[status];
  const items = (Array.isArray(order?.items) ? order.items : []).map((i: any) => ({
    id: String(i.id || ''),
    productId: String(i.productId || ''),
    title: String(i.title || 'Item'),
    variant: String(i.variant || ''),
    variantOptions: (extra.variantOptionsByProduct?.[String(i.productId || '')] || []).slice(0, 50),
    price: Number(i.price) || 0,
    quantity: Math.max(1, Math.floor(Number(i.quantity) || 1)),
    lineTotal: (Number(i.price) || 0) * Math.max(1, Math.floor(Number(i.quantity) || 1)),
  }));
  return {
    number: String(order.number),
    status,
    statusLabel: meta?.label || status,
    statusHint: meta?.hint || '',
    timeline: orderTimeline(status),
    paymentMethod: String(order.paymentMethod || 'cod'),
    paymentLabel: paymentMethodLabel(order.paymentMethod),
    city: String(order.city || ''),
    currency: currency || 'Rs',
    subtotal: Number(order.subtotal) || 0,
    discount: Number(order.discount) || 0,
    promoDiscount: Number(order.promoDiscount) || 0,
    giftCardAmount: Number(order.giftCardAmount) || 0,
    loyaltyDiscount: Number(order.loyaltyDiscount) || 0,
    loyaltyPointsRedeemed: Number(order.loyaltyPointsRedeemed) || 0,
    discountCode: String(order.discountCode || ''),
    shippingDiscount: Number(order.shippingDiscount) || 0,
    codFee: Number(order.codFee) || 0,
    tip: Number(order.tip) || 0,
    giftWrap: !!order.giftWrap,
    giftWrapFee: Number(order.giftWrapFee) || 0,
    taxLabel: String(order.taxLabel || ''),
    taxRate: Number(order.taxRate) || 0,
    taxInclusive: !!order.taxInclusive,
    shipping: Number(order.shipping) || 0,
    tax: Number(order.tax) || 0,
    total: Number(order.total) || 0,
    createdAt: new Date(order.createdAt).toISOString(),
    updatedAt: new Date(order.updatedAt || order.createdAt).toISOString(),
    items,
    refundedMinor: Math.max(0, Math.floor(Number(order.refundedMinor) || 0)),
    paymentStatus: String(order.paymentStatus || 'pending'),
    shippingMethod: String(order.shippingMethod || 'ship'),
    shippingRate: String(order.shippingRate || ''),
    deliveryEstimate: String(order.deliveryEstimate || ''),
    pickupLocation: String(order.pickupLocation || ''),
    preorderBalance: Math.max(0, Number(extra.preorderBalance) || 0),
    preorderReleaseAt: extra.preorderReleaseAt ?? null,
    noShip: !!extra.noShip,
    courier: extra.courier ?? null,
    returnOptions: extra.returnOptions ?? { enabled: true, selfServe: true, storeCreditEnabled: true, exchangeEnabled: true },
  };
}
