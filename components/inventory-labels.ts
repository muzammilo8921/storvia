// dec31-next135: seller Inventory labels lied — archived products
// (Products page: "in trash") and blank/unknown product status all
// read "(draft)"; a blank stock status defaulted to 'in' and any
// unknown status fell through to green "In stock" even at stock 0;
// transfer pills printed cap(status) raw (empty when blank); stock
// history turned a blank reason into "Other" and printed unknown
// reasons as fact. Display-only: stored values/saves unchanged.
// dec31-next137: Price / Value / Inventory-value KPI were bare
// numbers with no currency (next135 residual); a corrupt or negative
// price was clamped to a bare "0" (reads free / worthless) and one
// corrupt price turned the whole KPI into "NaN". Value also showed
// the all-locations total beside a picked location's stock.
import { currencySymbol, isValidCurrency } from '@/lib/countries';

const norm = (v: unknown): string =>
  typeof v === 'string' ? v.trim().toLowerCase() : '';

/** Note after the product title. Active needs none; archived is the
 *  Products page's trash, not a draft; anything else is unknown. */
export function productStatusNote(v: unknown): string {
  const s = norm(v);
  if (s === 'active') return '';
  if (s === 'draft') return '(draft)';
  if (s === 'archived') return '(in trash)';
  return '(status unknown)';
}

/** Badge from the stock number shown beside it (location stock when a
 *  location is picked), same rule as lib stockStatus: out at 0, low
 *  at/below threshold. A stored status code never overrides the
 *  number; it is only a fallback when stock itself is unreadable. */
export function stockBadge(stock: unknown, threshold: unknown,
  status?: unknown): [string, string] {
  const n = typeof stock === 'number' && Number.isFinite(stock) ? stock : null;
  if (n != null) {
    const th = typeof threshold === 'number' && Number.isFinite(threshold)
      ? Math.max(0, threshold) : 0;
    if (n <= 0) return ['Out', '#dc2626'];
    if (n <= th) return ['Low', '#d97706'];
    return ['In stock', '#16a34a'];
  }
  const s = norm(status);
  if (s === 'out') return ['Out', '#dc2626'];
  if (s === 'low') return ['Low', '#d97706'];
  if (s === 'in') return ['In stock', '#16a34a'];
  return ['Stock unknown', '#5b6472'];
}

const TRANSFER: Record<string, string> = {
  draft: 'Draft', in_transit: 'In transit',
  partially_received: 'Partially received', transferred: 'Received',
  cancelled: 'Cancelled',
};
export function transferStatusLabel(v: unknown): string {
  return TRANSFER[norm(v)] || 'Status unknown';
}

// Selectable reasons (bulk save) + system movement reasons (history).
export const INVENTORY_REASONS = ['count', 'correction', 'received',
  'damaged', 'quality_control', 'safety_stock', 'promotion',
  'theft_loss', 'return_restock', 'other'];
const REASON: Record<string, string> = {
  count: 'Count', correction: 'Correction', received: 'Received',
  damaged: 'Damaged', quality_control: 'Quality control',
  safety_stock: 'Safety stock', promotion: 'Promotion',
  theft_loss: 'Theft / loss', return_restock: 'Return restocked',
  other: 'Other', order: 'Order', order_cancel: 'Order cancelled',
  transfer_out: 'Transfer out', transfer_in: 'Transfer in',
  transfer_cancel: 'Transfer cancelled', import: 'Imported',
  reconcile: 'Reconciled',
};
export function movementReasonLabel(v: unknown): string {
  return REASON[norm(v)] || 'Reason unknown';
}

/** Money on Inventory: store currency always shown; a corrupt,
 *  negative or non-number amount is unknown, never "0"; a corrupt
 *  currency is named unknown, never a guessed unit. */
const validAmount = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const fmtAmount = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
export function inventoryAmountLabel(amount: unknown, currency: unknown,
  unknown = 'Amount unknown'): string {
  const n = validAmount(amount);
  if (n == null) return unknown;
  return typeof currency === 'string' && isValidCurrency(currency)
    ? `${currencySymbol(currency)} ${fmtAmount(n)}`
    : `${fmtAmount(n)} (currency unknown)`;
}
export const inventoryPriceLabel = (price: unknown, currency: unknown) =>
  inventoryAmountLabel(price, currency, 'Price unknown');

/** Value of the stock number shown beside it (location stock when a
 *  location is picked). Zero stock is worth zero even if the price
 *  is corrupt; unreadable stock or price is Value unknown. */
export function inventoryValueLabel(price: unknown, stock: unknown,
  currency: unknown): string {
  const s = validAmount(stock);
  if (s == null) return 'Value unknown';
  if (s === 0) return inventoryAmountLabel(0, currency, 'Value unknown');
  const p = validAmount(price);
  if (p == null) return 'Value unknown';
  return inventoryAmountLabel(p * s, currency, 'Value unknown');
}

/** KPI total: known rows summed in the store currency, rows whose
 *  value cannot be known counted, never folded in as 0 or NaN. */
export function inventoryKpiValueLabel(
  rows: { price?: unknown; stock?: unknown }[], currency: unknown): string {
  let total = 0; let unknown = 0; let known = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const s = validAmount(r?.stock);
    if (s == null) { unknown++; continue; }
    if (s === 0) { known++; continue; }
    const p = validAmount(r?.price);
    if (p == null) { unknown++; continue; }
    known++; total += p * s;
  }
  if (unknown && !known) return 'Value unknown';
  const base = inventoryAmountLabel(total, currency, 'Value unknown');
  return unknown ? `${base} (+${unknown} unknown)` : base;
}
