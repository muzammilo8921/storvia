// dec31-next136 adaa: seller Gift cards printed every amount as a bare
// number with no currency, and the KPI cards summed cards of DIFFERENT
// currencies into one meaningless total (a $50 store-credit card plus a
// Rs 5,000 card read "5050"). Ledger reasons printed raw lowercase codes
// ("cancel restore"), blank reasons were an empty cell, unknown codes
// printed as fact, and a deleted/blank card masked as "••".
// Display-only: stored values, edit fields and saves are unchanged.
import { currencySymbol } from '@/lib/countries';

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const fmt = (n: number) =>
  Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** Effective currency token for a card: its own, else the store's.
 *  '' = corrupt/unknown currency (never guess a unit for money). */
export function giftCurrencyToken(cardCurrency: unknown, storeCurrency: unknown): string {
  const pick = (v: unknown): string | null => {
    if (v == null || v === '') return '';
    if (typeof v !== 'string') return null;
    const raw = v.trim();
    if (!raw) return '';
    if (/^rs\.?$/i.test(raw)) return 'PKR';
    if (/^[A-Za-z]{3}$/.test(raw)) return raw.toUpperCase();
    return null;
  };
  const card = pick(cardCurrency);
  if (card === null) return '';
  if (card) return card;
  return pick(storeCurrency) || '';
}

export function giftAmountLabel(amount: unknown, cardCurrency: unknown, storeCurrency: unknown): string {
  const n = num(amount);
  if (n == null) return 'Amount unknown';
  const cur = giftCurrencyToken(cardCurrency, storeCurrency);
  const sign = n < 0 ? '-' : '';
  return cur ? `${sign}${currencySymbol(cur)} ${fmt(n)}`
    : `${sign}${fmt(n)} (currency unknown)`;
}

export function signedGiftAmountLabel(delta: unknown, cardCurrency: unknown, storeCurrency: unknown): string {
  const n = num(delta);
  if (n == null) return 'Amount unknown';
  if (n === 0) return `${giftAmountLabel(0, cardCurrency, storeCurrency)} (no change)`;
  return (n > 0 ? '+' : '') + giftAmountLabel(n, cardCurrency, storeCurrency);
}

const REASONS: Record<string, string> = {
  issue: 'Issued',
  redeem: 'Redeemed',
  adjust: 'Adjusted by seller',
  cancel_restore: 'Restored (order cancelled)',
  reactivate: 'Re-debited (order restored)',
};
export function giftReasonLabel(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) return 'Reason unknown';
  return REASONS[v.trim().toLowerCase()] || 'Reason unknown';
}

export const giftCodeLabel = (code: unknown): string =>
  typeof code === 'string' && code.trim() ? `••${code.trim().slice(-4)}` : 'Code unknown';

export type GiftCardDisplayInput = {
  balance?: unknown; initial?: unknown; currency?: unknown;
  status?: unknown;
};

/** KPI totals grouped by currency — never summed across currencies. */
export function giftKpiLabels(cards: GiftCardDisplayInput[], storeCurrency: unknown) {
  const groups = new Map<string, { outstanding: number; issued: number; redeemed: number }>();
  let active = 0;
  for (const c of Array.isArray(cards) ? cards : []) {
    const cur = giftCurrencyToken(c?.currency, storeCurrency);
    const g = groups.get(cur) || { outstanding: 0, issued: 0, redeemed: 0 };
    const initial = Math.max(0, num(c?.initial) ?? 0);
    const balance = Math.max(0, num(c?.balance) ?? 0);
    g.issued += initial;
    g.redeemed += Math.max(0, initial - balance);
    if (c?.status === 'active') { active++; g.outstanding += balance; }
    groups.set(cur, g);
  }
  if (!groups.size) groups.set(giftCurrencyToken('', storeCurrency),
    { outstanding: 0, issued: 0, redeemed: 0 });
  const join = (k: 'outstanding' | 'issued' | 'redeemed') =>
    [...groups.entries()].map(([cur, g]) => giftAmountLabel(
      Math.round(g[k] * 100) / 100, cur || '�', storeCurrency)).join(' · ');
  return {
    outstanding: join('outstanding'), issued: join('issued'),
    redeemed: join('redeemed'), active,
    total: Array.isArray(cards) ? cards.length : 0,
  };
}

/** Ledger card cell: a deleted card is not "••". */
export const giftLedgerCardLabel = (card: unknown): string =>
  card && typeof card === 'object' ? giftCodeLabel((card as any).code) : 'Card deleted';
/** Ledger currency: deleted card's unit is unknown, not the store's. */
export const giftLedgerCurrency = (card: unknown): unknown =>
  card && typeof card === 'object' ? (card as any).currency : '�';
