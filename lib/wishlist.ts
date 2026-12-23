// Wishlist app — shared pure helpers. History lives in the shopper's
// browser, keyed per store; entries may pin a variant. The wishlist page
// re-resolves ids against the DB (app/api/s/[slug]/wishlist) so prices,
// stock and variant availability are always fresh — it no longer ships
// the store's whole catalog to the browser.
export const WISH_MAX = 100;
export type WishItem = {
  id: string; title: string; price: number; image: string;
  variantId?: string; variantTitle?: string; addedAt?: number;
};
export const wishKey = (slug: string) => `storvia-wishlist-${slug}`;
export const wishItemKey = (i: { id: string; variantId?: string }) => `${i.id}:${i.variantId || ''}`;

const isItem = (v: any): v is WishItem =>
  !!v && typeof v === 'object' &&
  typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 64 &&
  typeof v.title === 'string' &&
  typeof v.price === 'number' && Number.isFinite(v.price) && v.price >= 0;

/** Parse stored JSON, validating, de-duplicating (product+variant), capping. */
export function parseWishlist(raw: string | null | undefined): WishItem[] {
  let arr: any;
  try { arr = JSON.parse(raw || '[]'); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>(); const out: WishItem[] = [];
  for (const v of arr) {
    if (!isItem(v)) continue;
    const item: WishItem = {
      id: v.id, title: v.title.slice(0, 200), price: v.price,
      image: typeof v.image === 'string' ? v.image : '',
      variantId: typeof v.variantId === 'string' && v.variantId.length <= 64 ? v.variantId : undefined,
      variantTitle: typeof v.variantTitle === 'string' ? v.variantTitle.slice(0, 120) : undefined,
      addedAt: typeof v.addedAt === 'number' && Number.isFinite(v.addedAt) ? v.addedAt : undefined,
    };
    const k = wishItemKey(item);
    if (seen.has(k)) continue;
    seen.add(k); out.push(item);
    if (out.length >= WISH_MAX) break;
  }
  return out;
}

export function toggleWishItem(list: WishItem[], product: any, now = Date.now()): { list: WishItem[]; on: boolean } {
  const variantId = typeof product?.variantId === 'string' && product.variantId ? product.variantId : undefined;
  const k = wishItemKey({ id: product?.id, variantId });
  if (list.some(i => wishItemKey(i) === k)) return { list: list.filter(i => wishItemKey(i) !== k), on: false };
  const item: WishItem = {
    id: product.id, title: String(product.title || '').slice(0, 200),
    price: Number(product.price) || 0, image: typeof product.image === 'string' ? product.image : '',
    variantId, variantTitle: product.variantTitle ? String(product.variantTitle).slice(0, 120) : undefined,
    addedAt: now,
  };
  return { list: [...list, item].slice(-WISH_MAX), on: true };
}

/** Shareable wishlist link payload: product ids (+variant) only, no prices. */
export function encodeWishShare(items: WishItem[]): string {
  return items.slice(0, WISH_MAX)
    .map(i => i.variantId ? `${i.id}~${i.variantId}` : i.id).join(',');
}
export function decodeWishShare(raw: string | null | undefined): { id: string; variantId?: string }[] {
  if (!raw) return [];
  const seen = new Set<string>(); const out: { id: string; variantId?: string }[] = [];
  for (const part of raw.split(',')) {
    const [id, variantId] = part.trim().split('~');
    if (!id || id.length > 64 || (variantId && variantId.length > 64)) continue;
    const k = `${id}:${variantId || ''}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push({ id, variantId: variantId || undefined });
    if (out.length >= WISH_MAX) break;
  }
  return out;
}

export type WishSort = 'saved' | 'price-asc' | 'price-desc' | 'title' | 'drops';
export function sortWishlist<T extends { title: string; price: number; savedPrice?: number; addedAt?: number }>(
  items: T[], sort: WishSort): T[] {
  const arr = [...items];
  switch (sort) {
    case 'price-asc': return arr.sort((a, b) => a.price - b.price);
    case 'price-desc': return arr.sort((a, b) => b.price - a.price);
    case 'title': return arr.sort((a, b) => a.title.localeCompare(b.title));
    case 'drops': return arr.sort((a, b) => ((b.savedPrice ?? b.price) - b.price) - ((a.savedPrice ?? a.price) - a.price));
    default: return arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }
}
