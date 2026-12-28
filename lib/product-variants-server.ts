// Server-side variant/options/media persistence (FEATURE-PARITY §01
// B1/B7/B18/B19/C1/C5). Used by the dashboard product POST/PATCH routes so
// both enforce identical rules. Client-safe parsing lives in
// lib/product-options.ts; this file touches Prisma.
import {
  parseOptions, parseMedia, normalizeOptions, normalizeMedia, optionValuesFor,
  type ProductOption,
} from './product-options';
import type { VariantInput } from './variants';

/** Normalise options/media on a product payload and keep the denormalized
 *  featured `image` in sync: first gallery image wins; a lone legacy image
 *  becomes the first gallery item. Mutates and returns the payload. */
export function prepareOptionsMedia(data: Record<string, any>, existing?: any): Record<string, any> {
  if ('options' in data) data.options = normalizeOptions(data.options);
  if ('media' in data) {
    const media = parseMedia(data.media);
    if (!media.length && data.image) media.push({ kind: 'image', url: data.image, alt: data.title || existing?.title || '' });
    data.media = normalizeMedia(media);
    const first = media.find((m) => m.kind === 'image');
    if (first) data.image = first.url;
    else if (!media.length && 'image' in data && !data.image) data.media = '[]';
  } else if (data.image && existing && !parseMedia(existing.media).length) {
    data.media = normalizeMedia([{ kind: 'image', url: data.image, alt: data.title || existing.title || '' }]);
  }
  return data;
}

/** Variant rows ready for Prisma: derive optionValues from axes + title,
 *  fall back to a media item tagged with the variant title for its image. */
export function variantRows(productId: string, parsed: VariantInput[], options: ProductOption[], mediaJson: unknown) {
  const media = parseMedia(mediaJson);
  return parsed.map((v) => ({
    productId, ...v,
    image: v.image || media.find((m) => m.kind === 'image' && m.variantTitle === v.title)?.url || '',
    optionValues: JSON.stringify(optionValuesFor(v as any, options)),
  }));
}

/** B7: SKUs unique per store (product + variant, case-insensitive).
 *  Returns the conflicting SKU or null. Empty SKUs never conflict. */
export async function skuConflict(
  prisma: any, storeId: string, skus: string[], excludeProductId?: string,
): Promise<string | null> {
  const wanted = [...new Set(skus.map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return null;
  if (wanted.length !== skus.map((s) => s.trim()).filter(Boolean).length) {
    const seen = new Set<string>();
    for (const s of skus) { const k = s.trim().toLowerCase(); if (k && seen.has(k)) return s.trim(); seen.add(k); }
  }
  const products = await prisma.product.findMany({
    where: { storeId, ...(excludeProductId ? { id: { not: excludeProductId } } : {}) },
    select: { sku: true, variants: { select: { sku: true } } },
  });
  const taken = new Set<string>();
  for (const p of products) {
    if (p.sku) taken.add(p.sku.trim().toLowerCase());
    for (const v of p.variants || []) if (v.sku) taken.add(v.sku.trim().toLowerCase());
  }
  const hit = wanted.find((s) => taken.has(s));
  return hit ? skus.find((s) => s.trim().toLowerCase() === hit) || hit : null;
}

/** Barcodes unique per store (case-insensitive), like SKUs. Empty never
 *  conflicts; duplicates inside the payload conflict with themselves. */
export async function barcodeConflict(
  prisma: any, storeId: string, barcodes: string[], excludeProductId?: string,
): Promise<string | null> {
  const clean = barcodes.map((s) => String(s || '').trim()).filter(Boolean);
  const wanted = [...new Set(clean.map((s) => s.toLowerCase()))];
  if (!wanted.length) return null;
  if (wanted.length !== clean.length) {
    const seen = new Set<string>();
    for (const s of clean) { const k = s.toLowerCase(); if (seen.has(k)) return s; seen.add(k); }
  }
  const rows = await prisma.variant.findMany({
    where: { barcode: { in: clean }, product: { storeId,
      ...(excludeProductId ? { id: { not: excludeProductId } } : {}) } },
    select: { barcode: true },
  }); // no .catch(() => []): a failed lookup read as "no conflict" and
  // duplicate barcodes saved (skuConflict sibling already throws)
  // SQLite/Postgres `in` is case-sensitive: also scan when nothing matched
  // exactly but a differently-cased barcode exists.
  const taken = new Set(rows.map((r: any) => String(r.barcode).toLowerCase()));
  if (!taken.size) {
    const all = await prisma.variant.findMany({
      where: { product: { storeId, ...(excludeProductId ? { id: { not: excludeProductId } } : {}) },
        NOT: { barcode: '' } },
      select: { barcode: true },
    });
    for (const r of all) taken.add(String(r.barcode).toLowerCase());
  }
  const hit = wanted.find((s) => taken.has(s));
  return hit ? clean.find((s) => s.toLowerCase() === hit) || hit : null;
}

/** B18/B19 stable variant identity: kept variants (matched by title,
 *  case-insensitive) are updated in place so their ids — and carts /
 *  wishlists referencing them — survive an edit. Removed variants are
 *  soft-disabled (active=false), never deleted, so order history and
 *  restock-by-title keep working; re-adding the title reactivates the row. */
export async function syncVariants(
  prisma: any, productId: string, parsed: VariantInput[],
  options: ProductOption[], mediaJson: unknown,
): Promise<void> {
  const rows = variantRows(productId, parsed, options, mediaJson);
  const existing = await prisma.variant.findMany({ where: { productId } });
  const byTitle = new Map<string, any>(existing.map((v: any) => [v.title.toLowerCase(), v]));
  const kept = new Set<string>();
  const ops: any[] = [];
  for (const row of rows) {
    const match = byTitle.get(row.title.toLowerCase());
    if (match) {
      kept.add(match.id);
      const { productId: _p, ...data } = row;
      ops.push(prisma.variant.update({ where: { id: match.id }, data }));
    } else {
      ops.push(prisma.variant.create({ data: row }));
    }
  }
  for (const v of existing) {
    if (!kept.has(v.id) && v.active !== false) {
      ops.push(prisma.variant.update({ where: { id: v.id }, data: { active: false, isDefault: false } }));
    }
  }
  if (ops.length) await prisma.$transaction(ops);
}

export { parseOptions };
