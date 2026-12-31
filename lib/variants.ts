// Product variants — shared parsing/derivation helpers (agent 030).
// Dashboard form format, one variant per line:
//   Title | Price | Stock | SKU | Weight kg | Compare-at | Image URL | Flags | Barcode
// e.g.  "Small | 1499 | 20 | SKU-S"  /  "Red / Large | 1999 | 5 | SKU-RL"
// Flags (comma list, optional): notrack, backorder, backorder-notify,
// default, inactive, noship. Price/stock fall back to the product's own
// price/stock when omitted/invalid, so a merchant can type just titles
// ("Small\nMedium\nLarge") and still get working, purchasable variants.
// Option axes/swatches/media live in lib/product-options.ts; the API derives
// Variant.optionValues from the title + Product.options on save.
import { isPurchasable } from './product-options';
import { parseStrictNumber, isOffValue, isOnValue } from './validation';

export type VariantInput = {
  title: string; price: number; stock: number; sku: string; barcode: string; weightKg: number;
  compareAt: number | null; image: string; trackStock: boolean;
  backorder: string; requiresShipping: boolean; active: boolean;
  isDefault: boolean; position: number;
};
export type VariantLike = {
  id?: string; title: string; price: number; stock: number; sku?: string; barcode?: string;
  weightKg?: number; compareAt?: number | null; image?: string;
  trackStock?: boolean; backorder?: string; requiresShipping?: boolean;
  active?: boolean; isDefault?: boolean; position?: number;
  optionValues?: string;
};

// B3: raised 50 -> 200 (honest cap, same on every plan; Shopify is 2,048).
export const MAX_VARIANTS = 200;
const variantDefaults = {
  compareAt: null, image: '', trackStock: true, backorder: 'deny',
  requiresShipping: true, active: true, isDefault: false, position: 0,
} as const;

const clampPrice = (n: number, fallback: number) =>
  Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : Math.max(0, fallback || 0);
const clampStock = (n: number) =>
  Number.isFinite(n) ? Math.min(1_000_000, Math.max(0, Math.floor(n))) : 0;

/** Barcode: GTIN-8/12/13/14 (check digit enforced), Code39-ish internal
 *  codes, or ISBN. Empty = none. Returns an error string or null. */
export function barcodeError(v: unknown): string | null {
  const b = String(v ?? '').trim();
  if (!b) return null;
  if (b.length > 64 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(b))
    return 'Barcode can use letters, numbers, dot, hyphen and underscore (max 64).';
  if (/^\d+$/.test(b) && [8, 12, 13, 14].includes(b.length)) {
    const digits = b.split('').map(Number);
    const check = digits.pop()!;
    const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
    if ((10 - (sum % 10)) % 10 !== check)
      return `Barcode ${b} has a wrong check digit for a ${b.length}-digit GTIN/EAN/UPC.`;
  }
  return null;
}
export const normalizeBarcode = (v: unknown): string =>
  barcodeError(v) ? '' : String(v ?? '').trim();

/** Parse the dashboard textarea into variant rows. Duplicate titles
 *  (case-insensitive) are dropped keeping the first, so the storefront
 *  picker and checkout never see two indistinguishable options. */
