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
  shipping: number;
  tax: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  items: { id: string; title: string; variant: string; price: number; quantity: number; lineTotal: number }[];
  refundedMinor: number; paymentStatus: string;
  shippingMethod: string; shippingRate: string; deliveryEstimate: string; pickupLocation: string;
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

export function toTrackedOrder(order: any, currency = 'Rs'): TrackedOrder {
  const status = String(order?.status || 'pending').toLowerCase();
  const meta = (ORDER_STATUS_META as any)[status];
  const items = (Array.isArray(order?.items) ? order.items : []).map((i: any) => ({
    id: String(i.id || ''),
    title: String(i.title || 'Item'),
    variant: String(i.variant || ''),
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
  };
}
