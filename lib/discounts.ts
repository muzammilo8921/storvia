import {canonicalCountryCode} from './countries';
import {parseStrictNumber,parseStrictDate,isOnValue} from './validation';
import {canonicalEmailIdentity} from './email-identity';
// Discount / coupon helpers (agent 38). Single source of truth for coupon
// evaluation so checkout and the storefront preview endpoint agree exactly.
export type DiscountLike = {
  code: string | null; type: string; value: number; minOrder: number;
  usageLimit: number | null; usedCount: number; active: boolean;
  expiresAt: Date | string | null;
  // Parity fields (already in Prisma): schedule, quantity floor, amount cap,
  // automatic method; firstOrderOnly/excludeSale live in the scope JSON.
  startsAt?: Date | string | null; minQty?: number | null;
  maxDiscount?: number | null; method?: string | null; title?: string | null;
  scope?: string | Record<string, unknown> | null;
};
export type DiscountScope = { firstOrderOnly: boolean; excludeSale: boolean };
/** Parse a stored JSON-object column; null = corrupt/non-object.
 *  Corrupt scope/bxgy/combine must never read as {} — {} widens a
 *  product/email/country-scoped discount to everyone/everything. */
export const parseDiscountJson = (v: unknown): Record<string, any> | null => {
  if (v == null || v === '') return {};
  if (typeof v === 'object') return Array.isArray(v) ? null : v as Record<string, any>;
  if (typeof v !== 'string' || !v.trim()) return {};
  try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; }
  catch { return null; }
};
// Field-level wrong types (next48): combine/perItem "false" read as
// !!true widened stacking / multiplied a fixed discount per item;
// firstOrderOnly/excludeSale corrupt values dropped the restriction.
// "true"/1 on, "false"/0 off; other present values take the restrictive
// side for that flag. Absent = off (legacy).
const trueish = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1';
// Active flag only (next51): active:" FALSE "/"off" saved the discount
// LIVE. Off is the safe side here; scope flags above keep exact
// semantics because broadening "off" there lifts a restriction.
const offish = (v: unknown) => v === false || v === 0
  || (typeof v === 'string' && ['false','0','off','no'].includes(v.trim().toLowerCase()));
const falsish = (v: unknown) => v === false || v === 'false' || v === 0 || v === '0';
// next53: evaluator itself failed open on corrupt rows (writer fixed
// next51): active:"false" truthy-live, startsAt:true/garbage epoch/Invalid
// never future, expiresAt:garbage never < now, usageLimit:'x'/minOrder:[x]
// NaN comparisons false = unlimited/no-minimum, value:[100]/'0x64'
// manufactured, maxDiscount:[] dropped the cap. Present-corrupt fails
// closed; absent/null keeps legacy meaning.
const present = (v: unknown) => v !== undefined && v !== null && v !== '';
const badNum = (v: unknown) => { const n = present(v) ? parseStrictNumber(v) : 0; return n === null || n < 0; }; // dec29-next59: maxDiscount:-5 dropped the cap, minOrder/minQty negative lifted
// dec29-next61: count fields are integers at the writer; a fractional
// limit compared raw grants the ceil extra use (usageLimit:1.5 = 2 uses)
// and buyQty:1.5 floored to buy-1. Present-fractional count = corrupt.
const badCount = (v: unknown) => present(v) && (badNum(v) || !Number.isInteger(parseStrictNumber(v) as number));
const numOf = (v: unknown) => parseStrictNumber(v) ?? 0;
const permissiveFlag = (v: unknown) => trueish(v);
const restrictiveFlag = (v: unknown) => v === undefined ? false : !falsish(v);
/** Flags stored in Discount.scope JSON ({firstOrderOnly, excludeSaleItems}). */
export function discountScope(d: Pick<DiscountLike, 'scope'> | null | undefined): DiscountScope {
  const o = parseDiscountJson(d?.scope);
  // Corrupt scope: most-restrictive flags (evaluators hard-fail too).
  if (!o) return { firstOrderOnly: true, excludeSale: true };
  return { firstOrderOnly: restrictiveFlag(o.firstOrderOnly),
    excludeSale: restrictiveFlag(o.excludeSaleItems ?? o.excludeSale) };
}
/** Merge the two flags into an existing scope JSON, preserving other keys. */
export function withDiscountScope(scope: unknown, flags: Partial<DiscountScope>): string {
  const parsed = parseDiscountJson(scope);
  if (!parsed) throw new Error('Discount scope data is corrupted. Contact support before saving.');
  const o: any = { ...parsed };
  if ('firstOrderOnly' in flags) o.firstOrderOnly = !!flags.firstOrderOnly;
  if ('excludeSale' in flags) o.excludeSaleItems = !!flags.excludeSale;
  return JSON.stringify(o);
}
export const normalizeCode = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');

/** Amount taken off `subtotal`; never negative, never more than the subtotal. */
export function discountAmount(d: Pick<DiscountLike, 'type' | 'value' | 'maxDiscount'>, subtotal: number): number {
  const base = Math.max(0, numOf(subtotal));
  if (badNum(d.value) || badNum(d.maxDiscount)) return 0;
  const value = numOf(d.value);
  let raw = d.type === 'percent'
    ? base * Math.min(100, Math.max(0, value)) / 100
    : Math.min(Math.max(0, value), base);
  const capN = parseStrictNumber(d.maxDiscount);
  if (capN !== null && capN > 0) raw = Math.min(raw, capN);
  return Math.round(Math.min(raw, base) * 100) / 100;
}

/** Subtotal the discount may touch: sale lines (compareAt > price) drop out
 *  when excludeSale is on; otherwise the whole subtotal. */
export function eligibleSubtotal(lines: { price: number; quantity: number; compareAt?: number | null }[], excludeSale: boolean): number {
  return Math.round(lines.reduce((a, l) =>
    a + (excludeSale && l.compareAt != null && l.compareAt > l.price ? 0 : l.price * l.quantity), 0) * 100) / 100;
}

export type DiscountEval =
  | { ok: true; amount: number; message: string }
  | { ok: false; amount: 0; reason: 'not_found' | 'inactive' | 'not_started' | 'expired' | 'min_order' | 'min_qty' | 'usage_limit' | 'first_order' | 'no_eligible'; message: string; minOrder?: number; minQty?: number };