export function parseVariants(
  text: string,
  fallbackPrice: number,
  fallbackStock: number,
): VariantInput[] {
  const lines = (text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (!lines.length)
    return [{ title: 'Default', price: clampPrice(fallbackPrice, 0), stock: clampStock(fallbackStock), sku: '', barcode: '', weightKg: 0, ...variantDefaults }];
  const seen = new Set<string>();
  const out: VariantInput[] = [];
  for (const line of lines) {
    if (out.length >= MAX_VARIANTS) break;
    const [a, b, c, d, e, f, g, h, i] = line.split('|').map((s) => s.trim());
    const flags = new Set((h || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean));
    const title = (a || 'Default').slice(0, 100);
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    // Strict numerics (next51): price "0x10"=16, stock "5abc"=5,
    // weight "1e2"=100 manufactured values the seller never typed.
    const priceN = b === undefined || b === '' ? null : parseStrictNumber(b);
    const stockN = c === undefined || c === '' ? null : parseStrictNumber(c);
    const weightN = parseStrictNumber(e);
    const compareN = f ? parseStrictNumber(f) : null;
    out.push({
      title,
      price: priceN === null ? clampPrice(fallbackPrice, 0) : clampPrice(priceN, fallbackPrice),
      stock: c === undefined || c === '' ? clampStock(fallbackStock) : clampStock(stockN ?? NaN),
      sku: (d || '').slice(0, 100),
      barcode: normalizeBarcode(i || ''),
      weightKg: weightN !== null ? Math.min(1000, Math.max(0, weightN)) : 0,
      compareAt: compareN !== null && compareN > 0 ? clampPrice(compareN, 0) : null,
      image: (g || '').slice(0, 1000),
      trackStock: !flags.has('notrack'),
      backorder: flags.has('backorder-notify') ? 'allow_notify' : flags.has('backorder') ? 'allow' : 'deny',
      requiresShipping: !flags.has('noship'),
      active: !flags.has('inactive'),
      isDefault: flags.has('default'),
      position: out.length,
    });
  }
  return out.length ? out : [{ title: 'Default', price: clampPrice(fallbackPrice, 0), stock: clampStock(fallbackStock), sku: '', barcode: '', weightKg: 0, ...variantDefaults }];
}

/** Serialize variants back into the dashboard textarea format. A lone
 *  "Default" variant serializes to '' so simple products stay simple. */
const isOffFlag = isOffValue; // " FALSE "/"off" inactive variant stays inactive
export function variantFlags(v: VariantLike): string {
  const flags: string[] = [];
  // Wrong-type off flags ("false"/0 from imports/DTOs) were dropped
  // here, so a dashboard save resurrected inactive variants and
  // re-enabled shipping/tracking the seller had turned off.
  if (isOffFlag(v.trackStock)) flags.push('notrack');
  if (v.backorder === 'allow') flags.push('backorder');
  if (v.backorder === 'allow_notify') flags.push('backorder-notify');
  if (isOnValue(v.isDefault)) flags.push('default');
  if (isOffFlag(v.active)) flags.push('inactive');
  if (isOffFlag(v.requiresShipping)) flags.push('noship');
  return flags.join(',');
}
export function formatVariants(variants: VariantLike[] | undefined | null): string {
  if (!variants?.length) return '';
  if (variants.length === 1 && variants[0].title === 'Default' && !variants[0].barcode
    && !variantFlags(variants[0]) && !variants[0].weightKg && !variants[0].image) return '';
  const shown = variants.filter((v) => !(v.title === 'Default' && isOffFlag(v.active)));
  return [...shown].sort((a, b) => (a.position || 0) - (b.position || 0)).map((v) => {
    const base = `${v.title} | ${v.price} | ${v.stock} | ${v.sku || ''}`;
    const extra = [v.weightKg || '', v.compareAt || '', v.image || '', variantFlags(v), v.barcode || ''];
    while (extra.length && extra[extra.length - 1] === '') extra.pop();
    return extra.length ? `${base} | ${extra.join(' | ')}` : base;
  }).join('\n');
}

/** True when the product has real, customer-facing choices. */
export const hasRealVariants = (variants: VariantLike[] | undefined | null): boolean =>
  !!variants && variants.filter((v) => !isOffFlag(v.active)).length > 1;
export const activeVariants = <T extends VariantLike>(variants: T[] | undefined | null): T[] =>
  (variants || []).filter((v) => !isOffFlag(v.active))
    .sort((a, b) => (a.position || 0) - (b.position || 0));

export function variantPriceRange(
  variants: VariantLike[] | undefined | null,
  fallbackPrice: number,
): { min: number; max: number } {
  const active = activeVariants(variants);
  if (!active.length) return { min: fallbackPrice, max: fallbackPrice };
  const prices = active.map((v) => v.price);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export const totalVariantStock = (variants: VariantLike[] | undefined | null): number =>
  (variants || []).filter((v) => !isOffFlag(v.active) && !isOffFlag(v.trackStock))
    .reduce((sum, v) => sum + Math.max(0, v.stock || 0), 0);

/** First in-stock variant, else the first variant (so the picker still
 *  shows a selection and a truthful "Sold out" state). */
export function pickDefaultVariant<T extends VariantLike>(variants: T[] | undefined | null): T | undefined {
  if (!variants?.length) return undefined;
  const active = activeVariants(variants);
  return active.find((v) => v.isDefault && isPurchasable(v))
    || active.find((v) => isPurchasable(v)) || active[0] || variants[0];
}

/** dec29-next67: resolve an order item's variant TITLE snapshot to the
 *  variant row, fail-closed. Exact title match wins; an empty snapshot
 *  resolves only when the product has exactly one variant (checkout
 *  stores '' then). An unknown/renamed/legacy-empty title on a
 *  multi-variant product returns null = identity unknown: callers must
 *  NOT grant variant-scoped assets or move the product.stock mirror
 *  (the variant sum) in its place. No variants at all also returns
 *  null; callers distinguish that via variants.length === 0. */
export function resolveVariantByTitle<T extends { title: string }>(
  variants: T[] | undefined | null, title: unknown,
): T | null {
  const list = variants || [];
  const t = typeof title === 'string' ? title : '';
  if (t) return list.find((v) => v.title === t) || null;
  return list.length === 1 ? list[0] : null;
}
