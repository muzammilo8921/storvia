'use client';
import { useCallback, useEffect, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {isOffValue} from '@/lib/validation'; // dec30-next75b band variant snapshot
import { ProductCard } from '@/components/product-card';
import {
  recentKey, parseRecent, pushRecent, pruneRecent, removeRecent, RECENT_SHOW, type RecentEntry,
} from '@/lib/recently-viewed';

// Recently Viewed app — storefront pieces. Render these only when the store
// has the "recently" app installed: hasApp(store, 'recently').

function read(slug: string): RecentEntry[] {
  try { return parseRecent(localStorage.getItem(recentKey(slug))); } catch { return []; }
}
function write(slug: string, list: RecentEntry[]): boolean {
  try { const v=JSON.stringify(list); localStorage.setItem(recentKey(slug), v);
    return localStorage.getItem(recentKey(slug))===v; } catch { return false; }
} // dec29-next70: setItem khamosh no-op par bhi "save ho gaya" tha // dec29-next65: storage band par history saaf honay ka jhoot tha

/** Records a product view (newest first, de-duplicated, capped). Renders nothing. */
export function TrackRecent({ slug, product }: { slug: string; product: any }) {
  useEffect(() => {
    // dec30-next75b: memberOnly:'false' par history ruk jati thi, band
    // variant (active:'false') ki sasti qeemat snapshot ban jati thi,
    // object title '[object Object]' save hota tha.
    if (!product?.id || typeof product.id !== 'string' || product.memberOnly === true) return; // member DTO: no local snapshot
    const clean = { ...product,
      title: typeof product.title === 'string' ? product.title : '',
      price: Number.isFinite(Number(product.price)) && Number(product.price) >= 0 ? Number(product.price) : 0,
      image: typeof product.image === 'string' ? product.image : '',
      variants: (Array.isArray(product.variants) ? product.variants : [])
        .filter((v: any) => v && !isOffValue(v.active) && typeof v.price === 'number'
          && Number.isFinite(v.price) && v.price >= 0) };
    write(slug, pushRecent(read(slug), clean));
  }, [slug, product?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

type FreshProduct = { id: string; title: string; price: number; compareAt: number | null; image: string; stock: number; ratingAverage?: number; reviewCount?: number };

/** "Recently viewed" rail. Shows fresh server data; falls back to the stored
 *  snapshot if the resolver is unreachable. Deleted/archived products are
 *  pruned from history. Shoppers can clear their history. */
export function RecentlyViewed({ slug, currentId, currency, accent, wishlist, reviews, limit:rawLimit = RECENT_SHOW, heading:rawHeading = 'Abhi dekha tha (Recently viewed)' }: {
  slug: string; currentId?: string; currency: string; accent?: string; wishlist?: boolean; reviews?: boolean; limit?: number; heading?: string;
}) {
  const heading=typeof rawHeading==='string'&&rawHeading.trim()?rawHeading.trim().slice(0,80):'Abhi dekha tha (Recently viewed)';
  const limit=Math.min(12,Math.max(1,Math.floor(Number(rawLimit))||RECENT_SHOW));
  const [items, setItems] = useState<FreshProduct[]>([]);
  const [stale, setStale] = useState(false);
  const [staleReason, setStaleReason] = useState(''); // dec29-next63: har fail internet nahi
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearErr, setClearErr] = useState(''); // dec29-next65

  const load = useCallback(async () => {
    const history = read(slug);
    const wanted = history.filter(i => i.id !== currentId);
    if (wanted.length === 0) { setItems([]); return; }
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/recently-viewed`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: wanted.map(i => i.id) }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const data = await r.json();
      if (data.disabled===true) { setItems([]); return; } // dec30-next79: disabled:'false' rail chhupa deta tha
      if (data&&typeof data==='object'&&'ok' in data&&data.ok!==true) throw new Error('echo'); // dec30-next84: ok:'false' fresh samajh kar history prune ho jati thi
      // dec29-next70: ok lekin list nahi — fresh=[] samajh kar poori
      // history prune ho jati thi. Tay nahi = purani snapshot, history wahin.
      if (!Array.isArray(data.products)) throw new Error('echo');
      // dec29-next70: echo ulta/dohra/current/ajnabi — rail history ki
      // tarteeb par, sirf maangi hui cheezein, har ek ek dafa.
      const byId=new Map<string,FreshProduct>();
      for (const x of data.products) {
        if (!x||typeof x.id!=='string'||typeof x.title!=='string'||!x.title||byId.has(x.id)) continue;
        const price=Number(x.price); if (!Number.isFinite(price)||price<0) continue;
        byId.set(x.id,{id:x.id,title:x.title.slice(0,200),price,
          compareAt:Number.isFinite(Number(x.compareAt))&&Number(x.compareAt)>price?Number(x.compareAt):null,
          image:typeof x.image==='string'?x.image.slice(0,2000):'',
          ratingAverage:Number.isFinite(Number(x.ratingAverage))&&Number(x.ratingAverage)>=0&&Number(x.ratingAverage)<=5?Number(x.ratingAverage):undefined,
          reviewCount:Number.isFinite(Number(x.reviewCount))&&Number(x.reviewCount)>0?Math.floor(Number(x.reviewCount)):undefined,
          stock:Number.isFinite(Number(x.stock))?Math.max(0,Math.floor(Number(x.stock))):0}); // dec30-next84: object rating/negative reviews card gira dete thay
      }
      const fresh: FreshProduct[] = wanted.map(w=>byId.get(w.id)).filter(Boolean) as FreshProduct[];
      // Prune confirmed-gone products (keep the current product's entry).
      const keep = new Set(fresh.map(p => p.id));
      if (currentId) keep.add(currentId);
      const pruned = pruneRecent(history, keep);
      if (pruned.length !== history.length) write(slug, pruned);
      setStale(false); setStaleReason('');
      setItems(fresh.slice(0, limit));
    } catch (e:any) {
      const st=Number(String(e?.message||''));
      setStaleReason(st===429?'Bohat zyada koshish ho gayi hai — taaza qeemat abhi check nahi hui. Kuch minute ruk kar page dobara kholein.'
        :st===404?'Ye store link ab kaam nahi kar raha — taaza qeemat check nahi hui. Link bhejne walay se sahi link maang lein.'
        :st>=500?'Store ki taraf se masla hai — taaza qeemat check nahi hui. Thodi dair baad page dobara kholein.'
        :'Internet nahi mila — taaza qeemat check nahi hui.');
      // Offline / resolver down: show the snapshot rather than nothing,
      // but label it — snapshot price/stock may be old, never present
      // it as today's price.
      setStale(true);
      setItems(wanted.slice(0, limit).map(i => ({
        id: i.id, title: i.title, price: i.price, compareAt: null, image: i.image, stock: 0, // dec29-next58: stock:1 buyable jhoot tha; stale card sirf link hai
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
                onClick={() => { let ok=true; try { localStorage.removeItem(recentKey(slug));
                  ok=!localStorage.getItem(recentKey(slug)); } catch { ok=false; } // dec29-next70 saaf verify
                  if(ok){setItems([]);setClearErr('');}else setClearErr('History is browser mein save nahi ho rahi, is liye saaf nahi hui — private/incognito setting band karke dobara try karein. Paisay nahi katay.'); }}>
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
      {clearErr&&<p role="alert" style={{margin:'0 0 12px',color:'#b45309',fontWeight:600}}>{clearErr}</p>}
      {stale&&<p className="muted" role="status" style={{margin:'0 0 12px'}}>{staleReason||'Taaza qeemat check nahi hui —'} yeh purani dekhi hui cheezein hain, qeemat aur stock badal sakte hain (stock khatam bhi ho sakta hai). Product khol kar qeemat aur stock confirm kar lein.</p>}
      <div className="grid grid4">
        {items.map(p => (
          <div key={p.id} style={{ position: 'relative' }}>
            <ProductCard slug={slug} product={p} currency={currency} accent={accent} wishlist={wishlist===true} reviews={reviews===true} stale={stale} quickView={!stale} />
            <button type="button" aria-label={`${p.title} history se hata dein`}
              title="History se hata dein"
              onClick={() => { if(write(slug, removeRecent(read(slug), p.id))){setClearErr('');
                  setItems(prev => prev.filter(x => x.id !== p.id));}
                else setClearErr(`"${p.title}" history se nahi hat saka — is browser mein history save nahi ho rahi, private/incognito setting band karke dobara try karein. Paisay nahi katay.`); }}
              style={{ position: 'absolute', top: 6, left: 6, zIndex: 2, width: 52, height: 52, fontSize: 18,
                borderRadius: 999, border: '1px solid rgba(0,0,0,.08)', cursor: 'pointer',
                background: 'rgba(255,255,255,.85)', color: '#64748b', lineHeight: 1 }}>×</button>
          </div>))}
      </div>
    </section>
  );
}
