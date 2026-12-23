// Order detail + status (agent 35): shared status metadata, guided
// transitions and timeline derivation for the dashboard order detail page.
// Status values must match the PATCH validator in
// app/api/dashboard/[slug]/[resource]/[id]/route.ts and lib/orders-list.ts.
import { ORDER_STATUSES, type OrderStatusValue } from './orders-list';

export { ORDER_STATUSES, type OrderStatusValue };

export const ORDER_STATUS_META: Record<OrderStatusValue, { label: string; hint: string; bg: string; fg: string }> = {
  pending:   { label: 'Pending',   hint: 'Placed, waiting for confirmation.',        bg: '#fef3c7', fg: '#92400e' },
  confirmed: { label: 'Confirmed', hint: 'Confirmed and being prepared.',            bg: '#dbeafe', fg: '#1e40af' },
  shipped:   { label: 'Shipped',   hint: 'On its way to the customer.',              bg: '#ede9fe', fg: '#6d28d9' },
  delivered: { label: 'Delivered', hint: 'Delivered to the customer. Complete.',     bg: '#dcfce7', fg: '#166534' },
  cancelled: { label: 'Cancelled', hint: 'Cancelled. No further action.',            bg: '#fee2e2', fg: '#991b1b' },
  refunded:  { label: 'Refunded',  hint: 'Refunded to the customer. No further action.', bg: '#ffedd5', fg: '#9a3412' },
  returned:  { label: 'Returned',  hint: 'Returned by the customer and restocked.',     bg: '#e0e7ff', fg: '#3730a3' },
};

/** Forward fulfilment flow (cancelled is a side exit, not a step). */
export const ORDER_FLOW: OrderStatusValue[] = ['pending', 'confirmed', 'shipped', 'delivered'];

/** Guided next steps offered in the UI. Server PATCH stays permissive so a
 *  merchant can still correct a mistake via the full select. */
export function nextOrderStatuses(status: string): OrderStatusValue[] {
  switch (status) {
    case 'pending':   return ['confirmed', 'cancelled'];
    case 'confirmed': return ['shipped', 'cancelled'];
    case 'shipped':   return ['delivered'];
    default:          return []; // delivered / cancelled are terminal
  }
}

export function isTerminalOrderStatus(status: string): boolean {
  return ['delivered', 'cancelled', 'refunded', 'returned'].includes(status);
}

export type OrderTimelineStep = { status: OrderStatusValue; label: string; state: 'done' | 'current' | 'todo' | 'cancelled' };

/** Timeline for display. No per-status timestamps exist in the schema, so
 *  steps are derived from the current status only (createdAt/updatedAt are
 *  shown separately on the page) — never fabricate step times. */
export function orderTimeline(status: string): OrderTimelineStep[] {
  if (status === 'cancelled' || status === 'refunded' || status === 'returned') {
    return [
      { status: 'pending', label: 'Placed', state: 'done' },
      { status: status as OrderStatusValue, label: ORDER_STATUS_META[status as OrderStatusValue].label, state: 'cancelled' },
    ];
  }
  const idx = Math.max(0, ORDER_FLOW.indexOf(status as OrderStatusValue));
  return ORDER_FLOW.map((s, i) => ({
    status: s,
    label: s === 'pending' ? 'Placed' : ORDER_STATUS_META[s].label,
    state: i < idx ? 'done' : i === idx ? (s === 'delivered' ? 'done' : 'current') : 'todo',
  }));
}

export function paymentMethodLabel(method: string | null | undefined): string {
  switch ((method || 'cod').toLowerCase()) {
    case 'cod': return 'Cash on Delivery';
    case 'card': return 'Card';
    case 'bank': case 'bank_transfer': return 'Bank transfer';
    case 'wallet': return 'Wallet';
    default: return method || 'Cash on Delivery';
  }
}

/** Sanity check shown on the detail page if stored totals drift from parts. */
export function orderTotalsMismatch(o: { subtotal: number; discount: number; shipping: number; tax: number; total: number }): boolean {
  const expected = o.subtotal - o.discount + o.shipping + o.tax;
  return Math.abs(expected - o.total) > 0.01;
}
