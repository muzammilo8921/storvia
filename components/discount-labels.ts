// dec31-next138: seller Discounts panel said "Live" for discounts
// checkout rejects — corrupt type printed as fixed money ("Rs 500
// off"), corrupt kind as order, NaN/-5/150% as the offer, corrupt
// scope/combine JSON, blank code, corrupt expiry beside "Expires —".
// Live KPI, share links and pause-all counted them too; Total uses
// was NaN and Discount given folded a corrupt sum in as 0.
// Display-only: stored values, evaluator, actions and saves unchanged.
import { discountScope, discountStatus, expiryLabel, isExpired,
  isExhausted, isScheduled, parseDiscountJson } from '@/lib/discounts';
import { currencySymbol, isValidCurrency } from '@/lib/countries';

const present = (v: unknown) => v !== undefined && v !== null && v !== '';
/** Mirror lib parseStrictNumber: finite number or plain numeric string. */
const strictNum = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && !(n === 0 && /[1-9]/.test(s)) ? n : null;
};
const badNum = (v: unknown) => {
  if (!present(v)) return false;
  const n = strictNum(v);
  return n === null || n < 0;
};
const badCount = (v: unknown) =>
  present(v) && (badNum(v) || !Number.isInteger(strictNum(v) as number));
const validCount = (v: unknown): number | null => {
  const n = strictNum(v);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
};
const strictDateOk = (v: unknown) => {
  if (!present(v)) return true;
  const d = v instanceof Date ? v
    : typeof v === 'string' && v.trim() ? new Date(v.trim()) : null;
  return !!d && Number.isFinite(d.getTime());
};
const KINDS = ['order', 'products', 'bxgy', 'shipping'];
const kindOf = (d: any) => present(d?.kind) ? String(d.kind) : 'order';
/** Scope/BXGY list fields: a present non-list becomes a never-match
 *  sentinel in the evaluator, so the discount can never apply. */
const badList = (o: any, keys: string[]) => !!o && keys.some(k =>
  o[k] !== undefined && !Array.isArray(o[k]) && typeof o[k] !== 'string');

function bxgyBad(d: any): boolean {
  const b = parseDiscountJson(d?.bxgy);
  if (!b) return true;
  if (badList(b, ['buyProductIds', 'buyCollectionIds',
    'getProductIds', 'getCollectionIds'])) return true;
  const badQty = (v: unknown) => v !== undefined &&
    (validCount(v) === null || (validCount(v) as number) < 1 ||
     (validCount(v) as number) > 99);
  if (badQty(b.buyQty) || badQty(b.getQty)) return true;
  if (b.getPercent !== undefined) {
    const gp = strictNum(b.getPercent);
    if (gp === null || gp <= 0 || gp > 100) return true;
  }
  if (b.getFixed !== undefined) {
    const gf = strictNum(b.getFixed);
    if (gf === null || gf <= 0) return true;
  }
  return false;
}

/** True when checkout can never apply this discount as stored
 *  (mirrors evaluateDiscountV2 fail-closed rules + writer bounds),
 *  so the panel must not call it Live. Paused is checked first. */
export function discountNeedsFix(d: any): boolean {
  if (!d || typeof d !== 'object') return true;
  const kind = kindOf(d);
  if (!KINDS.includes(kind)) return true;
  if (d.type !== 'percent' && d.type !== 'fixed') return true;
  if (d.method !== 'automatic' &&
      !(typeof d.code === 'string' && d.code.trim())) return true;
  if (kind === 'bxgy') { if (bxgyBad(d)) return true; }
  else {
    const v = strictNum(d.value);
    if (!present(d.value) || v === null || v <= 0) return true;
    if (d.type === 'percent' && v > 100) return true;
  }
  const scope = parseDiscountJson(d.scope);
  if (!scope || !parseDiscountJson(d.combine) ||
      !parseDiscountJson(d.bxgy)) return true;
  if (badList(scope, ['productIds', 'collectionIds',
    'excludeProductIds', 'emails', 'countries'])) return true;
  if (badNum(d.minOrder) || badNum(d.maxOrder) ||
      badCount(d.minQty) || badCount(d.usageLimit) ||
      badCount(d.perCustomerLimit)) return true;
  if (present(d.maxDiscount) &&
      (badNum(d.maxDiscount) || strictNum(d.maxDiscount) === 0)) return true;
  if (present(d.perCustomerLimit) &&
      strictNum(d.perCustomerLimit) === 0) return true;
  if (!strictDateOk(d.startsAt) || !strictDateOk(d.expiresAt)) return true;
  return false;
}

const isOn = (v: unknown) => v === true || v === 1 ||
  (typeof v === 'string' && ['true', '1'].includes(v.trim().toLowerCase()));

export function discountPanelLive(d: any, now = new Date()): boolean {
  return isOn(d?.active) && !discountNeedsFix(d) &&
    !isScheduled(d, now) && !isExpired(d, now) && !isExhausted(d);
}

export function discountPanelStatus(d: any, now = new Date()): string {
  if (!isOn(d?.active)) return 'Paused';
  if (discountNeedsFix(d)) return 'Needs fix';
  return discountStatus(d, now);
}

const fmtAmt = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const moneyLabel = (n: number, currency: unknown) =>
  typeof currency === 'string' && isValidCurrency(currency)
    ? `${currencySymbol(currency)} ${fmtAmt(n)}`
    : `${fmtAmt(n)} (currency unknown)`;

