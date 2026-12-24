'use client';
import {useEffect, useMemo, useState} from 'react';
import {SETTINGS_CATALOG, SETTING_CATEGORIES, SETTINGS_TOTAL, type CatalogSetting} from '@/lib/settings-catalog';

type Val = string | boolean;
const PAGE = 80;

const chip = (on: boolean): React.CSSProperties => ({
  padding: '6px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer',
  border: '1px solid rgba(120,140,120,.35)', whiteSpace: 'nowrap', flex: '0 0 auto', width: 'auto', minWidth: 'max-content',
  background: on ? '#16a34a' : 'rgba(255,255,255,.55)', color: on ? '#fff' : 'inherit',
  backdropFilter: 'blur(8px)',
});
const input: React.CSSProperties = {
  width: '100%', maxWidth: 340, padding: '8px 11px', borderRadius: 10, fontSize: 14,
  border: '1px solid rgba(120,140,120,.4)', background: 'rgba(255,255,255,.7)', color: 'inherit',
};

export function SettingsHub() {
  const [values, setValues] = useState<Record<string, Val>>({});
  const [saved, setSaved] = useState<Record<string, Val>>({});
  const [secretsSet, setSecretsSet] = useState<Set<string>>(new Set());
  const [configured, setConfigured] = useState(0);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [onlySet, setOnlySet] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch('/api/owner/integrations').then(r => r.json()).then(d => {
      if (d.ok) {
        setValues(d.values || {}); setSaved(d.values || {});
        setSecretsSet(new Set(d.secretsSet || [])); setConfigured(d.configured || 0);
      } else setMsg(d.error || 'Could not load settings.');
      setLoaded(true);
    }).catch(() => { setMsg('Could not load settings.'); setLoaded(true); });
  }, []);

  const dirty = useMemo(() => {
    const out: Record<string, Val> = {};
    for (const s of SETTINGS_CATALOG) {
      const v = values[s.id], sv = saved[s.id];
      if (s.type === 'secret') { if (typeof v === 'string' && v !== '') out[s.id] = v; }
      else if ((v ?? (s.type === 'toggle' ? false : '')) !== (sv ?? (s.type === 'toggle' ? false : ''))) out[s.id] = v ?? '';
    }
    return out;
  }, [values, saved]);
  const dirtyCount = Object.keys(dirty).length;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return SETTINGS_CATALOG.filter(s =>
      (cat === 'all' || s.cat === cat) &&
      (!needle || s.name.toLowerCase().includes(needle) || s.catLabel.toLowerCase().includes(needle) || s.id.includes(needle)) &&
      (!onlySet || (s.type === 'secret' ? secretsSet.has(s.id)
        : values[s.id] !== undefined && values[s.id] !== '' && values[s.id] !== false)));
  }, [q, cat, onlySet, values, secretsSet]);

  async function save() {
    if (!dirtyCount || busy) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/owner/integrations', {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({values: dirty})});
      const d = await r.json();
      if (!r.ok || !d.ok) { setMsg(d.error || 'Could not save.'); return; }
      setValues(d.values || {}); setSaved(d.values || {});
      setSecretsSet(new Set(d.secretsSet || [])); setConfigured(d.configured || 0);
      setMsg(`Saved ${d.changed.length} setting${d.changed.length === 1 ? '' : 's'}.`);
    } catch { setMsg('Could not save.'); } finally { setBusy(false); }
  }

  const row = (s: CatalogSetting) => {
    const v = values[s.id];
    const isSet = s.type === 'secret' ? secretsSet.has(s.id)
      : v !== undefined && v !== '' && v !== false;
    return (
      <div key={s.id} style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 14, padding: '9px 4px', borderBottom: '1px solid rgba(120,140,120,.18)', flexWrap: 'wrap'}}>
        <span style={{minWidth: 200, flex: '1 1 220px'}}>
          <b style={{fontSize: 14}}>{s.name}</b>{' '}
          <span className="muted" style={{fontSize: 12}}>{s.catLabel}</span>
          {isSet && <span style={{marginLeft: 8, fontSize: 11, fontWeight: 700, color: '#15803d'}}>● set</span>}
        </span>
        {s.type === 'toggle' ? (
          <button type="button" role="switch" aria-checked={v === true} aria-label={s.name}
            onClick={() => setValues(p => ({...p, [s.id]: p[s.id] !== true}))}
            style={{width: 52, height: 30, borderRadius: 999, border: 'none', cursor: 'pointer', flex: 'none',
              background: v === true ? '#16a34a' : 'rgba(120,140,120,.45)', position: 'relative', transition: 'background .2s'}}>
            <span style={{position: 'absolute', top: 3, left: v === true ? 25 : 3, width: 24, height: 24,
              borderRadius: '50%', background: '#fff', transition: 'left .2s', boxShadow: '0 1px 4px rgba(0,0,0,.25)'}} />
          </button>
        ) : (
          <span style={{display: 'flex', gap: 6, alignItems: 'center', flex: '1 1 260px', justifyContent: 'flex-end'}}>
            <input style={input} aria-label={s.name}
              type={s.type === 'secret' ? 'password' : s.type === 'number' ? 'number' : s.type === 'email' ? 'email' : s.type === 'color' ? 'color' : 'text'}
              placeholder={s.type === 'secret' ? (secretsSet.has(s.id) ? 'Saved •••••••• (type to change)' : 'Paste key / secret') : s.name}
              value={typeof v === 'string' ? v : (s.type === 'color' ? '#16a34a' : '')}
              onChange={e => setValues(p => ({...p, [s.id]: e.target.value}))} />
            {s.type === 'secret' && secretsSet.has(s.id) && (
              <button type="button" style={chip(false)} title="Remove saved secret"
                onClick={() => setValues(p => ({...p, [s.id]: '__clear__'}))}>Clear</button>)}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="card" style={{marginTop: 18}}>
      <div style={{display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center'}}>
        <h3 style={{margin: 0}}>All settings &amp; integrations</h3>
        <span className="muted" style={{fontSize: 13}}>{configured} / {SETTINGS_TOTAL} configured</span>
      </div>

      <div style={{display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap'}}>
        <input style={{...input, maxWidth: 360, flex: '1 1 220px'}} placeholder="Search 1000 settings…"
          value={q} onChange={e => { setQ(e.target.value); setShown(PAGE); }} aria-label="Search settings" />
        <button type="button" style={chip(onlySet)} onClick={() => setOnlySet(o => !o)}>Configured only</button>
      </div>

      <div style={{display: 'flex', gap: 6, marginTop: 10, overflowX: 'auto', paddingBottom: 6}}>
        <button type="button" style={chip(cat === 'all')} onClick={() => { setCat('all'); setShown(PAGE); }}>All · {SETTINGS_TOTAL}</button>
        {SETTING_CATEGORIES.map(c => (
          <button key={c.id} type="button" style={chip(cat === c.id)}
            onClick={() => { setCat(c.id); setShown(PAGE); }}>{c.label} · 40</button>
        ))}
      </div>

      {!loaded ? <p className="muted">Loading…</p> : filtered.length === 0
        ? <p className="muted">No setting matches.</p>
        : <>
            <p className="muted" style={{fontSize: 13, margin: '8px 0 0'}}>{filtered.length} settings</p>
            {filtered.slice(0, shown).map(row)}
            {shown < filtered.length && (
              <button type="button" style={{...chip(false), marginTop: 12}}
                onClick={() => setShown(s => s + PAGE)}>Show more ({filtered.length - shown} left)</button>)}
          </>}

      <div style={{position: 'sticky', bottom: 12, marginTop: 16, display: 'flex', gap: 10,
        alignItems: 'center', flexWrap: 'wrap'}}>
        <button type="button" disabled={!dirtyCount || busy} onClick={save}
          style={{padding: '10px 22px', borderRadius: 999, border: 'none', fontWeight: 700, fontSize: 14,
            cursor: dirtyCount ? 'pointer' : 'default',
            background: dirtyCount ? '#16a34a' : 'rgba(120,140,120,.4)', color: '#fff',
            boxShadow: '0 6px 18px rgba(22,163,74,.35)'}}>
          {busy ? 'Saving…' : dirtyCount ? `Save ${dirtyCount} change${dirtyCount === 1 ? '' : 's'}` : 'Saved'}
        </button>
        {msg && <span style={{fontSize: 13}}>{msg}</span>}
      </div>
    </section>
  );
}