export type DiscountEvalCtx = {
  quantity?: number;               // total cart quantity (minQty)
  eligibleSubtotal?: number;       // after excludeSale filtering
  isFirstOrder?: boolean;          // undefined = unknown yet (preview w/o email)
};

/**
 * Effective expiry instant. The dashboard uses a date-only picker, stored as
 * UTC midnight — merchants mean "valid through that day", so a midnight
 * expiry is extended to end-of-day instead of dying at 00:01 on its last
 * day (improve100 r1-026). Timestamps with a real time are honoured as-is.
 */
export function expiryInstant(expiresAt: Date | string): Date {
  const d = new Date(expiresAt);
  if (!isNaN(d.getTime()) && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0)
    return new Date(d.getTime() + 24 * 60 * 60 * 1000 - 1);
  return d;
}

/** Validate a coupon against a subtotal WITHOUT consuming a use. */
export function evaluateDiscount(d: DiscountLike | null | undefined, subtotal: number, now = new Date(), ctx: DiscountEvalCtx = {}): DiscountEval {
  if (!d) return { ok: false, amount: 0, reason: 'not_found', message: 'Discount code is not valid.' };
  if (!isOnValue(d.active)) return { ok: false, amount: 0, reason: 'inactive', message: 'This discount code is no longer active.' };
  // Corrupt type read as fixed money (value 10 = Rs 10, not 10%): fail closed.
  if (d.type !== 'percent' && d.type !== 'fixed')
    return { ok: false, amount: 0, reason: 'no_eligible', message: 'This discount code is not valid.' };
  if (badNum(d.value) || badNum(d.maxDiscount) || badNum(d.minOrder) || badCount(d.minQty) || badCount(d.usageLimit))
    return { ok: false, amount: 0, reason: 'no_eligible', message: 'This discount code is not valid.' };
  if (isScheduled(d, now)) return { ok: false, amount: 0, reason: 'not_started', message: 'This discount has not started yet.' };
  if (isExpired(d, now)) return { ok: false, amount: 0, reason: 'expired', message: 'This discount code has expired.' };
  if (isExhausted(d)) return { ok: false, amount: 0, reason: 'usage_limit', message: 'This discount code has reached its usage limit.' };
  if (numOf(subtotal) < numOf(d.minOrder)) return { ok: false, amount: 0, reason: 'min_order', minOrder: numOf(d.minOrder), message: `This code needs a minimum order of ${numOf(d.minOrder)}.` };
  if (d.minQty != null && numOf(d.minQty) > 0 && ctx.quantity != null && ctx.quantity < numOf(d.minQty))
    return { ok: false, amount: 0, reason: 'min_qty', minQty: d.minQty, message: `This discount needs at least ${d.minQty} item${d.minQty === 1 ? '' : 's'} in the cart.` };
  if (!parseDiscountJson(d.scope))
    return { ok: false, amount: 0, reason: 'no_eligible', message: 'This discount code is not valid.' };
  const scope = discountScope(d);
  // Fail closed on unknown identity: undefined must not read as "first
  // order" (preview without email/phone promised identity-bound codes).
  if (scope.firstOrderOnly && ctx.isFirstOrder !== true)
    return { ok: false, amount: 0, reason: 'first_order', message: ctx.isFirstOrder === false ? 'This discount is for first orders only.' : 'Enter your email or mobile number to check this code.' };
  const eligible = ctx.eligibleSubtotal != null ? Math.min(ctx.eligibleSubtotal, subtotal) : subtotal;
  if (scope.excludeSale && eligible <= 0)
    return { ok: false, amount: 0, reason: 'no_eligible', message: 'This discount does not apply to sale items.' };
  const amount = discountAmount(d, eligible);
  if (amount <= 0) return { ok: false, amount: 0, reason: 'no_eligible', message: 'This discount does not apply to these items.' };
  return { ok: true, amount, message: d.type === 'percent' ? `${d.value}% off applied.` : `${amount} off applied.` };
}

/** Best eligible automatic discount (method='automatic'), or null. */
export function bestAutomatic<T extends DiscountLike>(list: T[], subtotal: number, now = new Date(),
  ctxFor: (d: T) => DiscountEvalCtx = () => ({})): { discount: T; amount: number } | null {
  let best: { discount: T; amount: number } | null = null;
  for (const d of list) {
    if (d.method !== 'automatic') continue;
    const ev = evaluateDiscount(d, subtotal, now, ctxFor(d));
    if (ev.ok && (!best || ev.amount > best.amount)) best = { discount: d, amount: ev.amount };
  }
  return best;
}

/** Shareable auto-apply link path, e.g. /s/my-store/discount/WELCOME10 */
export const discountSharePath = (slug: string, code: string) =>
  `/s/${slug}/discount/${encodeURIComponent(normalizeCode(code))}`;

export const isScheduled = (d: Pick<DiscountLike, 'startsAt'>, now = new Date()) => {
  if (!present(d.startsAt)) return false;
  const at = parseStrictDate(d.startsAt);
  return !at || at > now; // corrupt schedule = not started, never epoch-live
};
export const isExpired = (d: Pick<DiscountLike, 'expiresAt'>, now = new Date()) => {
  if (!present(d.expiresAt)) return false;
  const at = parseStrictDate(d.expiresAt);
  return !at || expiryInstant(at) < now; // corrupt expiry = expired, not eternal
};
export const isExhausted = (d: Pick<DiscountLike, 'usageLimit' | 'usedCount'>) => {
  if (!present(d.usageLimit)) return false;
  const limit = parseStrictNumber(d.usageLimit), used = parseStrictNumber(d.usedCount);
  return limit === null || used === null || limit < 0 || used < 0 || !Number.isInteger(limit) || !Number.isInteger(used) || used >= limit; // dec29-next59 negative + dec29-next61 fractional limit grants ceil extra use
};

/** Human label e.g. "10% off", "Rs 500 off". */
export const discountLabel = (d: Pick<DiscountLike, 'type' | 'value'>, currency = '') =>
  d.type === 'percent' ? `${d.value}% off` : `${currency ? currency + ' ' : ''}${d.value} off`;

