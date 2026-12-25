// Returns / refunds / exchanges — pure core (FEATURE-PARITY 05, jan
// refunds-import batch 13). All money Int minor units in the order currency;
// convert at edges only. Server code in lib/returns-server.ts; this file is
// unit-tested by scripts/test-returns.mjs (transpiled on the fly there).
import { parseJSON } from './utils';
import { currencyExponent } from './markets';

export const RETURN_REASONS = [
  ['damaged', 'Damaged / defective'], ['wrong_item', 'Wrong item sent'],
  ['wrong_size', 'Wrong size / fit'], ['not_as_described', 'Not as described'],
  ['changed_mind', 'Changed mind'], ['late_delivery', 'Arrived too late'],
  ['quality', 'Quality issue'], ['duplicate', 'Ordered by mistake / duplicate'],
  ['other', 'Other'],
] as const;
export const reasonLabel = (code: string) =>
  RETURN_REASONS.find(r => r[0] === code)?.[1] || 'Other';
export const isReasonCode = (c: unknown) => RETURN_REASONS.some(r => r[0] === c);

export const CASE_STATUSES = ['requested', 'approved', 'declined', 'in_transit', 'received', 'inspected', 'completed', 'cancelled'] as const;
export const CASE_KINDS = ['return', 'exchange', 'refund_only', 'cancel_request'] as const;
export const CASE_OUTCOMES = ['refund', 'store_credit', 'exchange', 'replacement'] as const;
export const REFUND_METHODS = ['provider', 'cod_payout', 'bank', 'wallet', 'store_credit', 'gift_card', 'manual'] as const;

const TRANSITIONS: Record<string, string[]> = {
  requested: ['approved', 'declined', 'cancelled'],
  approved: ['in_transit', 'received', 'inspected', 'completed', 'cancelled'],
  in_transit: ['received', 'inspected', 'completed', 'cancelled'],
  received: ['inspected', 'completed'],
  inspected: ['completed'],
  declined: [], completed: [], cancelled: [],
};
export const canTransition = (from: string, to: string) =>
  from === to || (TRANSITIONS[from] || []).includes(to);

export type ReturnSettings = {
  enabled: boolean; selfServe: boolean; windowDays: number; // 0 = unlimited
  restockingFeePercent: number; returnShippingFeeMinor: number;
  returnShippingPayer: 'customer' | 'seller' | 'flat';
  storeCreditEnabled: boolean; exchangeEnabled: boolean;
  storeCreditExpiryDays: number; // 0 = never
  instructions: string; finalSaleCollectionIds: string[];
};
export const defaultReturnSettings: ReturnSettings = {
  enabled: true, selfServe: true, windowDays: 7, restockingFeePercent: 0,
  returnShippingFeeMinor: 0, returnShippingPayer: 'customer',
  storeCreditEnabled: true, exchangeEnabled: true, storeCreditExpiryDays: 0,
  instructions: '', finalSaleCollectionIds: [],
};
const clamp = (v: any, lo: number, hi: number, fb: number) => {
  const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
};
export function normalizeReturnSettings(raw: unknown): ReturnSettings {
  const o: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const d = defaultReturnSettings;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : d.enabled,
    selfServe: typeof o.selfServe === 'boolean' ? o.selfServe : d.selfServe,
    windowDays: Math.floor(clamp(o.windowDays, 0, 3650, d.windowDays)),
    restockingFeePercent: clamp(o.restockingFeePercent, 0, 100, 0),
    returnShippingFeeMinor: Math.floor(clamp(o.returnShippingFeeMinor, 0, 100_000_000, 0)),
    returnShippingPayer: ['customer', 'seller', 'flat'].includes(o.returnShippingPayer) ? o.returnShippingPayer : 'customer',
    storeCreditEnabled: typeof o.storeCreditEnabled === 'boolean' ? o.storeCreditEnabled : true,
    exchangeEnabled: typeof o.exchangeEnabled === 'boolean' ? o.exchangeEnabled : true,
    storeCreditExpiryDays: Math.floor(clamp(o.storeCreditExpiryDays, 0, 3650, 0)),
    instructions: String(o.instructions || '').slice(0, 1000),
    finalSaleCollectionIds: Array.isArray(o.finalSaleCollectionIds)
      ? o.finalSaleCollectionIds.map((x: any) => String(x).slice(0, 64)).slice(0, 200) : [],
  };
}
export const returnSettingsFromStore = (settingsJson: string | null | undefined) =>
  normalizeReturnSettings(parseJSON<any>(settingsJson, {})?.returns);

