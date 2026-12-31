// Order detail + status (agent 35): shared status metadata, guided
// transitions and timeline derivation for the dashboard order detail page.
// Status values must match the PATCH validator in
// app/api/dashboard/[slug]/[resource]/[id]/route.ts and lib/orders-list.ts.
import { ORDER_STATUSES, type OrderStatusValue } from './orders-list';
import { maskedActorIdentity } from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked

export { ORDER_STATUSES, type OrderStatusValue };

export const ORDER_STATUS_META: Record<OrderStatusValue, { label: string; hint: string; bg: string; fg: string }> = {
  pending:   { label: 'Pending',   hint: 'Placed, waiting for confirmation.',        bg: '#fef3c7', fg: '#92400e' },
  confirmed: { label: 'Confirmed', hint: 'Confirmed and being prepared.',            bg: '#dbeafe', fg: '#1e40af' },
  ready_for_pickup: { label: 'Ready for pickup', hint: 'Packed and waiting at the pickup location.', bg: '#ccfbf1', fg: '#115e59' },
  shipped:   { label: 'Shipped',   hint: 'On its way to the customer.',              bg: '#ede9fe', fg: '#6d28d9' },
  delivered: { label: 'Delivered', hint: 'Delivered to the customer. Complete.',     bg: '#dcfce7', fg: '#166534' },
  cancelled: { label: 'Cancelled', hint: 'Cancelled. No further action.',            bg: '#fee2e2', fg: '#991b1b' },
  refunded:  { label: 'Refunded',  hint: 'Refunded to the customer. No further action.', bg: '#ffedd5', fg: '#9a3412' },
  returned:  { label: 'Returned',  hint: 'Returned by the customer and restocked.',     bg: '#e0e7ff', fg: '#3730a3' },
  partially_refunded: { label: 'Partially refunded', hint: 'Part of this order was refunded. The rest stays live.', bg: '#ffedd5', fg: '#9a3412' },
};

/** Forward fulfilment flow (cancelled is a side exit, not a step). */
export const ORDER_FLOW: OrderStatusValue[] = ['pending', 'confirmed', 'shipped', 'delivered'];

/** Guided next steps offered in the UI. Server PATCH stays permissive so a
 *  merchant can still correct a mistake via the full select. */
export const ORDER_TRANSITIONS:Record<string,{to:string[];adminTo?:string[]}> = {
 pending:{to:['confirmed','cancelled']},
 processing:{to:['confirmed','ready_for_pickup','shipped','cancelled']},
 confirmed:{to:['ready_for_pickup','shipped','cancelled'],adminTo:['pending']},
 ready_for_pickup:{to:['delivered'],adminTo:['confirmed','cancelled']},
 shipped:{to:['delivered'],adminTo:['confirmed','cancelled']},
 delivered:{to:[],adminTo:['shipped']},
 cancelled:{to:['pending','confirmed'],adminTo:['ready_for_pickup','shipped']},
};
export function canOrderTransition(from:string,to:string,admin=false):boolean{
 if(from===to)return true;
 // dec30-next78: ORDER_TRANSITIONS['constructor'] is truthy (the Object
 // constructor) and r.to.includes crashed; unknown status is closed.
 const r=Object.prototype.hasOwnProperty.call(ORDER_TRANSITIONS,from)?ORDER_TRANSITIONS[from]:undefined;if(!r)return false;
 return r.to.includes(to)||(admin&&(r.adminTo||[]).includes(to));
}
/** Statuses the PATCH validator + transition gate will actually accept
 *  from `from` for this role (dec31-next122). Offering the full list let
 *  staff (and owners) pick moves that always 400/403/409 — e.g.
 *  partially_refunded is never PATCHable, pending→delivered is not a
 *  transition, shipped/paid cancel is owner/admin only. Current status
 *  always stays listed so the select shows the real value. */
/** Cancelled order with a refund can never be reactivated — the PATCH
 *  route 409s it (dec31-next124: the panel offered Pending/Confirmed/
 *  Shipped anyway in list, bulk and detail, and Undo after a paid
 *  cancel). Mirror that gate exactly: a live refund
 *  (pending/processing/paid) or paymentStatus refunded/
 *  partially_refunded blocks; failed/cancelled refunds do not. */
export function orderReactivationBlocked(paymentStatus:unknown,refundStatuses:unknown):boolean{
 if(paymentStatus==='refunded'||paymentStatus==='partially_refunded')return true;
 return Array.isArray(refundStatuses)
  &&refundStatuses.some(s=>s==='pending'||s==='processing'||s==='paid');
}
export function allowedOrderStatuses(from:string,admin=false,cancelBlocked=false,reactivateBlocked=false):string[]{
 if(from==='cancelled'&&reactivateBlocked)return ['cancelled'];
 const patchable=['pending','confirmed','ready_for_pickup','shipped','delivered','cancelled'];
 const out=patchable.filter(to=>canOrderTransition(from,to,admin)&&!(to==='cancelled'&&cancelBlocked&&!admin));
 return out.includes(from)?out:[from,...out];
}
/** Owner-portal select (dec31-next125): the platform owner may correct
 *  fulfilment like a seller admin, but cancel/reactivate stay in the
 *  seller dashboard — those moves restock, restore discount/gift/loyalty,
 *  create the refund-due row and revoke digital grants, none of which a
 *  bare owner status write does (same refusal as the v1 API). Cancelled
 *  is therefore never a target here and never leaves via this select. */
