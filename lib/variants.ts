// Product variants — shared parsing/derivation helpers (agent 030).
// Dashboard form format, one variant per line:  Title | Price | Stock | SKU
// e.g.  "Small | 1499 | 20 | SKU-S"  /  "Red / Large | 1999 | 5 | SKU-RL"
// Price/stock fall back to the product's own price/stock when omitted/invalid,
// so a merchant can type just titles ("Small\nMedium\nLarge") and still get
// working, purchasable variants. No schema change: Variant{title,price,stock,sku}.

export type VariantInput = { title: string; price: number; stock: number; sku: string };
export type VariantLike = { id?: string; title: string; price: number; stock: number; sku?: string };

export const MAX_VARIANTS = 50;

const clampPrice = (n: number, fallback: number) =>
  Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : Math.max(0, fallback || 0);
const clampStock = (n: number) =>
  Number.isFinite(n) ? Math.min(1_000_000, Math.max(0, Math.floor(n))) : 0;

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
    return [{ title: 'Default', price: clampPrice(fallbackPrice, 0), stock: clampStock(fallbackStock), sku: '' }];
  const seen = new Set<string>();
  const out: VariantInput[] = [];
  for (const line of lines) {
    if (out.length >= MAX_VARIANTS) break;
    const [a, b, c, d] = line.split('|').map((s) => s.trim());
    const title = (a || 'Default').slice(0, 100);
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      price: b === undefined || b === '' ? clampPrice(fallbackPrice, 0) : clampPrice(Number(b), fallbackPrice),
      stock: c === undefined || c === '' ? clampStock(fallbackStock) : clampStock(parseInt(c, 10)),
      sku: (d || '').slice(0, 100),
    });
  }
  return out.length ? out : [{ title: 'Default', price: clampPrice(fallbackPrice, 0), stock: clampStock(fallbackStock), sku: '' }];
}

/** Serialize variants back into the dashboard textarea format. A lone
 *  "Default" variant serializes to '' so simple products stay simple. */
export function formatVariants(variants: VariantLike[] | undefined | null): string {
  if (!variants?.length) return '';
  if (variants.length === 1 && variants[0].title === 'Default') return '';
  return variants.map((v) => `${v.title} | ${v.price} | ${v.stock} | ${v.sku || ''}`).join('\n');
}

/** True when the product has real, customer-facing choices. */
export const hasRealVariants = (variants: VariantLike[] | undefined | null): boolean =>
  !!variants && variants.length > 1;

export function variantPriceRange(
  variants: VariantLike[] | undefined | null,
  fallbackPrice: number,
): { min: number; max: number } {
  if (!variants?.length) return { min: fallbackPrice, max: fallbackPrice };
  const prices = variants.map((v) => v.price);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export const totalVariantStock = (variants: VariantLike[] | undefined | null): number =>
  (variants || []).reduce((sum, v) => sum + Math.max(0, v.stock || 0), 0);

/** First in-stock variant, else the first variant (so the picker still
 *  shows a selection and a truthful "Sold out" state). */
export function pickDefaultVariant<T extends VariantLike>(variants: T[] | undefined | null): T | undefined {
  if (!variants?.length) return undefined;
  return variants.find((v) => v.stock > 0) || variants[0];
}
