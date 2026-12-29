'use client';
import { useCallback, useEffect, useState } from 'react';
import { ProductCard } from '@/components/product-card';
import {
  recentKey, parseRecent, pushRecent, pruneRecent, removeRecent, RECENT_SHOW, type RecentEntry,
} from '@/lib/recently-viewed';

// Recently Viewed app — storefront pieces. Render these only when the store
// has the "recently" app installed: hasApp(store, 'recently').

function read(slug: string): RecentEntry[] {
  try { return parseRecent(localStorage.getItem(recentKey(slug))); } catch { return []; }
}
function write(slug: string, list: RecentEntry[]) {
  try { localStorage.setItem(recentKey(slug), JSON.stringify(list)); } catch {}
}

/** Records a product view (newest first, de-duplicated, capped). Renders nothing. */
export function TrackRecent({ slug, product }: { slug: string; product: any }) {
  useEffect(() => {
    if (!product?.id || product.memberOnly) return; // member DTO: no local snapshot
    write(slug, pushRecent(read(slug), product));
  }, [slug, product?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

type FreshProduct = { id: string; title: string; price: number; compareAt: number | null; image: string; stock: number; ratingAverage?: number; reviewCount?: number };

/** "Recently viewed" rail. Shows fresh server data; falls back to the stored
 *  snapshot if the resolver is unreachable. Deleted/archived products are
 *  pruned from history. Shoppers can clear their history. */
export function RecentlyViewed({ slug, currentId, currency, accent, wishlist, reviews, limit = RECENT_SHOW, heading = 'Abhi dekha tha (Recently viewed)' }: {
  slug: string; currentId?: string; currency: string; accent?: string; wishlist?: boolean; reviews?: boolean; limit?: number; heading?: string;
}) {
  const [items, setItems] = useState<FreshProduct[]>([]);
  const [stale, setStale] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    const history = read(slug);
    const wanted = history.filter(i => i.id !== currentId);
    if (wanted.length === 0) { setItems([]); return; }
    try {
      const r = await fetch(`/api/s/${slug}/recently-viewed`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: wanted.map(i => i.id) }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const data = await r.json();
      if (data.disabled) { setItems([]); return; }
      const fresh: FreshProduct[] = Array.isArray(data.products) ? data.products : [];
      // Prune confirmed-gone products (keep the current product's entry).
      const keep = new Set(fresh.map(p => p.id));
      if (currentId) keep.add(currentId);
      const pruned = pruneRecent(history, keep);
      if (pruned.length !== history.length) write(slug, pruned);
      setStale(false);
      setItems(fresh.slice(0, limit));
    } catch {
      // Offline / resolver down: show the snapshot rather than nothing,
      // but label it — snapshot price/stock may be old, never present
      // it as today's price.
      setStale(true);
      setItems(wanted.slice(0, limit).map(i => ({
        id: i.id, title: i.title, price: i.price, compareAt: null, image: i.image, stock: 1,
      })));
    }
  }, [slug, currentId, limit]);

  useEffect(() => { load(); }, [load]);
  // Keep tabs in sync when history changes elsewhere.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === recentKey(slug)) load(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [slug, load]);

  if (items.length === 0) return null;
  return (
    <section style={{ marginTop: 50 }} aria-label={heading}>
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h2>{heading}</h2>
        {confirmClear
          ? <span className="row" style={{gap:8}}>
              <button type="button" className="btn secondary" style={{minHeight:52}}
                onClick={() => { try { localStorage.removeItem(recentKey(slug)); } catch {} setItems([]); }}>
                Haan, history saaf karein
              </button>
              <button type="button" className="btn secondary" style={{minHeight:52}} onClick={() => setConfirmClear(false)}>
                Nahi, rehne dein
              </button>
            </span>
          : <button type="button" className="btn secondary" style={{minHeight:52}}
              onClick={() => setConfirmClear(true)}>
              History saaf karein
            </button>}
      </div>
      {stale&&<p className="muted" role="status" style={{margin:'0 0 12px'}}>Internet nahi mila — yeh purani dekhi hui cheezein hain, qeemat aur stock badal sakte hain (stock khatam bhi ho sakta hai). Product khol kar qeemat aur stock confirm kar lein.</p>}
      <div className="grid grid4">
        {items.map(p => (
          <div key={p.id} style={{ position: 'relative' }}>
            <ProductCard slug={slug} product={p} currency={currency} accent={accent} wishlist={wishlist} reviews={reviews} />
            <button type="button" aria-label={`${p.title} history se hata dein`}
              title="History se hata dein"
              onClick={() => { write(slug, removeRecent(read(slug), p.id));
                setItems(prev => prev.filter(x => x.id !== p.id)); }}
              style={{ position: 'absolute', top: 6, left: 6, zIndex: 2, width: 52, height: 52, fontSize: 18,
                borderRadius: 999, border: '1px solid rgba(0,0,0,.08)', cursor: 'pointer',
                background: 'rgba(255,255,255,.85)', color: '#64748b', lineHeight: 1 }}>×</button>
          </div>))}
      </div>
    </section>
  );
}
