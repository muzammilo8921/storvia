'use client';
// Feature Center: searchable, tab-wise list of Storvia's 1000 features.
// Each card opens the real working module. Pin favourites (saved in this
// browser). Replaces the old integrations key hub.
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
  const pinKey = `storvia-feature-pins-${audience}`;

  useEffect(() => {
    try { setPins(JSON.parse(localStorage.getItem(pinKey) || '[]')); } catch { /* ignore */ }
  }, [pinKey]);
  const togglePin = (id: string) => setPins(prev => {
    const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
    try { localStorage.setItem(pinKey, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  const query = q.trim().toLowerCase();
  const visible = useMemo(() => all.filter(f =>
    (cat === 'all' || f.category === cat) &&
    (!pinnedOnly || pins.includes(f.id)) &&
    (!query || `${f.name} ${f.categoryLabel}`.toLowerCase().includes(query))),
  [all, cat, pinnedOnly, pins, query]);
  const shown = visible.slice(0, 120);

  return (
    <div>
      <p className="muted" style={{margin: '4px 0 14px'}}>
        {all.length} features · {cats.length} tabs — har feature apne asal page par khulta hai.
        {audience === 'all' && ' Seller wale features store select karke khulte hain.'}
      </p>
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12}}>
        <input className="input" type="search" aria-label="Search features"
          placeholder={`Search ${all.length} features…`} value={q}
          onChange={e => setQ(e.target.value)} style={{maxWidth: 340, flex: '1 1 220px'}} />
        <button type="button" className="btn" aria-pressed={pinnedOnly}
          onClick={() => setPinnedOnly(v => !v)}
          style={pinnedOnly ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
          ★ Pinned ({pins.length})
        </button>
        <span className="muted" role="status">{visible.length} features</span>
      </div>
      <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16}} role="tablist" aria-label="Feature categories">
        <button type="button" role="tab" aria-selected={cat === 'all'} className="btn"
          onClick={() => setCat('all')}
          style={cat === 'all' ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
          All · {all.length}
        </button>
        {cats.map(c => (
          <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className="btn"
            onClick={() => setCat(c.id)}
            style={cat === c.id ? {background: '#a3e635', color: '#1a2e05'} : undefined}>
            <span aria-hidden>{c.icon}</span> {c.label} · 40
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted" role="status">Koi feature match nahi hua.</p>}
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 10}}>
        {shown.map(f => (
          <div key={f.id} className="card" style={{padding: 14, display: 'flex', flexDirection: 'column', gap: 8}}>
            <div style={{display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start'}}>
              <strong style={{fontSize: 14}}>{f.name}</strong>
              <button type="button" aria-label={pins.includes(f.id) ? `Unpin ${f.name}` : `Pin ${f.name}`}
                aria-pressed={pins.includes(f.id)} onClick={() => togglePin(f.id)}
                style={{background: 'none', border: 'none', cursor: 'pointer', fontSize: 16,
                  color: pins.includes(f.id) ? '#65a30d' : '#9ca3af'}}>
                {pins.includes(f.id) ? '★' : '☆'}
              </button>
            </div>
            <span className="muted" style={{fontSize: 12}}>
              {f.categoryLabel} · {f.audience === 'seller' ? 'Seller panel' : 'Owner portal'}
            </span>
            <Link href={featureHref(f, slug)} className="btn"
              style={{marginTop: 'auto', textAlign: 'center'}}>Open</Link>
          </div>
        ))}
      </div>
      {visible.length > shown.length && (
        <p className="muted" style={{marginTop: 12}}>
          Pehle {shown.length} dikh rahe hain — search ya tab se baaki {visible.length - shown.length} bhi mil jayenge.
        </p>
      )}
    </div>
  );
}
