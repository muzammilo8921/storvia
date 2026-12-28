import {canonicalCountryCode} from './countries';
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
/** Flags stored in Discount.scope JSON ({firstOrderOnly, excludeSaleItems}). */
export function discountScope(d: Pick<DiscountLike, 'scope'> | null | undefined): DiscountScope {
  let o: any = d?.scope;
  if (typeof o === 'string') { try { o = JSON.parse(o || '{}'); } catch { o = {}; } }
  return { firstOrderOnly: !!o?.firstOrderOnly, excludeSale: !!(o?.excludeSaleItems ?? o?.excludeSale) };
}
/** Merge the two flags into an existing scope JSON, preserving other keys. */
export function withDiscountScope(scope: unknown, flags: Partial<DiscountScope>): string {
  let o: any = scope;
  if (typeof o === 'string') { try { o = JSON.parse(o || '{}'); } catch { o = {}; } }
  o = { ...(o && typeof o === 'object' ? o : {}) };
  if ('firstOrderOnly' in flags) o.firstOrderOnly = !!flags.firstOrderOnly;
  if ('excludeSale' in flags) o.excludeSaleItems = !!flags.excludeSale;
  return JSON.stringify(o);
}
export const normalizeCode = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');

/** Amount taken off `subtotal`; never negative, never more than the subtotal. */
export function discountAmount(d: Pick<DiscountLike, 'type' | 'value' | 'maxDiscount'>, subtotal: number): number {
  const base = Math.max(0, subtotal || 0);
  let raw = d.type === 'percent'
    ? base * Math.min(100, Math.max(0, d.value || 0)) / 100
    : Math.min(Math.max(0, d.value || 0), base);
  if (d.maxDiscount != null && d.maxDiscount > 0) raw = Math.min(raw, d.maxDiscount);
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
  if (!d.active) return { ok: false, amount: 0, reason: 'inactive', message: 'This discount code is no longer active.' };
  if (d.startsAt && new Date(d.startsAt) > now) return { ok: false, amount: 0, reason: 'not_started', message: 'This discount has not started yet.' };
  if (d.expiresAt && expiryInstant(d.expiresAt) < now) return { ok: false, amount: 0, reason: 'expired', message: 'This discount code has expired.' };
  if (d.usageLimit != null && d.usedCount >= d.usageLimit) return { ok: false, amount: 0, reason: 'usage_limit', message: 'This discount code has reached its usage limit.' };
  if (subtotal < (d.minOrder || 0)) return { ok: false, amount: 0, reason: 'min_order', minOrder: d.minOrder, message: `This code needs a minimum order of ${d.minOrder}.` };
  if (d.minQty != null && d.minQty > 0 && ctx.quantity != null && ctx.quantity < d.minQty)
    return { ok: false, amount: 0, reason: 'min_qty', minQty: d.minQty, message: `This discount needs at least ${d.minQty} item${d.minQty === 1 ? '' : 's'} in the cart.` };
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

export const isScheduled = (d: Pick<DiscountLike, 'startsAt'>, now = new Date()) =>
  !!d.startsAt && new Date(d.startsAt) > now;
export const isExpired = (d: Pick<DiscountLike, 'expiresAt'>, now = new Date()) =>
  !!d.expiresAt && expiryInstant(d.expiresAt) < now;
export const isExhausted = (d: Pick<DiscountLike, 'usageLimit' | 'usedCount'>) =>
  d.usageLimit != null && d.usedCount >= d.usageLimit;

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
  if (!d.expiresAt) return null;
  const e = new Date(d.expiresAt);
  if (isNaN(e.getTime())) return null;
  const day = (x: Date) => Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  return Math.round((day(e) - day(now)) / 86400000);
}

/**
 * Dashboard status with urgency, so a code dying tomorrow or with one use
 * left doesn't read the same as a healthy "Live" code (improve100 r4-026).
 */