/** Random coupon code like SAVE-7K2QX9AB (unambiguous alphabet). */
export function generateCode(prefix = 'SAVE'): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  // 8 chars (~39.6 bits; 6 was ~29.7 — guessable against a storefront
  // discount check) with rejection sampling: b % 31 biased the first
  // 8 letters. Existing codes are untouched; only new ones lengthen.
  const limit = 256 - (256 % alphabet.length);
  let s = '';
  while (s.length < 8) {
    const buf = new Uint8Array(16);
    (globalThis.crypto ?? require('node:crypto').webcrypto).getRandomValues(buf);
    for (const b of buf) { if (b < limit && s.length < 8) s += alphabet[b % alphabet.length]; }
  }
  return `${normalizeCode(prefix) || 'SAVE'}-${s}`;
}

/** Whole calendar days (UTC dates) until expiry: 0 = expires today, negative = past. */
export function daysUntilExpiry(d: Pick<DiscountLike, 'expiresAt'>, now = new Date()): number | null {
  if (!present(d.expiresAt)) return null;
  const e = parseStrictDate(d.expiresAt);
  if (!e) return null;
  const day = (x: Date) => Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  return Math.round((day(e) - day(now)) / 86400000);
}

/**
 * Dashboard status with urgency, so a code dying tomorrow or with one use
 * left doesn't read the same as a healthy "Live" code (improve100 r4-026).
 */
export function discountStatus(d: DiscountLike & {startsAt?:Date|string|null;method?:string}, now = new Date()): string {
  if (!isOnValue(d.active)) return 'Paused';
  if (isScheduled(d, now)) { const at = parseStrictDate(d.startsAt); return at ? `Scheduled · starts ${at.toISOString().slice(0, 10)}` : 'Scheduled'; }
  if (isExpired(d, now)) return 'Expired';
  if (isExhausted(d)) return 'Used up';
  const notes: string[] = [];
  const days = daysUntilExpiry(d, now);
  if (days != null && days <= 7) notes.push(days <= 0 ? 'expires today' : `expires in ${days} day${days === 1 ? '' : 's'}`);
  if (present(d.usageLimit) && !badNum(d.usageLimit) && !badNum(d.usedCount)) {
    const left = numOf(d.usageLimit) - numOf(d.usedCount);
    if (left <= 3) notes.push(`${left} use${left === 1 ? '' : 's'} left`);
  }
  return notes.length ? `Live · ${notes.join(' · ')}` : 'Live';
}

