// Recently Viewed app ("recently" in lib/apps.ts) — shared pure helpers.
// History lives in the shopper's browser, keyed per store so it never leaks
// across stores. Entries keep a small snapshot as an offline fallback, but the
// rail always re-resolves ids against the database (see
// app/api/s/[slug]/recently-viewed/route.ts) so prices/titles stay fresh and
// deleted or archived products are pruned instead of linking to a 404.
export const RECENTLY_APP_KEY = 'recently';
export const RECENT_MAX = 12; // stored history cap
export const RECENT_SHOW = 4; // default rail size
export const RECENT_TTL_MS = 90 * 24 * 60 * 60 * 1000; // forget after 90 days

export type RecentEntry = {
  id: string;
  title: string;
  price: number;
  image: string;
  viewedAt: number;
};

export const recentKey = (slug: string) => `storvia-recent-${slug}`;

const isEntry = (v: any): v is RecentEntry =>
  !!v && typeof v === 'object' &&
  typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 64 &&
  typeof v.title === 'string' &&
  typeof v.price === 'number' && Number.isFinite(v.price) && v.price >= 0;

/** Parse stored JSON (incl. legacy entries without viewedAt), validating,
 *  de-duplicating (newest wins), expiring old entries and capping length. */
export function parseRecent(raw: string | null | undefined, now = Date.now()): RecentEntry[] {
  let arr: any;
  try { arr = JSON.parse(raw || '[]'); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: RecentEntry[] = [];
  for (const v of arr) {
    if (!isEntry(v) || seen.has(v.id)) continue;
    const viewedAt = typeof v.viewedAt === 'number' && Number.isFinite(v.viewedAt) ? v.viewedAt : now;
    if (now - viewedAt > RECENT_TTL_MS) continue;
    seen.add(v.id);
    out.push({ id: v.id, title: v.title.slice(0, 200), price: v.price, image: typeof v.image === 'string' ? v.image : '', viewedAt });
    if (out.length >= RECENT_MAX) break;
  }
  return out;
}

/** Return a new history with `product` moved to the front. */
export function pushRecent(list: RecentEntry[], product: any, now = Date.now()): RecentEntry[] {
  if (!product || typeof product.id !== 'string' || !product.id) return list;
  // dec28-next25: offline snapshot price = cheapest purchasable variant
  // (virtual/preorder: cheapest variant), never the base price nobody pays.
  const vs=(Array.isArray(product.variants)?product.variants:[])
    .filter((v:any)=>v&&v.active!==false&&typeof v.price==='number');
  const virtual=['digital','membership'].includes(product.kind)
    ||(!!product.preorderReleaseAt&&new Date(product.preorderReleaseAt)>new Date());
  const bc=product.kind==='bundle'&&product.bundleAvailable!==undefined
    ?(product.bundleAvailable===null?99:Number(product.bundleAvailable)||0):undefined;
  const buyable=vs.filter((v:any)=>virtual||(bc!==undefined?bc>0:v.trackStock===false
    ||(v.backorder==='allow'||v.backorder==='allow_notify')||v.stock>0));
  const snap=buyable.length?Math.min(...buyable.map((v:any)=>v.price))
    :vs.length?Math.min(...vs.map((v:any)=>v.price)):Number(product.price)||0;
  const entry: RecentEntry = {
    id: product.id,
    title: String(product.title || '').slice(0, 200),
    price: snap,
    image: typeof product.image === 'string' ? product.image : '',
    viewedAt: now,
  };
  return [entry, ...list.filter(i => i.id !== entry.id)].slice(0, RECENT_MAX);
}

/** Drop ids the server confirmed are gone/archived; keep everything else. */
export function pruneRecent(list: RecentEntry[], keepIds: Set<string>): RecentEntry[] {
  return list.filter(i => keepIds.has(i.id));
}

/** Remove one entry (shopper tidying their history). */
export function removeRecent(list: RecentEntry[], id: string): RecentEntry[] {
  return list.filter(i => i.id !== id);
}