export function discountStatus(d: DiscountLike & {startsAt?:Date|string|null;method?:string}, now = new Date()): string {
  if (!d.active) return 'Paused';
  if (isScheduled(d, now)) return `Scheduled · starts ${new Date(d.startsAt!).toISOString().slice(0, 10)}`;
  if (isExpired(d, now)) return 'Expired';
  if (isExhausted(d)) return 'Used up';
  const notes: string[] = [];
  const days = daysUntilExpiry(d, now);
  if (days != null && days <= 7) notes.push(days <= 0 ? 'expires today' : `expires in ${days} day${days === 1 ? '' : 's'}`);
  if (d.usageLimit != null) {
    const left = d.usageLimit - d.usedCount;
    if (left <= 3) notes.push(`${left} use${left === 1 ? '' : 's'} left`);
  }
  return notes.length ? `Live · ${notes.join(' · ')}` : 'Live';
}

/** "2026-12-25 · in 3 days" / "2026-12-25 · today" / "—" for table display. */
export function expiryLabel(d: Pick<DiscountLike, 'expiresAt'>, now = new Date()): string {
  if (!d.expiresAt) return '—';
  const iso = new Date(d.expiresAt).toISOString().slice(0, 10);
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
const parseObj = (v: any): any => { if (!v) return {}; if (typeof v === 'object') return v; try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const idList = (v: any): string[] => Array.isArray(v) ? v.map(String).filter(Boolean) : String(v || '').split(',').map(s => s.trim()).filter(Boolean);
export const discountKind = (d: DiscountDef): DiscountKind =>
  (['order', 'products', 'bxgy', 'shipping'].includes(d.kind || '') ? d.kind : 'order') as DiscountKind;
export const discountClass = (d: DiscountDef): DiscountClass => {
  const k = discountKind(d); return k === 'shipping' ? 'shipping' : k === 'order' ? 'order' : 'product';
};
export const combineRules = (d: DiscountDef) => { const c = parseObj(d.combine); return { product: !!c.product, order: !!c.order, shipping: !!c.shipping }; };
/** Shopify rule: a pair combines only when BOTH opt in to each other's class. */
export const canCombine = (a: DiscountDef, b: DiscountDef) =>
  combineRules(a)[discountClass(b)] && combineRules(b)[discountClass(a)];
export const discountTitle = (d: DiscountDef) => (d.title || '').trim() || d.code || 'Automatic discount';

function scopeOf(d: DiscountDef) {
  const s = parseObj(d.scope);
  return {
    productIds: idList(s.productIds), collectionIds: idList(s.collectionIds),
    excludeProductIds: idList(s.excludeProductIds), excludeSaleItems: !!s.excludeSaleItems,
    perItem: !!s.perItem, emails: idList(s.emails).map(e => e.toLowerCase().replace(/\.+$/, '')), // a@gmail.com. / *@gmail.com. = same mailbox/domain
    firstOrderOnly: !!s.firstOrderOnly,
    // Name/alias -> ISO canonical. Unknown tokens are kept (uppercased),
    // never dropped: dropping all of them would widen the scope to every
    // country. Kept unknowns simply never match a canonical destination.
    countries: [...new Set(idList(s.countries).map(c => canonicalCountryCode(c) || c.toUpperCase()))],
  };
}
const inScope = (line: CartLine, productIds: string[], collectionIds: string[]) =>
  (!productIds.length && !collectionIds.length) || productIds.includes(line.productId) ||
  (!!line.collectionId && collectionIds.includes(line.collectionId));

export type DiscountEvalV2 =
  | { ok: true; amount: number; shippingAmount: number; allocations: { productId: string; amount: number }[]; message: string }
  | { ok: false; amount: 0; shippingAmount: 0; allocations: []; reason: string; message: string; minOrder?: number };

/**
 * Evaluate one discount against cart lines. `remaining` (optional) is the
 * merchandise total still undiscounted — order-kind % applies to it, so
 * stacked discounts never discount the same money twice. `shippingFee` is
 * the quoted fee before any shipping discount (0/omitted = unknown, then a
 * shipping discount reports shippingAmount 0 but still ok).
 */
export function evaluateDiscountV2(d: DiscountDef | null | undefined, lines: CartLine[], ctx: DiscountCtxV2 = {}, opts: { remaining?: number; shippingFee?: number } = {}): DiscountEvalV2 {
  const fail = (reason: string, message: string, extra: any = {}): DiscountEvalV2 =>
    ({ ok: false, amount: 0, shippingAmount: 0, allocations: [], reason, message, ...extra });
  if (!d) return fail('not_found', 'Discount code is not valid.');
  const now = ctx.now || new Date();
  const name = d.method === 'automatic' ? discountTitle(d) : 'This discount code';
  if (!d.active) return fail('inactive', `${name} is no longer active.`);
  if (d.startsAt && new Date(d.startsAt) > now) return fail('not_started', `${name} has not started yet.`);
  if (d.expiresAt && expiryInstant(d.expiresAt) < now) return fail('expired', `${name} has expired.`);
  if (d.usageLimit != null && d.usedCount >= d.usageLimit) return fail('usage_limit', `${name} has reached its usage limit.`);
  // Fail closed on unknown identity: customerUses undefined = no email/
  // phone given, so a per-customer code (e.g. seeded WELCOME10, limit 1)
  // must neither apply nor reveal its value in an anonymous preview.
  if (d.perCustomerLimit != null && ctx.customerUses === undefined)
    return fail('identity_required', 'Enter your email or mobile number to check this code.');
  if (d.perCustomerLimit != null && d.id && (ctx.customerUses?.[d.id] || 0) >= d.perCustomerLimit)
    return fail('per_customer_limit', `${name} can only be used ${d.perCustomerLimit} time${d.perCustomerLimit === 1 ? '' : 's'} per customer.`);
  const scope = scopeOf(d);
  if (scope.emails.length) {
    const email = (ctx.email || '').trim().toLowerCase().replace(/\.+$/, '');
    const allowed = scope.emails.some(e => e === email || (e.startsWith('*@') && email.endsWith(e.slice(1))));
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
  if (d.minQty != null && totalQty < d.minQty) return fail('min_qty', `${name} needs at least ${d.minQty} items.`);
  if (d.maxOrder != null && subtotal > d.maxOrder) return fail('max_order', `${name} applies to orders up to ${d.maxOrder}.`);
  const kind = discountKind(d);
  const eligible = lines.filter(l =>
    inScope(l, scope.productIds, scope.collectionIds) &&
    !scope.excludeProductIds.includes(l.productId) &&
    !(scope.excludeSaleItems && l.compareAt != null && l.compareAt > l.price));
  const eligibleSubtotal = r2(eligible.reduce((a, l) => a + l.price * l.quantity, 0));
  // Minimum purchase counts eligible items for product-scoped discounts
  // (Shopify), whole subtotal otherwise.
  const minBase = kind === 'products' ? eligibleSubtotal : subtotal;
  if (minBase < (d.minOrder || 0))
    return fail('min_order', `${name} needs a minimum order of ${d.minOrder}.`, { minOrder: d.minOrder });
  const cap = (amt: number, ceiling: number) => {
    let a = Math.min(Math.max(0, amt), Math.max(0, ceiling));
    if (d.maxDiscount != null) a = Math.min(a, Math.max(0, d.maxDiscount));
    return r2(a);
  };
  const alloc = (pool: CartLine[], amount: number) => {
    // Pro-rata by line value; remainder to the largest line so sums are exact.
    const tot = pool.reduce((a, l) => a + l.price * l.quantity, 0);
    if (!pool.length || tot <= 0 || amount <= 0) return [];
    const out = pool.map(l => ({ productId: l.productId, amount: r2(amount * (l.price * l.quantity) / tot) }));
    const diff = r2(amount - out.reduce((a, x) => a + x.amount, 0));
    if (diff) { const big = out.reduce((m, x, i) => x.amount > out[m].amount ? i : m, 0); out[big].amount = r2(out[big].amount + diff); }
    return out.filter(x => x.amount > 0);
  };

  if (kind === 'shipping') {
    const fee = Math.max(0, opts.shippingFee || 0);
    const raw = d.type === 'percent' ? fee * Math.min(100, Math.max(0, d.value || 0)) / 100 : Math.min(Math.max(0, d.value || 0), fee);
    const shippingAmount = cap(raw, fee);
    return { ok: true, amount: 0, shippingAmount, allocations: [], message: shippingAmount >= fee && fee > 0 ? 'Free shipping applied.' : `${shippingAmount} off shipping applied.` };
  }
  if (kind === 'bxgy') {
    const b = parseObj(d.bxgy);
    const buyQty = Math.min(99, Math.max(1, Math.floor(Number(b.buyQty) || 1)));
    const getQty = Math.min(99, Math.max(1, Math.floor(Number(b.getQty) || 1)));
    const buyIds = idList(b.buyProductIds), buyCols = idList(b.buyCollectionIds);
    const getIds = idList(b.getProductIds), getCols = idList(b.getCollectionIds);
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
    const getUnits: { productId: string; price: number }[] = [];
    for (const l of getLines) {
      const free = qtyOf(l) - (reserved.get(l) || 0);
      for (let i = 0; i < free; i++) getUnits.push({ productId: l.productId, price: l.price });
    }
    getUnits.sort((x, y) => x.price - y.price); // cheapest get-items discounted (Shopify)
    const discounted = getUnits.slice(0, Math.min(getUnits.length, sets * getQty));
    if (!discounted.length)
      return fail('bxgy_incomplete', `Buy ${buyQty} get ${getQty} — add the qualifying items to use ${name}.`);
    const getPercent = b.getFixed != null && Number(b.getFixed) > 0 ? null
      : Math.min(100, Math.max(0, Number(b.getPercent ?? d.value ?? 100)));
    const perUnit = (price: number) => getPercent == null
      ? Math.min(price, Math.max(0, Number(b.getFixed) || 0)) : price * getPercent / 100;
    let amount = cap(discounted.reduce((a, u) => a + perUnit(u.price), 0), subtotal);
    const byProduct = new Map<string, number>();
    for (const u of discounted) byProduct.set(u.productId, r2((byProduct.get(u.productId) || 0) + perUnit(u.price)));
    // Re-apply cap proportionally if maxDiscount trimmed the total.
    const rawTotal = [...byProduct.values()].reduce((a, x) => a + x, 0);
    if (rawTotal > amount && rawTotal > 0) for (const [k, v] of byProduct) byProduct.set(k, r2(v * amount / rawTotal));
    amount = r2([...byProduct.values()].reduce((a, x) => a + x, 0)) || amount;
    return { ok: true, amount, shippingAmount: 0,
      allocations: [...byProduct].map(([productId, amt]) => ({ productId, amount: amt })),
      message: `Buy ${buyQty} get ${getQty}${getPercent === 100 ? ' free' : getPercent != null ? ` at ${getPercent}% off` : ''} applied.` };
  }
  if (kind === 'products') {
    if (!eligible.length || eligibleSubtotal <= 0) return fail('no_eligible_items', `${name} does not apply to items in your cart.`);
    const eligibleQty = eligible.reduce((a, l) => a + l.quantity, 0);
    const raw = d.type === 'percent'
      ? eligibleSubtotal * Math.min(100, Math.max(0, d.value || 0)) / 100
      : scope.perItem ? Math.max(0, d.value || 0) * eligibleQty : Math.max(0, d.value || 0);
    const amount = cap(raw, Math.min(eligibleSubtotal, opts.remaining ?? eligibleSubtotal));
    if (amount <= 0) return fail('no_eligible_items', `${name} does not apply to items in your cart.`);
    return { ok: true, amount, shippingAmount: 0, allocations: alloc(eligible, amount),
      message: d.type === 'percent' ? `${d.value}% off eligible items applied.` : `${amount} off eligible items applied.` };
  }
  // order kind — excludeSale / product scope shrink the base to eligible
  // lines only (otherwise "excludes sale items" would still discount them).
  const scoped = scope.excludeSaleItems || scope.productIds.length || scope.collectionIds.length || scope.excludeProductIds.length;
  const base = Math.min(scoped ? eligibleSubtotal : subtotal, opts.remaining ?? subtotal);
  const amount = cap(discountAmount(d, base), base);
  if (amount <= 0 && subtotal > 0) return fail('no_eligible_items', `${name} does not apply to this order.`);
  return { ok: true, amount, shippingAmount: 0, allocations: alloc(scoped ? eligible : lines, amount),
    message: d.type === 'percent' ? `${d.value}% off applied.` : `${amount} off applied.` };
}

export type AppliedDiscountV2 = {
  discount: DiscountDef; amount: number; shippingAmount: number;
  allocations: { productId: string; amount: number }[]; message: string;
};
export type ResolvedDiscounts = {
  applied: AppliedDiscountV2[];
  dropped: { discount: DiscountDef; reason: string; message: string }[];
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
    if (!ev.ok) { dropped.push({ discount: d, reason: (ev as any).reason, message: ev.message }); continue; }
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
    for (const d of sorted) {
      const ev = evaluateDiscountV2(d, lines, ctx, { remaining, shippingFee: opts.shippingFee });
      if (!ev.ok) continue;
      const amount = Math.min(ev.amount, remaining);
      if (amount <= 0 && ev.shippingAmount <= 0 && discountKind(d) !== 'shipping') continue;
      remaining = r2(remaining - amount);
      applied.push({ discount: d, amount: r2(amount), shippingAmount: ev.shippingAmount, allocations: ev.allocations, message: ev.message });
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
  if (kind === 'bxgy') { const b = parseObj(d.bxgy); const gp = Number(b.getPercent ?? d.value ?? 100);
    return `Buy ${Math.max(1, Math.floor(Number(b.buyQty) || 1))} get ${Math.max(1, Math.floor(Number(b.getQty) || 1))}${gp >= 100 ? ' free' : ` ${gp}% off`}`; }
  if (kind === 'shipping') return d.type === 'percent' && d.value >= 100 ? 'Free shipping' : `${discountLabel(d, currency)} shipping`;
  if (kind === 'products') return `${discountLabel(d, currency)} (selected products)`;
  return discountLabel(d, currency);
}

// --- Dashboard form <-> Discount row (flat fields, JSON columns) -----------
const numOrNull = (v: any) => v === '' || v == null ? null : Number(v);
const intOrNull = (v: any) => { const n = numOrNull(v); return n == null || !Number.isFinite(n) ? null : Math.floor(n); };
const dateOrNull = (v: any) => { if (!v) return null; const d = v instanceof Date ? v : new Date(v); return isNaN(d.getTime()) ? null : d; };
const csv = (v: any) => idList(v).join(',');
/** Flatten a Discount row into dashboard form fields. */
export function discountToForm(d: any) {
  const s = parseObj(d.scope), b = parseObj(d.bxgy), c = combineRules(d);
  return { ...d,
    code: d.code || '', title: d.title || '', method: d.method || 'code', kind: d.kind || 'order',
    startsAt: d.startsAt ? new Date(d.startsAt).toISOString().slice(0, 10) : '',
    productIds: csv(s.productIds), collectionIds: csv(s.collectionIds),
    excludeProductIds: csv(s.excludeProductIds), excludeSaleItems: !!s.excludeSaleItems,
    perItem: !!s.perItem, firstOrderOnly: !!s.firstOrderOnly,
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
  const value = Number(f.value);
  if (!Number.isFinite(value) || value < 0 || value > 100000000) return { error: 'Value must be 0 or more.' };
  if (kind !== 'bxgy' && value <= 0) return { error: 'Value must be more than 0.' };
  if (type === 'percent' && value > 100) return { error: 'Percent discount cannot exceed 100.' };
  // Discount cap guard: a big % with no cap and no usage limit can empty
  // the store on one large order. Require one brake before it can save.
  if (type === 'percent' && value >= 50 && f.active !== false && f.active !== 'false' && numOrNull(f.maxDiscount) == null && intOrNull(f.usageLimit) == null) // pausing must always work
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
    minOrder: Math.max(0, Number(f.minOrder) || 0),
    minQty: intOrNull(f.minQty), maxOrder: numOrNull(f.maxOrder),
    maxDiscount: numOrNull(f.maxDiscount), usageLimit: intOrNull(f.usageLimit),
    perCustomerLimit: intOrNull(f.perCustomerLimit),
    active: f.active !== false && f.active !== 'false', startsAt, expiresAt,
    scope: JSON.stringify({
      productIds: idList(f.productIds), collectionIds: idList(f.collectionIds),
      excludeProductIds: idList(f.excludeProductIds), excludeSaleItems: !!f.excludeSaleItems,
      perItem: !!f.perItem, firstOrderOnly: !!f.firstOrderOnly,
      emails: idList(f.eligibleEmails).map((e: string) => e.toLowerCase().replace(/\.+$/, '')), countries,
    }),
    bxgy: JSON.stringify(kind === 'bxgy' ? {
      buyQty, getQty, getPercent,
      buyProductIds: idList(f.buyProductIds), getProductIds: idList(f.getProductIds),
      buyCollectionIds: idList(f.buyCollectionIds), getCollectionIds: idList(f.getCollectionIds),
    } : {}),
    combine: JSON.stringify({ product: !!f.combineProduct, order: !!f.combineOrder, shipping: !!f.combineShipping }),
  } };
}