/** "2026-12-25 · in 3 days" / "2026-12-25 · today" / "—" for table display. */
export function expiryLabel(d: Pick<DiscountLike, 'expiresAt'>, now = new Date()): string {
  if (!present(d.expiresAt)) return '—';
  const parsed = parseStrictDate(d.expiresAt);
  if (!parsed) return '—';
  const iso = parsed.toISOString().slice(0, 10);
  const days = daysUntilExpiry(d, now);
  if (days == null) return iso;
  if (days < 0) return `${iso} · ${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return `${iso} · today`;
  if (days === 1) return `${iso} · tomorrow`;
  return `${iso} · in ${days} days`;
}

// ---------------------------------------------------------------------------
// Discount engine v2 (discounts-depth): automatic + code, order / products /
// BXGY(BOGO) / free-shipping kinds, per-customer limits, combine rules.
// Pure functions — preview API and checkout share them so amounts agree.
// Money is store-currency major units, rounded to 2dp at each discount.
// ---------------------------------------------------------------------------
export type DiscountKind = 'order' | 'products' | 'bxgy' | 'shipping';
export type DiscountClass = 'product' | 'order' | 'shipping';
export type CartLine = { productId: string; collectionId?: string | null; price: number; quantity: number; compareAt?: number | null ; kind?: string };
export type DiscountDef = Omit<DiscountLike,'code'> & {
  id?: string; code: string | null; title?: string; method?: string; kind?: string;
  startsAt?: Date | string | null; minQty?: number | null; maxOrder?: number | null;
  maxDiscount?: number | null; perCustomerLimit?: number | null;
  scope?: string | any; bxgy?: string | any; combine?: string | any;
};
export type DiscountCtxV2 = {
  email?: string; phone?: string; country?: string;
  /** prior redemptions by THIS customer per discount id (per-customer limit) */
  customerUses?: Record<string, number>;
  /** true when customer has no prior (non-cancelled) order in this store */
  firstOrder?: boolean; isFirstOrder?: boolean;
  now?: Date;
};
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const parseObj = (v: any): any => parseDiscountJson(v) ?? {};
const idList = (v: any): string[] => Array.isArray(v) ? v.map(String).filter(Boolean) : String(v || '').split(',').map(s => s.trim()).filter(Boolean);
// Stored scope list present-but-corrupt (null/object/number/bool) read
// as [] = unrestricted. Sentinel never matches a product/email/country.
const scopeList = (v: any): string[] => v === undefined ? []
  : Array.isArray(v) || typeof v === 'string' ? idList(v) : ['\u0000corrupt'];
export const discountKind = (d: DiscountDef): DiscountKind =>
  (['order', 'products', 'bxgy', 'shipping'].includes(d.kind || '') ? d.kind : 'order') as DiscountKind;
export const discountClass = (d: DiscountDef): DiscountClass => {
  const k = discountKind(d); return k === 'shipping' ? 'shipping' : k === 'order' ? 'order' : 'product';
};
export const combineRules = (d: DiscountDef) => { const c = parseObj(d.combine);
  return { product: permissiveFlag(c.product), order: permissiveFlag(c.order), shipping: permissiveFlag(c.shipping) }; };
/** Shopify rule: a pair combines only when BOTH opt in to each other's class. */
export const canCombine = (a: DiscountDef, b: DiscountDef) =>
  combineRules(a)[discountClass(b)] && combineRules(b)[discountClass(a)];
export const discountTitle = (d: DiscountDef) => (d.title || '').trim() || d.code || 'Automatic discount';

function scopeOf(d: DiscountDef) {
  const s = parseObj(d.scope);
  return {
    productIds: scopeList(s.productIds), collectionIds: scopeList(s.collectionIds),
    excludeProductIds: scopeList(s.excludeProductIds), excludeSaleItems: restrictiveFlag(s.excludeSaleItems ?? s.excludeSale),
    perItem: permissiveFlag(s.perItem), emails: scopeList(s.emails).map(e => e.trim().toLowerCase().replace(/\.+$/, '')), // a@gmail.com. / *@gmail.com. = same mailbox/domain
    firstOrderOnly: restrictiveFlag(s.firstOrderOnly),
    // Name/alias -> ISO canonical. Unknown tokens are kept (uppercased),
    // never dropped: dropping all of them would widen the scope to every
    // country. Kept unknowns simply never match a canonical destination.
    countries: [...new Set(scopeList(s.countries).map(c => canonicalCountryCode(c) || c.toUpperCase()))],
  };
}
const inScope = (line: CartLine, productIds: string[], collectionIds: string[]) =>
  (!productIds.length && !collectionIds.length) || productIds.includes(line.productId) ||
  (!!line.collectionId && collectionIds.includes(line.collectionId));

export type DiscountEvalV2 =
  | { ok: true; amount: number; shippingAmount: number; allocations: { productId: string; amount: number; lineIndex?: number }[]; message: string }
  | { ok: false; amount: 0; shippingAmount: 0; allocations: []; reason: string; message: string; minOrder?: number; minBase?: number; minQty?: number; maxOrder?: number };

/**
 * Evaluate one discount against cart lines. `remaining` (optional) is the
 * merchandise total still undiscounted — order-kind % applies to it, so
 * stacked discounts never discount the same money twice. `lineRemaining`
 * (dec30-next87) is that remainder PER LINE: a scoped discount's base was
 * min(eligibleSubtotal, totalRemaining), and total remaining includes
 * ineligible filler lines, so a second discount on the same eligible
 * lines re-discounted already-discounted money up to their full value
 * and ate the filler lines' price (50% + scoped 100% on a Rs100 line
 * beside a Rs100 filler took Rs150). Scoped/product/BXGY bases now use
 * the eligible lines' own remaining value. `shippingFee` is
 * the quoted fee before any shipping discount (0/omitted = unknown, then a
 * shipping discount reports shippingAmount 0 but still ok).
 */
export function evaluateDiscountV2(d: DiscountDef | null | undefined, lines: CartLine[], ctx: DiscountCtxV2 = {}, opts: { remaining?: number; shippingFee?: number; lineRemaining?: number[] } = {}): DiscountEvalV2 {
  const fail = (reason: string, message: string, extra: any = {}): DiscountEvalV2 =>
    ({ ok: false, amount: 0, shippingAmount: 0, allocations: [], reason, message, ...extra });
  if (!d) return fail('not_found', 'Discount code is not valid.');
  const now = ctx.now || new Date();
  const name = d.method === 'automatic' ? discountTitle(d) : 'This discount code';
  if (!isOnValue(d.active)) return fail('inactive', `${name} is no longer active.`);
  if (badNum(d.value) || badNum(d.maxDiscount) || badNum(d.minOrder) || badCount(d.minQty)
    || badNum(d.maxOrder) || badCount(d.usageLimit) || badCount(d.perCustomerLimit))
    return fail('not_eligible', `${name} is not available.`);
  // Corrupt kind read as 'order' (product/BXGY scope widened to the whole
  // cart) and corrupt type as fixed money. Absent kind = legacy order.
  if ((d.kind != null && d.kind !== '' && !['order', 'products', 'bxgy', 'shipping'].includes(d.kind))
    || (d.type !== 'percent' && d.type !== 'fixed'))
    return fail('not_eligible', `${name} is not available.`);
  if (isScheduled(d, now)) return fail('not_started', `${name} has not started yet.`);
  if (isExpired(d, now)) return fail('expired', `${name} has expired.`);
  if (isExhausted(d)) return fail('usage_limit', `${name} has reached its usage limit.`);
  // Fail closed on unknown identity: customerUses undefined = no email/
  // phone given, so a per-customer code (e.g. seeded WELCOME10, limit 1)
  // must neither apply nor reveal its value in an anonymous preview.
  if (d.perCustomerLimit != null && ctx.customerUses === undefined)
    return fail('identity_required', 'Enter your email or mobile number to check this code.');
  if (d.perCustomerLimit != null && d.id && (badNum(ctx.customerUses?.[d.id]) || numOf(ctx.customerUses?.[d.id]) >= numOf(d.perCustomerLimit)))
    return fail('per_customer_limit', `${name} can only be used ${numOf(d.perCustomerLimit)} time${numOf(d.perCustomerLimit) === 1 ? '' : 's'} per customer.`);
  // Corrupt scope/bxgy/combine: {} would widen eligibility (all
  // products/emails/countries, BOGO on everything) — fail closed.
  if (!parseDiscountJson(d.scope) || !parseDiscountJson((d as any).bxgy) || !parseDiscountJson((d as any).combine))
    return fail('not_eligible', `${name} is not available.`);
  const scope = scopeOf(d);
  if (scope.emails.length) {
    // dec29-next57: canonical mailbox compare (alias of a VIP email is
    // the VIP mailbox; googlemail = gmail). Wildcard domain is parsed,
    // not endsWith: x@@gmail.com / x@y@gmail.com manufactured a match.
    const email = canonicalEmailIdentity(ctx.email || '');
    const at = email.lastIndexOf('@');
    const domain = at > 0 && !email.slice(0, at).includes('@') ? email.slice(at + 1) : '';
    const allowed = !!domain && scope.emails.some(e => e.startsWith('*@')
      ? canonicalEmailIdentity('x@' + e.slice(2)).slice(2) === domain
      : canonicalEmailIdentity(e) === email);
    if (!allowed) return fail('not_eligible', `${name} is not available for this email.`);
  }
  if (scope.firstOrderOnly && (ctx.firstOrder ?? ctx.isFirstOrder) === undefined)
    return fail('identity_required', 'Enter your email or mobile number to check this code.');
  if (scope.firstOrderOnly && (ctx.firstOrder ?? ctx.isFirstOrder) === false) return fail('not_eligible', `${name} is for first orders only.`);
  if (scope.countries.length) {
    // Fail closed: a country-scoped discount needs a resolvable shopper
    // country in scope — missing/unknown country never qualifies.
    const dest = canonicalCountryCode(ctx.country || '');
    if (!dest || !scope.countries.includes(dest))
      return fail('not_eligible', `${name} is not available in your country.`);
  }
  const subtotal = r2(lines.reduce((a, l) => a + l.price * l.quantity, 0));
  const totalQty = lines.reduce((a, l) => a + l.quantity, 0);
  if (d.minQty != null && totalQty < numOf(d.minQty)) return fail('min_qty', `${name} needs at least ${numOf(d.minQty)} items.`, { minQty: numOf(d.minQty) });
  if (d.maxOrder != null && subtotal > numOf(d.maxOrder)) return fail('max_order', `${name} applies to orders up to ${numOf(d.maxOrder)}.`, { maxOrder: numOf(d.maxOrder) });
  const kind = discountKind(d);
  const eligibleIdx = lines.map((l, i) => i).filter(i => {
    const l = lines[i];
    return inScope(l, scope.productIds, scope.collectionIds) &&
      !scope.excludeProductIds.includes(l.productId) &&
      !(scope.excludeSaleItems && l.compareAt != null && l.compareAt > l.price);
  });
  const eligible = eligibleIdx.map(i => lines[i]);
  const eligibleSubtotal = r2(eligible.reduce((a, l) => a + l.price * l.quantity, 0));
  // Per-line remaining value (dec30-next87): absent = nothing discounted
  // yet (full line value); present values clamp into [0, line value] so a
  // corrupt remainder can never widen a base past the line itself.
  const lineRem = (i: number) => {
    const total = Math.max(0, lines[i].price * lines[i].quantity);
    if (!opts.lineRemaining) return total;
    const v = opts.lineRemaining[i];
    return Number.isFinite(v) ? Math.min(total, Math.max(0, v)) : 0;
  };
  const eligibleRemaining = r2(eligibleIdx.reduce((a, i) => a + lineRem(i), 0));
  // Minimum purchase counts eligible items for product-scoped discounts
  // (Shopify), whole subtotal otherwise.
  const minBase = kind === 'products' ? eligibleSubtotal : subtotal;
  if (minBase < numOf(d.minOrder))
    return fail('min_order', `${name} needs a minimum order of ${numOf(d.minOrder)}.`, { minOrder: numOf(d.minOrder), minBase }); // dec29-next51: shortfall eligible base se, poori cart se nahi
  const cap = (amt: number, ceiling: number) => {
    let a = Math.min(Math.max(0, amt), Math.max(0, ceiling));
    if (d.maxDiscount != null) a = Math.min(a, Math.max(0, numOf(d.maxDiscount)));
    return r2(a);
  };
  const alloc = (poolIdx: number[], amount: number) => {
    // Pro-rata by line REMAINING value (full value when nothing has been
    // discounted yet); remainder to the line with most headroom so sums
    // are exact and no line is allocated past its remaining value.
    const tot = poolIdx.reduce((a, i) => a + lineRem(i), 0);
    if (!poolIdx.length || tot <= 0 || amount <= 0) return [];
    const out = poolIdx.map(i => ({ productId: lines[i].productId, lineIndex: i, amount: r2(amount * lineRem(i) / tot) }));
    const diff = r2(amount - out.reduce((a, x) => a + x.amount, 0));
    if (diff) {
      const big = out.reduce((m, x, i) =>
        (lineRem(x.lineIndex) - x.amount) > (lineRem(out[m].lineIndex) - out[m].amount) ? i : m, 0);
      out[big].amount = r2(out[big].amount + diff);
    }
    return out.filter(x => x.amount > 0);
  };

  if (kind === 'shipping') {
    const fee = Math.max(0, opts.shippingFee || 0);
    const raw = d.type === 'percent' ? fee * Math.min(100, Math.max(0, numOf(d.value))) / 100 : Math.min(Math.max(0, numOf(d.value)), fee);
    const shippingAmount = cap(raw, fee);
    return { ok: true, amount: 0, shippingAmount, allocations: [], message: shippingAmount >= fee && fee > 0 ? 'Free shipping applied.' : `${shippingAmount} off shipping applied.` };
  }
  if (kind === 'bxgy') {
    const b = parseObj(d.bxgy);
    // Corrupt buyQty read as buy-1 (was buy-5); corrupt getPercent NaN'd
    // the amount. Present-but-invalid numbers fail closed; absent legacy.
    const badBxgyNum = (v: any) => v !== undefined
      && (parseStrictNumber(v) === null || numOf(v) <= 0); // next53: [1]/[100]/hex manufactured
    // dec29-next61: buy/get are counts — 1.5 floored to buy-1-get-1.
    const badBxgyCount = (v: any) => badBxgyNum(v)
      || (v !== undefined && !Number.isInteger(parseStrictNumber(v) as number));
    if (badBxgyCount(b.buyQty) || badBxgyCount(b.getQty) || badBxgyNum(b.getPercent) || badBxgyNum(b.getFixed))
      return fail('not_eligible', `${name} is not available.`);
    const buyQty = Math.min(99, Math.max(1, Math.floor(numOf(b.buyQty) || 1)));
    const getQty = Math.min(99, Math.max(1, Math.floor(numOf(b.getQty) || 1)));
    const buyIds = scopeList(b.buyProductIds), buyCols = scopeList(b.buyCollectionIds);
    const getIds = scopeList(b.getProductIds), getCols = scopeList(b.getCollectionIds);
    const buyLines = lines.filter(l => inScope(l, buyIds, buyCols) && !scope.excludeProductIds.includes(l.productId));
    // Get pool defaults to the buy pool (classic BOGO on the same items).
    const getLines = (getIds.length || getCols.length)
      ? lines.filter(l => inScope(l, getIds, getCols) && !scope.excludeProductIds.includes(l.productId))
      : buyLines;
    // Reserve buy units first: a unit counted toward "buy" can never also
    // be the discounted "get" unit, even when the pools partially overlap
    // (buy A, get A-or-B with only A in cart must not make A free).
    const qtyOf = (l: CartLine) => Math.min(4950, Math.max(0, Math.floor(l.quantity || 0)));
    const buySet = new Set(buyLines), getSet = new Set(getLines);
    const buyUnits = buyLines.reduce((a, l) => a + qtyOf(l), 0);
    const getUnitCount = getLines.reduce((a, l) => a + qtyOf(l), 0);
    const unionUnits = lines.filter(l => buySet.has(l) || getSet.has(l))
      .reduce((a, l) => a + qtyOf(l), 0);
    const sets = Math.max(0, Math.min(
      Math.floor(buyUnits / buyQty),
      Math.floor(getUnitCount / getQty),
      Math.floor(unionUnits / (buyQty + getQty))));
    // Reserve buyQty*sets units, preferring units outside the get pool,
    // then the priciest overlapping units (cheapest get-items discounted).
    let toReserve = sets * buyQty;
    const reserved = new Map<CartLine, number>();
    const reserveFrom = (pool: CartLine[]) => {
      for (const l of pool) {
        if (toReserve <= 0) break;
        const take = Math.min(qtyOf(l), toReserve);
        if (take > 0) { reserved.set(l, (reserved.get(l) || 0) + take); toReserve -= take; }
      }
    };
    reserveFrom(buyLines.filter(l => !getSet.has(l)));
    reserveFrom(buyLines.filter(l => getSet.has(l)).sort((x, y) => y.price - x.price));
    const getUnits: { productId: string; price: number; lineIndex: number }[] = [];
    for (const l of getLines) {
      const free = qtyOf(l) - (reserved.get(l) || 0);
      for (let i = 0; i < free; i++) getUnits.push({ productId: l.productId, price: l.price, lineIndex: lines.indexOf(l) });
    }
    getUnits.sort((x, y) => x.price - y.price); // cheapest get-items discounted (Shopify)
    const discounted = getUnits.slice(0, Math.min(getUnits.length, sets * getQty));
    if (!discounted.length)
      return fail('bxgy_incomplete', `Buy ${buyQty} get ${getQty} — add the qualifying items to use ${name}.`);
    const getPercent = b.getFixed != null && numOf(b.getFixed) > 0 ? null
      : Math.min(100, Math.max(0, numOf(b.getPercent ?? d.value ?? 100)));
    // A get unit already discounted by an earlier stacked discount can
    // only give up its REMAINING value (dec30-next87): per-unit remaining
    // is the line remainder spread over its units.
    const perUnit = (u: { price: number; lineIndex: number }) => {
      const raw = getPercent == null
        ? Math.min(u.price, Math.max(0, numOf(b.getFixed))) : u.price * getPercent / 100;
      const qty = qtyOf(lines[u.lineIndex]) || 1;
      return Math.min(raw, lineRem(u.lineIndex) / qty);
    };
    let amount = cap(discounted.reduce((a, u) => a + perUnit(u), 0), subtotal);
    const byLine = new Map<number, number>();
    for (const u of discounted) byLine.set(u.lineIndex, r2((byLine.get(u.lineIndex) || 0) + perUnit(u)));
    // Re-apply cap proportionally if maxDiscount trimmed the total.
    const rawTotal = [...byLine.values()].reduce((a, x) => a + x, 0);
    if (rawTotal > amount && rawTotal > 0) for (const [k, v] of byLine) byLine.set(k, r2(v * amount / rawTotal));
    amount = r2([...byLine.values()].reduce((a, x) => a + x, 0)) || amount;
    if (amount <= 0) return fail('no_eligible_items', `${name} does not apply to items in your cart.`);
    return { ok: true, amount, shippingAmount: 0,
      allocations: [...byLine].filter(([, amt]) => amt > 0)
        .map(([lineIndex, amt]) => ({ productId: lines[lineIndex].productId, lineIndex, amount: amt })),
      message: `Buy ${buyQty} get ${getQty}${getPercent === 100 ? ' free' : getPercent != null ? ` at ${getPercent}% off` : ''} applied.` };
  }
  if (kind === 'products') {
    if (!eligible.length || eligibleSubtotal <= 0) return fail('no_eligible_items', `${name} does not apply to items in your cart.`);
    const eligibleQty = eligible.reduce((a, l) => a + l.quantity, 0);
    // Percent applies to the eligible lines' REMAINING value when stacked
    // (dec30-next87); fixed amounts cap there too — never at the total
    // remaining, which includes ineligible filler lines.
    const raw = d.type === 'percent'
      ? eligibleRemaining * Math.min(100, Math.max(0, numOf(d.value))) / 100
      : scope.perItem ? Math.max(0, numOf(d.value)) * eligibleQty : Math.max(0, numOf(d.value));
    const amount = cap(raw, eligibleRemaining);
    if (amount <= 0) return fail('no_eligible_items', `${name} does not apply to items in your cart.`);
    return { ok: true, amount, shippingAmount: 0, allocations: alloc(eligibleIdx, amount),
      message: d.type === 'percent' ? `${d.value}% off eligible items applied.` : `${amount} off eligible items applied.` };
  }
  // order kind — excludeSale / product scope shrink the base to eligible
  // lines only (otherwise "excludes sale items" would still discount them).
  // Scoped base is the eligible lines' remaining value (dec30-next87),
  // not min(eligible, totalRemaining): the total includes filler lines.
  const scoped = scope.excludeSaleItems || scope.productIds.length || scope.collectionIds.length || scope.excludeProductIds.length;
  const totalRemaining = opts.lineRemaining
    ? r2(lines.reduce((a, _, i) => a + lineRem(i), 0)) : subtotal;
  const base = scoped
    ? Math.min(eligibleRemaining, opts.remaining ?? eligibleRemaining)
    : Math.min(totalRemaining, opts.remaining ?? totalRemaining);
  const amount = cap(discountAmount(d, base), base);
  if (amount <= 0 && subtotal > 0) return fail('no_eligible_items', `${name} does not apply to this order.`);
  return { ok: true, amount, shippingAmount: 0,
    allocations: alloc(scoped ? eligibleIdx : lines.map((_, i) => i), amount),
    message: d.type === 'percent' ? `${d.value}% off applied.` : `${amount} off applied.` };
}

export type AppliedDiscountV2 = {
  discount: DiscountDef; amount: number; shippingAmount: number;
  allocations: { productId: string; amount: number }[]; message: string;
};
export type ResolvedDiscounts = {
  applied: AppliedDiscountV2[];
  dropped: { discount: DiscountDef; reason: string; message: string; minOrder?: number; minBase?: number; minQty?: number; maxOrder?: number }[];
  merchandiseDiscount: number; shippingDiscount: number;
};

/**
 * Choose the best valid combination from code + automatic candidates.
 * Rules: max 1 shipping discount; a pair stacks only if both opt in
 * (canCombine); otherwise the single best saving wins. Product/BXGY apply
 * first, order % on the remaining subtotal, shipping last — so stacked
 * amounts never double-discount. Invalid candidates land in `dropped`
 * (checkout rejects explicitly-entered invalid codes before calling this
 * for automatics, or checks dropped for its codes).
 */
export function resolveDiscounts(candidates: DiscountDef[], lines: CartLine[], ctx: DiscountCtxV2 = {}, opts: { shippingFee?: number } = {}): ResolvedDiscounts {
  const subtotal = r2(lines.reduce((a, l) => a + l.price * l.quantity, 0));
  const dropped: ResolvedDiscounts['dropped'] = [];
  const valid: { d: DiscountDef; saving: number }[] = [];
  const seen = new Set<string>();
  for (const d of candidates) {
    const key = d.id || d.code || discountTitle(d);
    if (seen.has(key)) continue; seen.add(key);
    const ev = evaluateDiscountV2(d, lines, ctx, { shippingFee: opts.shippingFee });
    if (!ev.ok) { dropped.push({ discount: d, reason: (ev as any).reason, message: ev.message, minOrder: (ev as any).minOrder, minBase: (ev as any).minBase, minQty: (ev as any).minQty, maxOrder: (ev as any).maxOrder }); continue; }
    const saving = r2(ev.amount + ev.shippingAmount);
    // A shipping discount with no fee quoted yet still counts (fee known at
    // checkout); a zero-saving merch discount never consumes a use.
    if (saving <= 0 && discountKind(d) !== 'shipping') { dropped.push({ discount: d, reason: 'no_saving', message: 'No saving on this cart.' }); continue; }
    valid.push({ d, saving });
  }
  valid.sort((a, b) => b.saving - a.saving);
  const pick = (list: { d: DiscountDef }[]) => list.map(x => x.d);
  const compatibleSet = (seed: DiscountDef[]) => {
    const chosen = [...seed];
    for (const v of valid) {
      if (chosen.includes(v.d)) continue;
      if (discountClass(v.d) === 'shipping' && chosen.some(c => discountClass(c) === 'shipping')) continue;
      if (chosen.every(c => canCombine(c, v.d))) chosen.push(v.d);
    }
    return chosen;
  };
  const compute = (chosen: DiscountDef[]): ResolvedDiscounts => {
    const order: DiscountClass[] = ['product', 'order', 'shipping'];
    const sorted = [...chosen].sort((a, b) => order.indexOf(discountClass(a)) - order.indexOf(discountClass(b)));
    let remaining = subtotal; const applied: AppliedDiscountV2[] = [];
    // Per-line remainder (dec30-next87): total remaining alone let a
    // scoped second discount re-discount eligible lines using filler
    // lines' value as headroom. Allocations debit their own lines.
    const lineRemaining = lines.map(l => Math.max(0, r2(l.price * l.quantity)));
    for (const d of sorted) {
      const ev = evaluateDiscountV2(d, lines, ctx, { remaining, shippingFee: opts.shippingFee, lineRemaining });
      if (!ev.ok) continue;
      const amount = Math.min(ev.amount, remaining);
      if (amount <= 0 && ev.shippingAmount <= 0 && discountKind(d) !== 'shipping') continue;
      remaining = r2(remaining - amount);
      // Debit allocations from their lines; if the total trim above cut
      // the amount, scale allocations down so they never over-debit.
      const allocTotal = ev.allocations.reduce((a, x) => a + x.amount, 0);
      const scale = allocTotal > amount && allocTotal > 0 ? amount / allocTotal : 1;
      const allocations = ev.allocations
        .map(x => ({ ...x, amount: r2(x.amount * scale) }))
        .filter(x => x.amount > 0);
      for (const x of allocations) {
        if (x.lineIndex != null && lineRemaining[x.lineIndex] != null)
          lineRemaining[x.lineIndex] = Math.max(0, r2(lineRemaining[x.lineIndex] - x.amount));
      }
      applied.push({ discount: d, amount: r2(amount), shippingAmount: ev.shippingAmount, allocations, message: ev.message });
    }
    return { applied, dropped: [],
      merchandiseDiscount: r2(applied.reduce((a, x) => a + x.amount, 0)),
      shippingDiscount: r2(Math.min(opts.shippingFee ?? Infinity, applied.reduce((a, x) => a + x.shippingAmount, 0))) };
  };
  // Try greedy-from-best and each single as seed; keep the best total saving.
  let best: ResolvedDiscounts = { applied: [], dropped: [], merchandiseDiscount: 0, shippingDiscount: 0 };
  const seeds: DiscountDef[][] = valid.length ? [pick(valid.slice(0, 1)), ...valid.map(v => [v.d])] : [];
  for (const seed of seeds) {
    const r = compute(compatibleSet(seed));
    if (r.merchandiseDiscount + r.shippingDiscount > best.merchandiseDiscount + best.shippingDiscount) best = r;
  }
  const appliedIds = new Set(best.applied.map(a => a.discount.id || a.discount.code || discountTitle(a.discount)));
  for (const v of valid) {
    const key = v.d.id || v.d.code || discountTitle(v.d);
    if (!appliedIds.has(key))
      dropped.push({ discount: v.d, reason: 'combine', message: `${discountTitle(v.d)} cannot combine with the applied discount${best.applied.length > 1 ? 's' : ''}; the best saving was applied.` });
  }
  return { ...best, dropped };
}

/** Dashboard label for any kind/method, e.g. "Buy 2 get 1 free", "Free shipping". */
export function discountOfferLabel(d: DiscountDef, currency = ''): string {
  const kind = discountKind(d);
  if (kind === 'bxgy') { const b = parseObj(d.bxgy); const gp = numOf(b.getPercent ?? d.value ?? 100);
    return `Buy ${Math.max(1, Math.floor(numOf(b.buyQty) || 1))} get ${Math.max(1, Math.floor(numOf(b.getQty) || 1))}${gp >= 100 ? ' free' : ` ${gp}% off`}`; }
  if (kind === 'shipping') return d.type === 'percent' && d.value >= 100 ? 'Free shipping' : `${discountLabel(d, currency)} shipping`;
  if (kind === 'products') return `${discountLabel(d, currency)} (selected products)`;
  return discountLabel(d, currency);
}

// --- Dashboard form <-> Discount row (flat fields, JSON columns) -----------
// Strict: Number(true)=1 / Number([])=0 / Number('x')=NaN->null turned a
// corrupt cap/limit into Rs1 or UNLIMITED, and new Date(true|[]) is the
// epoch (scheduled discount live instantly). Present-invalid errors in
// discountFromForm below; absent/blank stays null (legacy unlimited).
// dec29-next60: delegate — the local copy returned Infinity for a
// 400-digit usageLimit/maxDiscount string (unlimited / cap dropped).
const strictNum = (v: any): number | null => parseStrictNumber(v);
const numOrNull = (v: any) => v === '' || v == null ? null : strictNum(v);
const intOrNull = (v: any) => { const n = numOrNull(v); return n == null ? null : Math.floor(n); };
const dateOrNull = (v: any) => { if (!v) return null;
  const d = v instanceof Date ? v : typeof v === 'string' ? new Date(v) : null;
  return d && !isNaN(d.getTime()) ? d : null; };
const csv = (v: any) => idList(v).join(',');
/** Flatten a Discount row into dashboard form fields. */
export function discountToForm(d: any) {
  const s = parseObj(d.scope), b = parseObj(d.bxgy), c = combineRules(d);
  return { ...d,
    code: d.code || '', title: d.title || '', method: d.method || 'code', kind: d.kind || 'order',
    startsAt: parseStrictDate(d.startsAt)?.toISOString().slice(0, 10) ?? '', // corrupt date must not crash form
    productIds: csv(s.productIds), collectionIds: csv(s.collectionIds),
    excludeProductIds: csv(s.excludeProductIds), excludeSaleItems: restrictiveFlag(s.excludeSaleItems ?? s.excludeSale),
    perItem: permissiveFlag(s.perItem), firstOrderOnly: restrictiveFlag(s.firstOrderOnly),
    eligibleEmails: csv(s.emails), countries: csv(s.countries),
    buyQty: b.buyQty ?? 2, getQty: b.getQty ?? 1,
    buyProductIds: csv(b.buyProductIds), getProductIds: csv(b.getProductIds),
    getPercent: b.getPercent ?? 100,
    combineProduct: c.product, combineOrder: c.order, combineShipping: c.shipping };
}
/** Validate flat dashboard fields -> Prisma data. Automatic = code null + title required. */
export function discountFromForm(f: any): { data: any } | { error: string } {
  const method = f.method === 'automatic' ? 'automatic' : 'code';
  const kind = (['order', 'products', 'bxgy', 'shipping'].includes(f.kind) ? f.kind : 'order') as DiscountKind;
  const type = f.type === 'fixed' ? 'fixed' : 'percent';
  const title = String(f.title || '').trim().slice(0, 120);
  const code = method === 'automatic' ? null : normalizeCode(f.code);
  if (method === 'code' && (!code || code.length < 2)) return { error: 'Code must be at least 2 characters.' };
  if (method === 'automatic' && !title) return { error: 'Automatic discounts need a title (shown to customers).' };
  const value = strictNum(f.value);
  if (value == null || value < 0 || value > 100000000) return { error: 'Value must be 0 or more.' };
  // Present-but-invalid numerics/dates reject the save: dropping them
  // silently removed the cap/limit/schedule the seller set.
  for (const k of ['minOrder','minQty','maxOrder','maxDiscount','usageLimit','perCustomerLimit','buyQty','getQty','getPercent'])
    if (f[k] !== undefined && f[k] !== '' && f[k] != null && strictNum(f[k]) == null)
      return { error: 'Discount numbers must be valid numbers, or blank.' };
  for (const k of ['startsAt','expiresAt'])
    if (f[k] && !dateOrNull(f[k])) return { error: 'Discount dates must be valid dates, or blank.' };
  if (kind !== 'bxgy' && value <= 0) return { error: 'Value must be more than 0.' };
  if (type === 'percent' && value > 100) return { error: 'Percent discount cannot exceed 100.' };
  // Discount cap guard: a big % with no cap and no usage limit can empty
  // the store on one large order. Require one brake before it can save.
  if (type === 'percent' && value >= 50 && !offish(f.active) && numOrNull(f.maxDiscount) == null && intOrNull(f.usageLimit) == null) // pausing must always work
    return { error: 'This is 50% or more off with no brake. Add a Max discount cap or a Usage limit, then save.' };
  const buyQty = intOrNull(f.buyQty) ?? 2, getQty = intOrNull(f.getQty) ?? 1;
  const getPercent = numOrNull(f.getPercent) ?? 100;
  if (kind === 'bxgy' && (buyQty < 1 || buyQty > 99 || getQty < 1 || getQty > 99 || getPercent <= 0 || getPercent > 100))
    return { error: 'Buy/get quantities must be 1–99 and get % 1–100.' };
  for (const [k, label] of [['usageLimit', 'Usage limit'], ['perCustomerLimit', 'Per-customer limit'], ['minQty', 'Minimum quantity']] as const) {
    const v = intOrNull(f[k]); if (v != null && v < 1) return { error: `${label} must be at least 1, or blank.` };
  }
  // Country scope: names/aliases canonicalize to ISO; unknown = reject the
  // save instead of storing a scope that silently matches nothing/everything.
  const countryTokens = idList(f.countries);
  const countries: string[] = [];
  for (const t of countryTokens) {
    const iso = canonicalCountryCode(t);
    if (!iso) return { error: `Unknown country "${t}" — use a country name or ISO code (e.g. Pakistan or PK).` };
    if (!countries.includes(iso)) countries.push(iso);
  }
  const startsAt = dateOrNull(f.startsAt), expiresAt = dateOrNull(f.expiresAt);
  if (startsAt && expiresAt && expiryInstant(expiresAt) < startsAt) return { error: 'Expiry must be after the start date.' };
  return { data: {
    code, title, method, kind, type, value,
    minOrder: Math.max(0, strictNum(f.minOrder) ?? 0),
    minQty: intOrNull(f.minQty), maxOrder: numOrNull(f.maxOrder),
    maxDiscount: numOrNull(f.maxDiscount), usageLimit: intOrNull(f.usageLimit),
    perCustomerLimit: intOrNull(f.perCustomerLimit),
    active: !offish(f.active), startsAt, expiresAt,
    scope: JSON.stringify({
      productIds: idList(f.productIds), collectionIds: idList(f.collectionIds),
      excludeProductIds: idList(f.excludeProductIds), excludeSaleItems: trueish(f.excludeSaleItems),
      perItem: trueish(f.perItem), firstOrderOnly: trueish(f.firstOrderOnly),
      emails: idList(f.eligibleEmails).map((e: string) => e.toLowerCase().replace(/\.+$/, '')), countries,
    }),
    bxgy: JSON.stringify(kind === 'bxgy' ? {
      buyQty, getQty, getPercent,
      buyProductIds: idList(f.buyProductIds), getProductIds: idList(f.getProductIds),
      buyCollectionIds: idList(f.buyCollectionIds), getCollectionIds: idList(f.getCollectionIds),
    } : {}),
    combine: JSON.stringify({ product: trueish(f.combineProduct), order: trueish(f.combineOrder), shipping: trueish(f.combineShipping) }),
  } };
}
