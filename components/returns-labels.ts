// dec31-next134: the seller Returns queue ran every stored code
// through plain() (underscores to spaces, first letter up), so a
// payout read "Cod payout", a case "Refund only → Store credit ·
// In transit" while its own filter button said "On its way back",
// "Cancel request" instead of the order page's "Cancel + refund",
// a blank kind/outcome rendered a bare "· → ·", an unknown status
// printed as fact ("Weird status"), and cancelled cases had no
// filter button at all (only reachable under All). Wording follows
// the seller order page (order-returns) where it already names
// these; unknown/blank stays unknown. Display-only: stored
// kind/outcome/status/method values and filter values unchanged.
const key = (v: unknown) =>
  typeof v === 'string' ? v.trim().toLowerCase() : '';
const pick = (map: Record<string, string>, v: unknown, unknown: string) =>
  map[key(v)] ?? unknown;

const KIND: Record<string, string> = {
  return: 'Return', exchange: 'Exchange',
  refund_only: 'Refund (no return)', cancel_request: 'Cancel + refund',
};
export const returnKindLabel = (v: unknown) => pick(KIND, v, 'Type unknown');

const OUTCOME: Record<string, string> = {
  refund: 'Refund', store_credit: 'Store credit',
  exchange: 'Exchange', replacement: 'Replacement',
};
export const returnOutcomeLabel = (v: unknown) =>
  pick(OUTCOME, v, 'Outcome unknown');

const STATUS: Record<string, string> = {
  requested: 'Requested', approved: 'Approved',
  in_transit: 'On its way back', received: 'Received',
  inspected: 'Inspected', completed: 'Completed',
  declined: 'Declined', cancelled: 'Cancelled',
};
export const returnStatusLabel = (v: unknown) =>
  pick(STATUS, v, 'Status unknown');

// Every case status gets a filter button, in flow order; labels are
// the same words the case cards print (returnStatusLabel).
export const RETURN_FILTERS: [string, string][] = [
  ['', 'All'], ['requested', 'Requested'], ['approved', 'Approved'],
  ['in_transit', 'On its way back'], ['received', 'Received'],
  ['inspected', 'Inspected'], ['completed', 'Completed'],
  ['declined', 'Declined'], ['cancelled', 'Cancelled'],
];

const METHOD: Record<string, string> = {
  provider: 'Provider refund', cod_payout: 'COD payout',
  bank: 'Bank transfer', wallet: 'Wallet',
  store_credit: 'Store credit', gift_card: 'Gift card', manual: 'Manual',
};
export const refundMethodLabel = (v: unknown) =>
  pick(METHOD, v, 'Method unknown');

const REFUND_STATUS: Record<string, string> = {
  pending: 'Pending', processing: 'Processing', paid: 'Paid',
  failed: 'Failed', cancelled: 'Cancelled',
};
export const refundStatusLabel = (v: unknown) =>
  pick(REFUND_STATUS, v, 'Status unknown');
