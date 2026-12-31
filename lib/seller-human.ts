/**
 * Seller language (Adaa16A human POV): one place that turns store / order /
 * payment state into words a first-time seller understands. Pure functions,
 * no DB — pages pass the state they already loaded.
 *
 * Rules kept here so every seller page says the same thing:
 * - Store: Live or not live, the reason, and the one fix. Never "active",
 *   "draft" or a plan code on its own.
 * - Order: fulfilment (where the parcel is), payment (where the money is)
 *   and verification (what still needs checking) are three separate lines —
 *   never mixed into one status.
 * - No technical words: store link (not slug), order updates (not webhook),
 *   update (not PATCH).
 */

export interface StoreLiveView {
  live: boolean;
  /** e.g. "● Live" / "Not live" */
  label: string;
  /** One plain line: why, and trial/plan days when live. */
  reason: string;
  /** The one fix, when there is one the seller can do. */
  fixLabel: string | null;
  fixHref: string | null;
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function storeLiveView(input: {
  slug: string;
  /** Store.status: 'active' | 'suspended' | … */
  status?: string | null;
  /** settings.storeOpen (seller's own open/closed switch) */
  storeOpen?: boolean;
  planStatus?: string | null;
  /** getPlanAccess().storefrontLive */
  planLive: boolean;
  /** getPlanAccess().level */
  planLevel: 'full' | 'grace' | 'paused';
  daysLeft?: number | null;
  graceDaysLeft?: number | null;
  paymentPending?: boolean;
  /** Buyable + findable by shoppers. 0 = link works but nothing to buy
   *  yet — never say "can order" (draft/hidden/scheduled don't count). */
  /** Plan pay/choose/renew API is store-owner only (next146): admin
   *  and staff must be told to ask the owner, never urged to tap a
   *  plan action that 403s (admin) or a page they cannot open (staff,
   *  whose settings fix link Home already strips). */
  canManagePlan?: boolean;
  productCount?: number;
  /** Products that exist but shoppers cannot buy/find yet (draft etc.). */
  unpublishedCount?: number;
}): StoreLiveView {
  const base = `/dashboard/${input.slug}`;
  if (input.status && input.status !== 'active' && input.status !== 'suspended') return {
    live: false, label: 'Not live',
    reason: 'This store is not switched on yet, so shoppers cannot open it or order. Your data is safe.',
    fixLabel: 'Contact support', fixHref: '/support',
  };
  if (input.status === 'suspended') return {
    live: false, label: 'Not live',
    reason: 'Storvia has suspended this store, so shoppers cannot open it. Your data is safe.',
    fixLabel: 'Contact support', fixHref: '/support',
  };
  if (input.storeOpen === false) return {
    live: false, label: 'Not live',
    reason: 'You closed the store. Shoppers see your paused message and cannot order.',
    fixLabel: 'Reopen store', fixHref: `${base}/settings#settings-store-availability`,
  };
  const canPay = input.canManagePlan === true;
  /* Grace/paused also follow a PAID period (cancelled/past_due):
     "free month ended" told a paying seller their trial had just
     ended — billing/plan-state fixed this, Home had not (next149). */
  const endedWhat = input.planStatus === 'trialing' ? 'free month' : 'paid period';
  if (!input.planLive || input.planLevel === 'paused') return {
    live: false, label: 'Not live',
    reason: canPay
      ? `Your ${endedWhat} and grace time have ended, so shoppers cannot open the store. Your data is safe — choose a plan to go live again.`
      : `The ${endedWhat} and grace time have ended, so shoppers cannot open the store. Your data is safe — ask the store owner to choose a plan to go live again.`,
    fixLabel: canPay ? 'Choose a plan' : 'View billing', fixHref: `${base}/settings/billing`,
  };
  if (input.planLevel === 'grace') return {
    live: true, label: '● Live',
    reason: input.paymentPending
      ? 'Shoppers can order. Your plan payment is being confirmed, so the store stays live.'
      : canPay
        ? `Shoppers can order, but your ${endedWhat} has ended. Choose a plan within ${days(input.graceDaysLeft ?? 0)} to stay live.`
        : `Shoppers can order, but the ${endedWhat} has ended. Ask the store owner to choose a plan within ${days(input.graceDaysLeft ?? 0)} to stay live.`,
    fixLabel: input.paymentPending ? null : canPay ? 'Choose a plan' : 'View billing',
    fixHref: input.paymentPending ? null : `${base}/settings/billing`,
  };
  if (input.productCount === 0) {
    const unpub = input.unpublishedCount ?? 0;
    const trial = input.planStatus === 'trialing' && input.daysLeft != null
      ? ` Free month: ${days(input.daysLeft)} left.` : '';
    return {
    live: true, label: '● Live · empty',
    reason: unpub > 0
      ? `Your link works, but your ${unpub} product${unpub === 1 ? ' is' : 's are'} not published for shoppers yet (draft, hidden or scheduled) — shoppers cannot order until you publish one.${trial}`
      : `Your link works, but there is no product yet — shoppers cannot order until you add one.${trial}`,
    fixLabel: unpub > 0 ? 'Publish a product' : 'Add a product',
    fixHref: `${base}/products`,
    };
  }
  if (input.planStatus === 'trialing') return {
    live: true, label: '● Live',
    reason: input.daysLeft != null
      ? `Shoppers can order. Free month: ${days(input.daysLeft)} left — no card needed until it ends.`
      : 'Shoppers can order. You are in your free month.',
    fixLabel: null, fixHref: null,
  };
  if (input.planStatus === 'cancelled') return {
    live: true, label: '● Live',
    reason: canPay
      ? input.daysLeft != null
        ? `Shoppers can order. Your plan ends in ${days(input.daysLeft)} — renew to stay live.`
        : 'Shoppers can order. Your plan is ending — renew to stay live.'
      : input.daysLeft != null
        ? `Shoppers can order. The plan ends in ${days(input.daysLeft)} — ask the store owner to renew to stay live.`
        : 'Shoppers can order. The plan is ending — ask the store owner to renew to stay live.',
    fixLabel: canPay ? 'Renew plan' : 'View billing', fixHref: `${base}/settings/billing`,
  };
  if (input.planStatus === 'past_due') return {
    live: true, label: '● Live',
    reason: canPay
      ? 'Shoppers can order, but your last plan payment failed. Update payment to stay live.'
      : 'Shoppers can order, but the last plan payment failed — ask the store owner to fix payment to stay live.',
    fixLabel: canPay ? 'Fix payment' : 'View billing', fixHref: `${base}/settings/billing`,
  };
  return {
    live: true, label: '● Live',
    reason: input.daysLeft != null
      ? `Shoppers can order. Plan active — ${days(input.daysLeft)} left in this period.`
      : 'Shoppers can order.',
    fixLabel: null, fixHref: null,
  };
}

/** What an order status means, in one line. Fulfilment only. */
export function orderStatusMeaning(status: string): string {
  switch (status) {
    case 'pending': return 'New order. Confirm it before you pack anything.';
    case 'confirmed': return 'Confirmed. Pack it and book the courier.';
    case 'ready_for_pickup': return 'Packed and waiting for the customer to collect.';
    case 'shipped': return 'With the courier, on its way to the customer.';
    case 'delivered': return 'Delivered to the customer. Nothing left to do.';
    case 'cancelled': return 'Cancelled. Nothing left to do.';
    case 'refunded': return 'Money returned to the customer. Nothing left to do.';
    case 'partially_refunded': return 'Part of the money was returned. The rest of the order stays live.';
    case 'returned': return 'Returned by the customer and restocked.';
    case 'draft': return 'Draft order. Stock is taken only when you convert it to a real order.';
    default: return 'Check this order before you act on it.';
  }
}

export interface OrderNextAction {
  /** Big-button label, or null when there is no next step. */
  label: string | null;
  /** Status to save, 'courier' to jump to courier booking, null = none. */
  action: string | 'courier' | null;
}

/** The one next step for an order — never a menu of equal choices. */
export function orderNextAction(status: string, opts?: { shippingMethod?: string; hasCourier?: boolean }): OrderNextAction {
  switch (status) {
    case 'pending': return { label: 'Confirm order', action: 'confirmed' };
    case 'confirmed':
      return opts?.shippingMethod === 'pickup'
        ? { label: 'Mark ready for pickup', action: 'ready_for_pickup' }
        : { label: opts?.hasCourier ? 'Mark shipped' : 'Book courier', action: opts?.hasCourier ? 'shipped' : 'courier' };
    case 'ready_for_pickup': return { label: 'Mark delivered', action: 'delivered' };
    case 'shipped': return { label: 'Mark delivered', action: 'delivered' };
    default: return { label: null, action: null };
  }
}

/** Where the money is. Payment only — never fulfilment. */
export function paymentMeaning(method?: string | null, paymentStatus?: string | null): string {
  const m = (method || 'cod').toLowerCase();
  const p = (paymentStatus || 'pending').toLowerCase();
  if (p === 'paid') return 'Paid.';
  if (p === 'refunded') return 'Refunded to the customer.';
  if (p === 'partially_refunded') return 'Partly refunded.';
  if (p === 'failed' || p === 'expired' || p === 'voided') return 'Payment failed — the customer has not paid.';
  if (m === 'cod') return 'Cash on Delivery — collect the cash when the order arrives.';
  if (m === 'bank' || m === 'bank_transfer') return 'Bank transfer — check the money reached your account.';
  if (p === 'awaiting_payment') return 'Waiting for the online payment to finish.';
  return 'Not paid yet.';
}

/** What still needs checking, or null when nothing does. Verification only. */
export function verificationMeaning(input: {
  method?: string | null; paymentStatus?: string | null;
  status?: string; codConfirmed?: boolean;
}): string | null {
  const m = (input.method || 'cod').toLowerCase();
  const p = (input.paymentStatus || 'pending').toLowerCase();
  if (['delivered', 'cancelled', 'refunded', 'returned', 'draft'].includes(input.status || '')) return null;
  if (m === 'cod' && !input.codConfirmed && ['pending', 'confirmed'].includes(input.status || ''))
    return 'Call or WhatsApp the customer to confirm before dispatch.';
  if ((m === 'bank' || m === 'bank_transfer') && p !== 'paid')
    return 'Match the transfer in your bank account before dispatch.';
  if (p === 'awaiting_payment')
    return 'Wait for the payment confirmation before dispatch.';
  if (p === 'failed' || p === 'expired')
    return 'Ask the customer to pay again, or cancel the order.';
  return null;
}
