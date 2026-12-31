// Gift card helpers (agent 75). Single source of truth for gift-card status
// and redemption maths so the storefront balance-check endpoint, the
// dashboard, and checkout agree exactly. Checkout still re-validates and
// decrements balance inside its transaction (conditional updateMany), so a
// preview here never spends anything.
import { randomInt } from 'node:crypto';
import { expiryInstant } from './discounts';
import { isOnValue, parseStrictDate, parseStrictNumber } from './validation';
import { currencyCodeOf } from './countries';

export type GiftCardLike = {
  code: string; balance: number; initial: number;
  active: boolean; expiresAt: Date | string | null;
};

export const normalizeGiftCode = (c: unknown) =>
  String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Canonical currency code of a card/settings value ('' = legacy base). */
export function giftCurrencyCode(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v !== 'string') return '�'; // corrupt type: matches nothing
  const raw = v.trim();
  if (!raw) return '';
  if (/^rs\.?$/i.test(raw)) return 'PKR';
  return currencyCodeOf(raw);
}

/**
 * dec29-next74: a card balance is denominated in card.currency — store
 * credit is issued in the ORDER (market) currency — but checkout treated
 * every balance as store-base currency and multiplied by the market
 * rate: a Rs28,000 store-credit card spent as $28,000 in a USD-base
 * store's USD market, and vice versa lost 99.6% the other way. Spend
 * plan, fail-closed:
 *  - empty/base currency: convert by the market rate (legacy behaviour);
 *  - market currency: spend 1:1 in that market, debit balance units;
 *  - any other currency: not spendable here (uniform invalid at the
 *    caller) — never repriced by a rate that does not apply to it.
 * `debit` is always in card-balance units; `giftMinor` in market minor.
 */
export function planGiftSpend(
  card: { balance: unknown; currency?: unknown },
  opts: { baseCurrency: unknown; marketCurrency: unknown; exchangeRate: unknown; exponent: number; totalMinor: number },
): { ok: true; giftMinor: number; debit: number; remainingBalance: number; balanceMinor: number } | { ok: false } {
  const balance = parseStrictNumber(card?.balance);
  if (balance == null || !(balance > 0)) return { ok: false };
  const totalMinor = Math.max(0, Math.floor(parseStrictNumber(opts.totalMinor) ?? 0));
  const exp = Number.isInteger(opts.exponent) && opts.exponent >= 0 && opts.exponent <= 3 ? opts.exponent : 2;
  const cardCur = giftCurrencyCode(card.currency);
  const baseCur = giftCurrencyCode(opts.baseCurrency) || 'PKR';
  const marketCur = giftCurrencyCode(opts.marketCurrency);
  let balanceMinor: number;
  if (!cardCur || cardCur === baseCur) {
    const rate = parseStrictNumber(opts.exchangeRate);
    const r = rate != null && rate > 0 ? rate : 1; // mirror toMarketMinor
    balanceMinor = Math.round(balance * r * 10 ** exp);
  } else if (cardCur === marketCur) {
    balanceMinor = Math.round(balance * 10 ** exp);
  } else return { ok: false };
  const giftMinor = Math.min(balanceMinor, totalMinor);
  const debit = round2(Math.min(balance, balanceMinor > 0 ? balance * giftMinor / balanceMinor : 0));
  return { ok: true, giftMinor, debit, remainingBalance: round2(balance - debit), balanceMinor };
}

export type GiftCardStatus = 'active' | 'inactive' | 'expired' | 'empty';

export function giftCardStatus(card: GiftCardLike, now = new Date()): GiftCardStatus {
  // next52 fail-closed: active:"false" is truthy (spendable disabled
  // card), a corrupt/wrong-type expiresAt never compared < now (eternal
  // card), balance:[500]/"0x1f4" coerced spendable. Only on-values are
  // active; a present expiry must parse strict or the card is expired;
  // balance must be a plain finite number.
  if (!isOnValue(card.active)) return 'inactive';
  if (card.expiresAt != null && card.expiresAt !== '') {
    const at = parseStrictDate(card.expiresAt);
    if (!at) return 'expired';
    // Date-only expiry (dashboard picker, UTC midnight) means valid through
    // that day — same rule as discounts (expiryInstant), not dead at 00:01.
    if (expiryInstant(at) < now) return 'expired';
  }
  const balance = parseStrictNumber(card.balance);
  if (balance == null || !(balance > 0)) return 'empty';
  return 'active';
}

