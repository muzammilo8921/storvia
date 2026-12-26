'use client';
// Feature Center: INDEX ONLY — search, pin, Open-link. No controls,
// toggles or settings of its own; every control lives on the linked
// module page. Counting: each entry is one distinct named outcome,
// counted once (see lib/features-catalog.ts). Owner portal indexes
// 1000 = 800 seller + 200 owner; seller panel indexes its 800.
import {useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {FEATURE_CATEGORIES, FEATURES, featureHref, type FeatureAudience} from '@/lib/features-catalog';

export function FeatureCenter({audience, slug, initialCat = 'all'}:
  {audience: FeatureAudience | 'all'; slug?: string; initialCat?: string}) {
  const cats = FEATURE_CATEGORIES.filter(c => audience === 'all' || c.audience === audience);
  const all = FEATURES.filter(f => audience === 'all' || f.audience === audience);
  const [cat, setCat] = useState(cats.some(c => c.id === initialCat) ? initialCat : 'all');
  const [q, setQ] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pins, setPins] = useState<string[]>([]);
  const [limit, setLimit] = useState(60);
  const pinKey = `storvia-feature-pins-${audience}`;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(pinKey) || '[]');
      // Drop pins from older catalogues whose ids no longer exist.
      const valid = new Set(all.map(f => f.id));
      setPins(Array.isArray(saved) ? saved.filter((id): id is string =>
        typeof id === 'string' && valid.has(id)) : []);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);
  const togglePin = (id: string) => setPins(prev => {
    const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
    try { localStorage.setItem(pinKey, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  useEffect(() => { setLimit(60); }, [q, cat, pinnedOnly]);
  const query = q.trim().toLowerCase();
  const visible = useMemo(() => all.filter(f =>
    (cat === 'all' || f.category === cat) &&
    (!pinnedOnly || pins.includes(f.id)) &&
    (!query || `${f.name} ${f.categoryLabel}`.toLowerCase().includes(query))),
  [all, cat, pinnedOnly, pins, query]);
  const shown = visible.slice(0, limit);
  const perCat = cats[0]?.items.length ?? 0;

  // Blank-proof: no reveal/animation gate on this index — content is
  // visible in SSR and first paint even if JS/hydration is slow.
  return (
    <div style={{opacity: 1, visibility: 'visible', animation: 'none', minWidth: 0}}>
      <p className="muted" style={{margin: '4px 0 14px', maxWidth: 720}}>
        Find anything in your {audience === 'all' ? 'seller panel and owner portal' : 'store'}.
        Search, pick a category, or pin {'★'} the ones you use often — <b>Open</b> takes you
        to the page where that setting actually lives. ({all.length} entries
        {audience === 'all' ? ` = ${FEATURES.filter(f => f.audience === 'seller').length} seller + ${FEATURES.filter(f => f.audience === 'owner').length} owner` : ''};
        an index, not {all.length} separate screens.)
      </p>
      <noscript><p className="card" role="status">Search and pinning need JavaScript,
        but every feature below is listed and its Open link works without it.</p></noscript>
      {all.length === 0 && <div className="card" role="alert" style={{padding: 16, marginBottom: 12}}>
        <b>Features could not load.</b>
        <p className="muted" style={{margin: '6px 0 10px'}}>Your store and data are safe. Reload this page — if it stays empty, contact support.</p>
        <button type="button" className="btn" style={{minHeight: 48}}
          onClick={() => window.location.reload()}>Reload page</button>
      </div>}
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', marginBottom: 14}}>
        <label style={{flex: '1 1 220px', maxWidth: 360, margin: 0}}>Search
          <input className="input" type="search" aria-label="Search features"
            placeholder="e.g. discount, shipping, theme…" value={q}
            onChange={e => setQ(e.target.value)} style={{minHeight: 48}} /></label>
        <label style={{flex: '1 1 200px', maxWidth: 320, margin: 0}}>Category
          <select className="input" aria-label="Feature category" value={cat}
            onChange={e => setCat(e.target.value)} style={{minHeight: 48}}>
            <option value="all">All categories · {all.length}</option>
            {cats.map(c => <option key={c.id} value={c.id}>
              {c.label} · {c.items.length}{audience === 'all' ? ` · ${c.audience === 'seller' ? 'Seller' : 'Owner'}` : ''}
            </option>)}
          </select></label>
        <button type="button" className={pinnedOnly ? 'btn' : 'btn secondary'} aria-pressed={pinnedOnly}
          onClick={() => setPinnedOnly(v => !v)} style={{minHeight: 48}}>
          ★ Pinned ({pins.length})
        </button>
        <span className="muted" role="status" style={{paddingBottom: 12}}>
          {visible.length === all.length ? `${all.length} features` : `${visible.length} of ${all.length} features`}</span>
      </div>
      {shown.length === 0 && <div className="card" role="status" style={{padding: 16}}>
        <b>No feature matches that.</b>
        <p className="muted" style={{margin: '6px 0 10px'}}>Try a shorter search, another category, or turn Pinned off. Nothing is broken.</p>
        <button type="button" className="btn secondary" style={{minHeight: 44}}
          onClick={() => { setQ(''); setCat('all'); setPinnedOnly(false); }}>Show all features</button>
      </div>}
      <div aria-label="Feature list"
        style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(230px,100%),1fr))', gap: 10}}>
        {shown.map(f => (
          <div key={f.id} className="card" style={{padding: 14, display: 'flex', flexDirection: 'column', gap: 8}}>
            <div style={{display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start'}}>
              <strong style={{fontSize: 14}}>{f.name}</strong>
              <button type="button" aria-label={pins.includes(f.id) ? `Unpin ${f.name}` : `Pin ${f.name}`}
                aria-pressed={pins.includes(f.id)} onClick={() => togglePin(f.id)}
                style={{background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, minWidth: 44, minHeight: 44, margin: -8,
                  color: pins.includes(f.id) ? '#4d7c0f' : '#5b6472'}}>
                {pins.includes(f.id) ? '★' : '☆'}
              </button>
            </div>
            <span className="muted" style={{fontSize: 12}}>
              {f.categoryLabel} · {f.audience === 'seller' ? 'Seller panel' : 'Owner portal'}
            </span>
            <Link href={featureHref(f, slug)} className="btn secondary" aria-label={`Open: ${f.name}`}
              style={{marginTop: 'auto', textAlign: 'center', minHeight: 44}}>Open →</Link>
          </div>
        ))}
      </div>
      {visible.length > shown.length && (
        <div style={{marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center'}}>
          <button type="button" className="btn secondary" style={{minHeight: 48}}
            onClick={() => setLimit(l => l + 60)}>
            Show more · {visible.length - shown.length} left</button>
          <span className="muted" role="status">{shown.length} of {visible.length} shown</span>
        </div>
      )}
    </div>
  );
}
