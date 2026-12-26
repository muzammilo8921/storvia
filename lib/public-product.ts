/** Allowlisted product shape safe to serialize to storefront client
 *  components. Never includes reviews (authorEmail), sku/barcode,
 *  thresholds, upsell ids, SEO/internal fields or raw settings. */
export function publicProduct(p: any) {
  if (!p) return p;
  const v = (x: any) => ({
    id: x.id, title: x.title, price: x.price, compareAt: x.compareAt ?? null,
    stock: x.stock, image: x.image || '', optionValues: x.optionValues || '{}',
    weightKg: x.weightKg || 0, trackStock: x.trackStock !== false,
    backorder: x.backorder || 'deny', requiresShipping: x.requiresShipping !== false,
    active: x.active !== false, isDefault: !!x.isDefault, position: x.position || 0,
  });
  return {
    id: p.id, slug: p.slug || '', title: p.title, price: p.price,
    compareAt: p.compareAt ?? null, stock: p.stock, image: p.image || '',
    media: p.media || '', kind: p.kind || 'physical',
    preorderReleaseAt: p.preorderReleaseAt ?? null,
    weightKg: p.weightKg || 0, requiresShipping: p.requiresShipping !== false,
    trackStock: p.trackStock !== false, backorder: p.backorder || 'deny',
    options: p.options || '', featured: !!p.featured,
    variants: (p.variants || []).map(v),
    reviews: (p.reviews || []).map((r: any) => ({rating: r.rating})),
  };
}
export const publicProducts = (rows: any[]) => (rows || []).map(publicProduct);