export const toMinor = (major: number, currency: string) =>
  Math.round((Number(major) || 0) * 10 ** currencyExponent(currency || 'PKR'));
export const toMajor = (minor: number, currency: string) =>
  (Number(minor) || 0) / 10 ** currencyExponent(currency || 'PKR');

/** Paid total for caps: stored paidMinor, else legacy backfill = order total. */
export function paidMinorOf(order: { total: number; currency?: string; paidMinor?: number | null; giftCardAmount?: number | null; giftCardMinor?: number | null }): number {
  const stored = Math.floor(Number(order.paidMinor) || 0);
  if (stored > 0) return stored;
  // Legacy: total is after gift-card deduction, so paid = total + gift part.
  const gift = Math.max(0, Math.floor(Number(order.giftCardMinor) || 0))
    || toMinor(Number(order.giftCardAmount) || 0, order.currency || 'PKR');
  return Math.max(0, toMinor(order.total, order.currency || 'PKR') + gift);
}

/** Actually collected (not payable): paid/partially_refunded, or delivered COD/bank cash. Loyalty excluded (points, not cash). */
export function collectedMinorOf(order:any):number{
 const online=['stripe','safepay','payfast','jazzcash','easypaisa','raast','awaiting_payment'];
 const collected=['paid','partially_refunded'].includes(order?.paymentStatus)
  ||(order?.status==='delivered'&&order?.paymentStatus==='pending'&&!online.includes(order?.paymentMethod)&&order?.paymentMethod!=='b2b_net');
 if(!collected)return 0;
 return Math.max(0,paidMinorOf(order)-toMinor(Number(order.loyaltyDiscount)||0,order.currency||'PKR'));
}
/**
 * Allocate what was actually paid per line: line gross (price×qty) scaled
 * pro-rata so Σ allocated = subtotal − discount-code part (gift portion is
 * tracked separately on the order and restored first at settle time).
 * Remainder minor units go to the largest line — Σ is always exact.
 */
export function allocatePaid(
  lines: { price: number; quantity: number }[],
  order: { subtotal: number; discount: number; giftCardMinor?: number | null; giftCardAmount?: number | null; currency?: string },
): { unitPaidMinor: number; linePaidMinor: number }[] {
  const cur = order.currency || 'PKR';
  const gross = lines.map(l => Math.max(0, toMinor(l.price, cur) * Math.max(0, Math.floor(l.quantity))));
  const grossSum = gross.reduce((a, b) => a + b, 0);
  const giftMinor = Math.max(0, Math.floor(Number(order.giftCardMinor) || 0)) || toMinor(Number(order.giftCardAmount) || 0, cur);
  // discount column merges discount-code + gift (legacy); remove gift part.
  const discountCodeMinor = Math.max(0, toMinor(order.discount, cur) - giftMinor);
  const target = Math.max(0, grossSum - Math.min(grossSum, discountCodeMinor));
  if (!lines.length) return [];
  if (grossSum === 0) return lines.map(() => ({ unitPaidMinor: 0, linePaidMinor: 0 }));
  const alloc = gross.map(g => Math.floor((g * target) / grossSum));
  let remainder = target - alloc.reduce((a, b) => a + b, 0);
  const orderIdx = gross.map((g, i) => [g, i] as const).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  for (let k = 0; remainder > 0; k = (k + 1) % orderIdx.length) { alloc[orderIdx[k]]++; remainder--; }
  return lines.map((l, i) => {
    const qty = Math.max(1, Math.floor(l.quantity) || 1);
    return { linePaidMinor: alloc[i], unitPaidMinor: Math.round(alloc[i] / qty) };
  });
}

