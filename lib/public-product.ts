/** Allowlisted product shape safe to serialize to storefront client
 *  components and public APIs (shop/search/upsell/quick-view/recent/
 *  wishlist). Never includes sku/barcode, review authorEmail, upsell/
 *  cross-sell ids, SEO/internal fields, thresholds, membership/digital
 *  config, store/collection ids or raw settings. Every public surface
 *  must pass rows through here instead of shipping the Prisma row. */
const iso = (v: any) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
export const publicStock = (stock: unknown, trackStock?: unknown) =>
  (Number(stock) > 0 || trackStock === false ? 99 : 0);
export function publicProduct(p: any) {
  if (!p) return p;
  const v = (x: any) => ({
    id: x.id, title: x.title, price: x.price, compareAt: x.compareAt ?? null,
    stock: publicStock(x.stock, x.trackStock), image: x.image || '', optionValues: x.optionValues || '{}',
    weightKg: x.weightKg || 0, trackStock: x.trackStock !== false,
    backorder: x.backorder || 'deny', requiresShipping: x.requiresShipping !== false,
    active: x.active !== false, isDefault: !!x.isDefault, position: x.position || 0,
  });
  return {
    id: p.id, slug: p.slug || '', title: p.title, price: p.price,
    compareAt: p.compareAt ?? null, stock: publicStock(p.stock, p.trackStock), image: p.image || '',
    media: p.media || '', kind: p.kind || 'physical',
    description: p.description || '', shortDescription: p.shortDescription || '',
    tags: p.tags || '', vendor: p.vendor || '', productType: p.productType || '',
    // Listing guard fields only (card hides unlisted/hidden/scheduled);
    // no internal config rides along with them.
    status: p.status || 'active', visibility: p.visibility || 'visible',
    publishAt: iso(p.publishAt), memberOnly: !!p.memberOnly,
    reviewsEnabled: p.reviewsEnabled !== false,
    preorderReleaseAt: iso(p.preorderReleaseAt),
    weightKg: p.weightKg || 0, requiresShipping: p.requiresShipping !== false,
    trackStock: p.trackStock !== false, backorder: p.backorder || 'deny',
    options: p.options || '', featured: !!p.featured,
    collectionSlug: p.collectionSlug || (typeof p.collection === 'object' ? p.collection?.slug : '') || '',
    collection: p.collection && typeof p.collection === 'object'
      ? { slug: p.collection.slug || '', title: p.collection.title || '' } : null,
    createdAt: iso(p.createdAt),
    ratingAverage: typeof p.ratingAverage === 'number' ? p.ratingAverage : undefined,
    reviewCount: typeof p.reviewCount === 'number' ? p.reviewCount : undefined,
    variants: (Array.isArray(p.variants) ? p.variants.filter((x: any) => x && typeof x === 'object') : []).map(v),
    reviews: (Array.isArray(p.reviews) ? p.reviews.filter((r: any) => r && typeof r === 'object') : []).map((r: any) => ({ rating: Number(r.rating) || 0 })),
  };
}
export const publicProducts = (rows: any[]) => (rows || []).map(publicProduct);