export function ownerOrderStatuses(from:string):string[]{
 if(from==='cancelled')return ['cancelled'];
 return allowedOrderStatuses(from,true).filter(s=>s!=='cancelled');
}
export function nextOrderStatuses(status: string): OrderStatusValue[] {
  switch (status) {
    case 'pending':   return ['confirmed', 'cancelled'];
    case 'confirmed': return ['shipped', 'ready_for_pickup', 'cancelled'];
    case 'ready_for_pickup': return ['delivered'];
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
  if (status === 'partially_refunded') return [...ORDER_FLOW.map((s, i) => ({ status: s, label: s === 'pending' ? 'Placed' : ORDER_STATUS_META[s].label, state: 'done' as const })), { status, label: 'Partially refunded', state: 'current' as const }];
  if (status === 'cancelled' || status === 'refunded' || status === 'returned') {
    return [
      { status: 'pending', label: 'Placed', state: 'done' },
      { status: status as OrderStatusValue, label: ORDER_STATUS_META[status as OrderStatusValue].label, state: 'cancelled' },
    ];
  }
  if (status === 'ready_for_pickup') {
    const flow: OrderStatusValue[] = ['pending', 'confirmed', 'ready_for_pickup', 'delivered'];
    return flow.map((s, i) => ({
      status: s, label: s === 'pending' ? 'Placed' : ORDER_STATUS_META[s].label,
      state: i < 2 ? 'done' : i === 2 ? 'current' : 'todo',
    }));
  }
  const idx = Math.max(0, ORDER_FLOW.indexOf(status as OrderStatusValue));
  return ORDER_FLOW.map((s, i) => ({
    status: s,
    label: s === 'pending' ? 'Placed' : ORDER_STATUS_META[s].label,
    state: i < idx ? 'done' : i === idx ? (s === 'delivered' ? 'done' : 'current') : 'todo',
  }));
}

/** Draft is not a fulfilment status (see lib/orders-list.ts) but the detail
 *  page still needs a pill/hint for it. */
export const DRAFT_META = { label: 'Draft', hint: 'Draft order — stock is taken when you convert it to a real order.', bg: '#e5e7eb', fg: '#374151' };

export type OrderTimelineEvent = { id: string; kind: string; body: string; actor: string; at: string };

/** Parse Order.timeline JSON defensively (legacy rows / hand edits). */
export function parseOrderTimeline(json: unknown): OrderTimelineEvent[] {
  let arr: unknown = json;
  if (typeof json === 'string') { try { arr = JSON.parse(json || '[]'); } catch { return []; } }
  if (!Array.isArray(arr)) return [];
  return arr.filter((e: any) => e && typeof e.body === 'string' && typeof e.at === 'string')
    .map((e: any) => ({ id: String(e.id || e.at), kind: String(e.kind || 'note'),
      body: String(e.body).slice(0, 2000), actor: maskedActorIdentity(String(e.actor || '')), at: e.at }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Append one event, capped so the JSON field can never grow unbounded. */
export function appendOrderTimeline(json: unknown, ev: Omit<OrderTimelineEvent, 'id' | 'at'> & { at?: string }): string {
  const cur = parseOrderTimeline(json);
  const next = [{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    kind: ev.kind, body: ev.body.slice(0, 2000), actor: maskedActorIdentity(ev.actor || '').slice(0, 200),
    at: ev.at || new Date().toISOString() }, ...cur].slice(0, 200);
  return JSON.stringify(next);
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
export function orderTotalsMismatch(o: { subtotal: number; discount: number; shipping: number; tax: number; total: number; taxInclusive?: boolean; codFee?: number; tip?: number; giftWrapFee?: number; loyaltyDiscount?: number; note?: string }): boolean {
  // Inclusive tax is already inside the subtotal — never added again.
  // discount already includes gift-card amount; shipping is net of any
  // free-shipping discount. COD fee/tip/gift-wrap are their own lines
  // (legacy orders buried the COD fee in the note — parse it back).
  // dec30-next85: the marker lives in free-text note a shopper could
  // forge; a "fee" larger than the whole pre-fee order value
  // (subtotal+shipping+tax) is manufactured and must not explain away
  // a totals drift. (A legacy tiny order whose flat fee exceeded its
  // goods value false-flags the warning — fail-closed direction.)
  const rawLegacyCod = !o.codFee && o.note ? Number(/\[COD fee: ([\d.]+)\]/.exec(o.note)?.[1] || 0) : 0;
  const legacyCod = Number.isFinite(rawLegacyCod) && rawLegacyCod > 0
    && rawLegacyCod <= Math.max(0, o.subtotal + o.shipping + o.tax)
    ? rawLegacyCod : 0;
  // Loyalty is a separate tender (not inside `discount`) — omitting it
  // false-flagged every loyalty order as a totals mismatch.
  const expected = o.subtotal - o.discount - (o.loyaltyDiscount || 0) + o.shipping + (o.taxInclusive ? 0 : o.tax)
    + (o.codFee || legacyCod) + (o.tip || 0) + (o.giftWrapFee || 0);
  return Math.abs(expected - o.total) > 0.01;
}