/** Refund for a set of lines: items + optional shipping/tax − fees, ≥0. */
export function computeRefund(input: {
  lines: { unitPaidMinor: number; qty: number }[];
  shippingMinor?: number; taxMinor?: number;
  restockingFeePercent?: number; returnShippingFeeMinor?: number;
  amountOverrideMinor?: number | null;
}) {
  const itemsMinor = input.lines.reduce((s, l) => s + Math.max(0, Math.floor(l.unitPaidMinor)) * Math.max(0, Math.floor(l.qty)), 0);
  const shippingMinor = Math.max(0, Math.floor(input.shippingMinor || 0));
  const taxMinor = Math.max(0, Math.floor(input.taxMinor || 0));
  const restockingFeeMinor = Math.round(itemsMinor * clamp(input.restockingFeePercent, 0, 100, 0) / 100);
  const returnShippingFeeMinor = Math.max(0, Math.floor(input.returnShippingFeeMinor || 0));
  const computed = Math.max(0, itemsMinor + shippingMinor + taxMinor - restockingFeeMinor - returnShippingFeeMinor);
  const amountMinor = input.amountOverrideMinor != null
    ? Math.max(0, Math.floor(input.amountOverrideMinor)) : computed;
  return { itemsMinor, shippingMinor, taxMinor, restockingFeeMinor, returnShippingFeeMinor, amountMinor };
}

/** Cumulative cap: reserved (pending+processing+paid) + new ≤ paid. */
export function cumulativeCheck(paidMinor: number, refundedMinor: number, amountMinor: number) {
  const remaining = Math.max(0, paidMinor - refundedMinor);
  return { ok: amountMinor > 0 && amountMinor <= remaining, remainingMinor: remaining };
}

/** Order status/paymentStatus after a refund reserve/release. Fulfilment
 *  status is preserved on partial refund; only a full refund is terminal. */
export function orderStateAfterRefund(input: {
  status: string; paymentStatus: string; paidMinor: number; refundedMinor: number;
  allLinesReturned?: boolean;
}): { status: string; paymentStatus: string } {
  const { paidMinor, refundedMinor } = input;
  if (refundedMinor <= 0)
    return { status: ['refunded', 'returned', 'partially_refunded'].includes(input.status) ? 'delivered' : input.status,
      paymentStatus: input.paymentStatus === 'partially_refunded' || input.paymentStatus === 'refunded' ? 'paid' : input.paymentStatus };
  if (paidMinor > 0 && refundedMinor >= paidMinor)
    return { status: input.allLinesReturned ? 'returned' : 'refunded', paymentStatus: 'refunded' };
  return {
    status: ['refunded', 'returned'].includes(input.status) ? 'partially_refunded' : input.status,
    paymentStatus: 'partially_refunded',
  };
}

/** Qty still returnable per order item given prior live cases. Declined /
 *  cancelled cases free their qty again. */
export function refundableQty(orderedQty: number, prior: { status: string; qtyRequested: number }[]): number {
  const used = prior.filter(c => !['declined', 'cancelled'].includes(c.status))
    .reduce((s, c) => s + Math.max(0, Math.floor(c.qtyRequested) || 0), 0);
  return Math.max(0, Math.floor(orderedQty) - used);
}

/** Return-window eligibility from delivery (fallback: order date). */
export function windowCheck(input: {
  windowDays: number; deliveredAt?: Date | string | null; createdAt: Date | string; now?: Date;
}): { ok: boolean; deadline: Date | null; error?: string } {
  if (!input.windowDays || input.windowDays <= 0) return { ok: true, deadline: null };
  const base = input.deliveredAt ? new Date(input.deliveredAt) : new Date(input.createdAt);
  const deadline = new Date(base.getTime() + input.windowDays * 86400000);
  const now = input.now || new Date();
  return now <= deadline ? { ok: true, deadline }
    : { ok: false, deadline, error: `The ${input.windowDays}-day return window for this order has ended.` };
}

/** Exchange difference: positive = customer owes, negative = refund due. */
export function exchangeDifference(returnedMinor: number, replacementMinor: number) {
  const diff = Math.floor(replacementMinor) - Math.floor(returnedMinor);
  return { diffMinor: diff, balanceDueMinor: Math.max(0, diff), refundDueMinor: Math.max(0, -diff) };
}

/** Gift-card portion restored first (Shopify rule), capped at what remains. */
export function giftSplit(amountMinor: number, giftCardMinor: number, giftRefundedMinor: number) {
  const giftRemaining = Math.max(0, Math.floor(giftCardMinor) - Math.floor(giftRefundedMinor));
  const giftMinor = Math.min(Math.max(0, Math.floor(amountMinor)), giftRemaining);
  return { giftMinor, restMinor: Math.max(0, Math.floor(amountMinor)) - giftMinor };
}

export const caseNumber = () =>
  'R-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
export const refundNumber = () =>
  'RF-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