export type GiftCardEval =
  | { ok: true; status: 'active'; balance: number; applied: number; remainingBalance: number; message: string }
  | { ok: false; status: GiftCardStatus | 'not_found'; balance: 0; applied: 0; remainingBalance: 0; message: string };

/**
 * Validate a card WITHOUT spending it. `total` (optional) is the amount due;
 * `applied` is what checkout would take from the card, capped at both the
 * balance and the total, mirroring checkout's giftUsed calculation.
 */
export function evaluateGiftCard(
  card: GiftCardLike | null | undefined,
  total?: number,
  now = new Date(),
): GiftCardEval {
  const fail = (status: GiftCardEval['status'], message: string): GiftCardEval =>
    ({ ok: false, status, balance: 0, applied: 0, remainingBalance: 0, message });
  if (!card) return fail('not_found', 'Gift card is not valid.');
  const status = giftCardStatus(card, now);
  if (status === 'inactive') return fail(status, 'This gift card is no longer active.');
  if (status === 'expired') return fail(status, 'This gift card has expired.');
  if (status === 'empty') return fail(status, 'This gift card has no balance left.');
  const balance = round2(parseStrictNumber(card.balance) ?? 0);
  // Corrupt total ([300]/NaN) applied NaN; strict-parse, else due 0.
  const due = total == null ? balance : Math.max(0, parseStrictNumber(total) ?? 0);
  const applied = round2(Math.min(balance, due));
  return {
    ok: true, status, balance, applied,
    remainingBalance: round2(balance - applied),
    message: applied > 0 ? `Gift card applied: ${applied}.` : 'Gift card is valid.',
  };
}

/** Unambiguous alphabet (no 0/O/1/I) grouped as GIFT-XXXX-XXXX-XXXX. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateGiftCode(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `GIFT-${group()}-${group()}-${group()}`;
}

/** Dashboard aggregates: outstanding liability is active, unexpired balance. */
export function giftCardSummary(cards: GiftCardLike[], now = new Date()) {
  let outstanding = 0, issued = 0, redeemed = 0, active = 0;
  for (const c of cards) {
    const initial = Math.max(0, parseStrictNumber(c.initial) ?? 0);
    const balance = Math.max(0, parseStrictNumber(c.balance) ?? 0);
    issued += initial;
    redeemed += Math.max(0, initial - balance);
    if (giftCardStatus(c, now) === 'active') { active++; outstanding += balance; }
  }
  return {
    total: cards.length, active,
    outstanding: round2(outstanding), issued: round2(issued), redeemed: round2(redeemed),
  };
}

/** Masked code for lists: bearer secret, show last 4 only. */
export const maskGiftCode = (code: string) => `••${String(code || '').slice(-4)}`;
export type GiftLedgerEntry = { delta: number; balanceAfter: number; reason: string; note?: string; orderId?: string | null; createdAt?: Date | string };
/** Verify a ledger chain ends at the card balance (audit helper). */
export function ledgerMatchesBalance(entries: GiftLedgerEntry[], balance: number): boolean {
  if (!entries.length) return true;
  const sorted = [...entries].sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
  return Math.abs(sorted[sorted.length - 1].balanceAfter - round2(balance)) < 0.005;
}
/**
 * Apply several gift cards to an amount due, in order. Pure preview of what
 * checkout does transactionally; each card capped at remaining due.
 */
export function evaluateGiftCards(cards: (GiftCardLike & { id?: string })[], totalDue: number, now = new Date()) {
  let remaining = Math.max(0, totalDue);
  const applied = cards.map(card => {
    const ev = evaluateGiftCard(card, remaining, now);
    if (ev.ok) remaining = round2(remaining - ev.applied);
    return { card, ...ev };
  });
  return { applied, totalApplied: round2(Math.max(0, totalDue) - remaining), remainingDue: remaining };
}