export function discountOfferPanelLabel(d: any, currency: unknown): string {
  const kind = kindOf(d);
  if (!KINDS.includes(kind) ||
      (d?.type !== 'percent' && d?.type !== 'fixed')) return 'Offer unknown';
  if (kind === 'bxgy') {
    if (bxgyBad(d)) return 'Offer unknown';
    const b = parseDiscountJson(d.bxgy) || {};
    const buy = validCount(b.buyQty) ?? 1;
    const get = validCount(b.getQty) ?? 1;
    if (b.getFixed !== undefined)
      return `Buy ${buy} get ${get} · ${moneyLabel(strictNum(b.getFixed) as number, currency)} off each`;
    const gp = strictNum(b.getPercent ?? d.value ?? 100);
    if (gp === null || gp <= 0 || gp > 100) return 'Offer unknown';
    return `Buy ${buy} get ${get}${gp >= 100 ? ' free' : ` ${fmtAmt(gp)}% off`}`;
  }
  const v = strictNum(d.value);
  if (!present(d.value) || v === null || v < 0 ||
      (d.type === 'percent' && v > 100)) return 'Offer unknown';
  const base = d.type === 'percent'
    ? `${fmtAmt(v)}% off` : `${moneyLabel(v, currency)} off`;
  if (kind === 'shipping')
    return d.type === 'percent' && v >= 100 ? 'Free shipping' : `${base} shipping`;
  if (kind === 'products') return `${base} (selected products)`;
  return base;
}

export function discountRulesPanelLabel(d: any, currency: unknown,
  fmtDate: (v: any) => string): string {
  const scopeObj = parseDiscountJson(d?.scope);
  const combineObj = parseDiscountJson(d?.combine);
  if (!scopeObj || !combineObj) return 'Rules unknown';
  const scope = discountScope(d);
  let unknown = false;
  const pieces: (string | null)[] = [
    d.method === 'automatic' ? 'Automatic' : null,
    (() => { if (!present(d.perCustomerLimit)) return null;
      const n = validCount(d.perCustomerLimit);
      if (n === null || n === 0) { unknown = true; return null; }
      return `max ${n} per customer`; })(),
    (() => { const k = ['product', 'order', 'shipping']
        .filter(x => combineObj[x] === true || combineObj[x] === 'true' ||
          combineObj[x] === 1 || combineObj[x] === '1');
      return k.length ? `combines with ${k.join('/')}` : null; })(),
    (() => { if (!present(d.startsAt)) return null;
      if (!strictDateOk(d.startsAt)) { unknown = true; return null; }
      return `from ${fmtDate(d.startsAt)}`; })(),
    (() => { if (!present(d.minQty)) return null;
      const n = validCount(d.minQty);
      if (n === null) { unknown = true; return null; }
      return n > 0 ? `min ${n} items` : null; })(),
    (() => { if (!present(d.maxDiscount)) return null;
      const n = strictNum(d.maxDiscount);
      if (n === null || n <= 0) { unknown = true; return null; }
      return `max ${moneyLabel(n, currency)} off`; })(),
    scope.firstOrderOnly ? 'first order only' : null,
    scope.excludeSale ? 'excludes sale items' : null,
  ];
  const out = pieces.filter(Boolean) as string[];
  if (unknown) out.push('some rules unknown');
  return out.join(' · ') || '—';
}

export function discountMinOrderPanelLabel(d: any, currency: unknown): string {
  if (!present(d?.minOrder)) return 'None';
  const n = strictNum(d.minOrder);
  if (n === null || n < 0) return 'Min unknown';
  return n > 0 ? moneyLabel(n, currency) : 'None';
}

export function discountUsagePanelLabel(d: any): string {
  const used = validCount(d?.usedCount);
  if (used === null) return 'Usage unknown';
  if (!present(d?.usageLimit)) return `${used} / ∞`;
  const limit = validCount(d.usageLimit);
  return limit === null ? 'Usage unknown' : `${used} / ${limit}`;
}

export function discountExpiryPanelLabel(d: any, now: Date,
  fmtDate: (v: any) => string): string {
  if (!present(d?.expiresAt)) return '—';
  if (!strictDateOk(d.expiresAt)) return 'Date unknown';
  return expiryLabel(d, now)
    .replace(/^\d{4}-\d{2}-\d{2}/, m => fmtDate(m));
}

export function discountDisplayCode(d: any): string {
  if (d?.method === 'automatic')
    return typeof d.title === 'string' && d.title.trim()
      ? d.title.trim() : 'Automatic';
  return typeof d?.code === 'string' && d.code.trim()
    ? d.code.trim() : 'Code missing';
}

/** KPI: known uses summed, corrupt counts named — never NaN. */
export function discountTotalUsesLabel(items: any[]): string {
  let total = 0, unknown = 0, known = 0;
  for (const d of Array.isArray(items) ? items : []) {
    const n = validCount(d?.usedCount);
    if (n === null) unknown++; else { known++; total += n; }
  }
  if (unknown && !known) return 'Unknown';
  return unknown ? `${total} (+${unknown} unknown)` : String(total);
}

/** KPI: a corrupt promo/shipping sum is Unknown, never folded to 0. */
export function discountGivenPanelLabel(revenue: any,
  currency: unknown): string {
  if (!revenue) return '—';
  const part = (v: unknown) => {
    if (v === null || v === undefined) return 0;
    const n = strictNum(v);
    return n !== null && n >= 0 ? n : null;
  };
  const promo = part(revenue._sum?.promoDiscount);
  const ship = part(revenue._sum?.shippingDiscount);
  if (promo === null || ship === null) return 'Unknown';
  return moneyLabel(promo + ship, currency);
}
