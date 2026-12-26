'use client';
// Feature Center: INDEX ONLY — search, pin, Open-link. No controls,
// toggles or settings of its own; every control lives on the linked
// module page. Counting: each entry is one distinct named outcome,
// counted once (see lib/features-catalog.ts). Owner portal indexes
// 1000 = 800 seller + 200 owner; seller panel indexes its 800.
import {useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent} from 'react';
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
  const pinKey = `storvia-feature-pins-${audience}`;
  const tabIds = ['all', ...cats.map(c => c.id)];
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const onTabKey = (e: ReactKeyboardEvent, j: number) => {
    const last = tabIds.length - 1; let n: number | null = null;
    if (e.key === 'ArrowRight') n = j === last ? 0 : j + 1;
    else if (e.key === 'ArrowLeft') n = j === 0 ? last : j - 1;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = last;
    if (n === null) return;
    e.preventDefault(); setCat(tabIds[n]); tabRefs.current[n]?.focus();
  };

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
  const [limit, setLimit] = useState(60);
  const shown = visible.slice(0, limit);
  const perCat = cats[0]?.items.length ?? 0;

  // Blank-proof: no reveal/animation gate on this index — content is
  // visible in SSR and first paint even if JS/hydration is slow.
  return (
    <div style={{opacity: 1, visibility: 'visible', animation: 'none', minWidth: 0}}>
      <p className="muted" style={{margin: '4px 0 14px'}}>
        {audience === 'all'
          ? <>{all.length} indexed outcomes = {FEATURES.filter(f => f.audience === 'seller').length} seller + {FEATURES.filter(f => f.audience === 'owner').length} owner · {cats.length} categories × {perCat} distinct
              index entries, har ek sirf ek dafa counted — ye alag-alag verified controls ka count nahi hai.
              Seller wale outcomes store select karke khulte hain.</>
          : <>{all.length} indexed outcomes · {cats.length} categories × {perCat} distinct index entries,
              har ek sirf ek dafa counted — ye alag-alag verified controls ka count nahi hai.</>}
        {' '}Search, pin, Open — asal control linked page par hai.
      </p>
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12}}>
        <input className="input" type="search" aria-label="Search features"
          placeholder={`Search ${all.length} outcomes…`} value={q}
          onChange={e => setQ(e.target.value)} style={{maxWidth: 340, flex: '1 1 220px'}} />
        <button type="button" className="btn" aria-pressed={pinnedOnly}
          onClick={() => setPinnedOnly(v => !v)}
          style={pinnedOnly ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
          ★ Pinned ({pins.length})
        </button>
        <span className="muted" role="status">{visible.length} outcomes</span>
      </div>
      <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16}} role="tablist" aria-label="Feature categories">
        <button type="button" role="tab" id="sv-feat-tab-all" aria-controls="sv-feat-panel"
          aria-selected={cat === 'all'} tabIndex={cat === 'all' ? 0 : -1} className="btn"
          ref={el => { tabRefs.current[0] = el; }}
          onClick={() => setCat('all')} onKeyDown={e => onTabKey(e, 0)}
          style={cat === 'all' ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
          All · {all.length}
        </button>
        {cats.map((c, j) => (
          <button key={c.id} type="button" role="tab" id={`sv-feat-tab-${c.id}`}
            aria-controls="sv-feat-panel" aria-selected={cat === c.id}
            tabIndex={cat === c.id ? 0 : -1} className="btn"
            ref={el => { tabRefs.current[j + 1] = el; }}
            onClick={() => setCat(c.id)} onKeyDown={e => onTabKey(e, j + 1)}
            style={cat === c.id ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
            <span aria-hidden>{c.icon}</span> {c.label} · {c.items.length}
          </button>
        ))}
      </div>
      {shown.length === 0 && <div className="card" role="status" style={{padding: 16}}>
        <b>Koi feature match nahi hua.</b>
        <p className="muted" style={{margin: '6px 0 10px'}}>Search ya tab badal kar dekhein — kuch kharab nahi hai.</p>
        <button type="button" className="btn secondary" style={{minHeight: 44}}
          onClick={() => { setQ(''); setCat('all'); setPinnedOnly(false); }}>Show all features</button>
      </div>}
      <div role="tabpanel" id="sv-feat-panel" aria-labelledby={`sv-feat-tab-${cat}`}
        style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(230px,100%),1fr))', gap: 10}}>
        {shown.map(f => (
          <div key={f.id} className="card" style={{padding: 14, display: 'flex', flexDirection: 'column', gap: 8}}>
            <div style={{display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start'}}>
              <strong style={{fontSize: 14}}>{f.name}</strong>
              <button type="button" aria-label={pins.includes(f.id) ? `Unpin ${f.name}` : `Pin ${f.name}`}
                aria-pressed={pins.includes(f.id)} onClick={() => togglePin(f.id)}
                style={{background: 'none', border: 'none', cursor: 'pointer', fontSize: 16,
                  color: pins.includes(f.id) ? '#4d7c0f' : '#5b6472'}}>
                {pins.includes(f.id) ? '★' : '☆'}
              </button>
            </div>
            <span className="muted" style={{fontSize: 12}}>
              {f.categoryLabel} · {f.audience === 'seller' ? 'Seller panel' : 'Owner portal'}
            </span>
            <Link href={featureHref(f, slug)} className="btn" aria-label={`Open: ${f.name}`}
              style={{marginTop: 'auto', textAlign: 'center'}}>Open</Link>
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
