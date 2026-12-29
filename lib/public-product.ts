/** Allowlisted product shape safe to serialize to storefront client
 *  components and public APIs (shop/search/upsell/quick-view/recent/
 *  wishlist). Never includes sku/barcode, review authorEmail, upsell/
 *  cross-sell ids, SEO/internal fields, thresholds, membership/digital
 *  config, store/collection ids or raw settings. Every public surface
 *  must pass rows through here instead of shipping the Prisma row. */
import {isOffValue,isOnValue,parseStrictNumber} from './validation';
// String/Date only (next51): publishAt:true/[] read as the epoch =
// scheduled product published now; [iso] manufactured a date.
const iso = (v: any) => {
  if (!v) return null;
  if (!(v instanceof Date) && typeof v !== 'string') return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
// dec28-next27: bucket, not binary — exact only when low (<=5, the
// "sirf X bache" truth the buy box/wishlist already show), 99 above
// that, 0 sold out. Binary 99/0 here destroyed the low-stock cap
// downstream: product page bucketed again (99 stays 99), so qty
// selectors allowed 99 of a 3-stock variant and checkout bounced.
export const publicStock = (stock: unknown, trackStock?: unknown) => {
  if (isOffValue(trackStock)) return 99;
  const n = parseStrictNumber(stock) || 0;
  return n <= 0 ? 0 : n <= 5 ? n : 99;
};
const notOff=(v:any)=>!isOffValue(v); // " FALSE "/"off" stays off in the DTO
const backorderOf=(v:any)=>v==='allow'||v==='allow_notify'?v:'deny';
export function publicProduct(p: any) {
  if (!p) return p;
  const v = (x: any) => ({
    id: x.id, title: x.title, price: x.price, compareAt: x.compareAt ?? null,
    stock: publicStock(x.stock, x.trackStock), image: x.image || '', optionValues: x.optionValues || '{}',
    weightKg: x.weightKg || 0, trackStock: notOff(x.trackStock),
    backorder: backorderOf(x.backorder), requiresShipping: notOff(x.requiresShipping),
    active: notOff(x.active), isDefault: isOnValue(x.isDefault), position: x.position || 0,
  });
  return {
    id: p.id, slug: p.slug || '', title: p.title, price: p.price,
    compareAt: p.compareAt ?? null, stock: publicStock(p.stock, p.trackStock), image: p.image || '',
    media: p.media || '', kind: p.kind || 'physical',
    description: p.description || '', shortDescription: p.shortDescription || '',
    tags: p.tags || '', vendor: p.vendor || '', productType: p.productType || '',
    // Listing guard fields only (card hides unlisted/hidden/scheduled);
    // no internal config rides along with them. Normalise trim/case and
    // fail closed on unknown (next51): status:" DRAFT " / unknown read
    // as active, visibility:"hidden " as visible in card guards.
    status: (()=>{const s=typeof p.status==='string'?p.status.trim().toLowerCase():'';
      return ['active','draft','archived'].includes(s)?s:'draft'})(),
    visibility: (()=>{const s=typeof p.visibility==='string'?p.visibility.trim().toLowerCase():'';
      return ['visible','unlisted','hidden'].includes(s)?s:'hidden'})(),
    publishAt: iso(p.publishAt), memberOnly: isOnValue(p.memberOnly),
    reviewsEnabled: notOff(p.reviewsEnabled),
    preorderReleaseAt: iso(p.preorderReleaseAt),
    // dec28-next33: deposit % rides the DTO so card/quick-view/buy-box
    // name the advance immediately — it lived only behind a client
    // fetch, so first paint (or a failed fetch) sold the full price.
    preorderDepositPercent: typeof p.preorderDepositPercent==='number'?p.preorderDepositPercent:null,
    // dec28-next34: derived bundle availability (bucketed like stock);
    // null = untracked components, undefined = not a bundle/not fetched.
    bundleAvailable: p.kind==='bundle'&&p.bundleAvailable!==undefined
      ?(p.bundleAvailable===null?null:publicStock(p.bundleAvailable)):undefined,
    weightKg: p.weightKg || 0, requiresShipping: notOff(p.requiresShipping),
    trackStock: notOff(p.trackStock), backorder: backorderOf(p.backorder),
    options: p.options || '', featured: isOnValue(p.featured), // "false" was featured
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
