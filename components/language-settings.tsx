'use client';
// Settings → Languages: seller picks published storefront languages +
// default. Free on all plans. Product/page content stays seller-entered
// (never auto-translated); platform chrome (header, cart, checkout,
// tracking) renders in the shopper's chosen language, Urdu = RTL.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { LOCALES, localeName, type Locale } from '@/lib/i18n';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';

export function LanguageSettings({ slug, initial }:
  { slug: string; initial: { languages: Locale[]; defaultLanguage: Locale } }) {
  const router = useRouter();
  const [languages, setLanguages] = useState<Locale[]>(initial.languages);
  const [def, setDef] = useState<Locale>(initial.defaultLanguage);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState(() => JSON.stringify({languages: initial.languages, def: initial.defaultLanguage}));
  const dirty = JSON.stringify({languages, def}) !== snap;
  useUnsavedGuard(dirty, 'language settings');

  function toggle(l: Locale, on: boolean) {
    const next = on ? [...new Set([...languages, l])] : languages.filter(x => x !== l);
    if (!next.length) { setErr('Keep at least one language on.'); return; }
    setErr(''); setLanguages(next);
    if (!next.includes(def)) { setDef(next[0]); setMsg(`Default language moved to ${localeName[next[0]]} — the old default is now off. Save to apply.`); }
    else setMsg('');
  }
  async function save() {
    if (busy) return; setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/settings-section`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'languages', languages, defaultLanguage: def }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setMsg('Saved.'); setSnap(JSON.stringify({languages, def})); router.refresh(); }
      else setErr(humanError({status: r.status, server: d.error}));
    } catch { setErr(NETWORK_ERROR()); }
    setBusy(false);
  }
  return <section className="card" style={{ marginTop: 20 }}>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    {LOCALES.map(l => (
      <label key={l} style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 12, minHeight: 44 }}>
        <input type="checkbox" checked={languages.includes(l)} style={{ width: 20, height: 20 }}
          onChange={e => toggle(l, e.target.checked)} />
        <b lang={l}>{localeName[l]}</b>
        {l === 'ur' && <span className="muted">right-to-left storefront + checkout</span>}
        {l === 'ur-Latn' && <span className="muted">Urdu in English letters — checkout, COD, tracking, returns</span>}
      </label>
    ))}
    <div style={{ marginTop: 16, maxWidth: 320 }}>
      <label htmlFor="lang-default">Default language</label>
      <CustomSelect id="lang-default" className="input" value={def}
        onChange={(e: any) => { setMsg(''); setDef(e.target.value); }}>
        {languages.map(l => <option key={l} value={l}>{localeName[l]}</option>)}
      </CustomSelect>
    </div>
    <p className="muted">Shoppers can switch in your store header. Your product names and
      pages stay exactly as you wrote them.</p>
    <button type="button" className="btn" style={{ marginTop: 10, minHeight: 44 }} disabled={busy || !dirty} onClick={save}>
      {busy ? 'Saving…' : dirty ? 'Save languages' : 'Saved ✓'}
    </button>
    <span role="status" style={{display:'inline-flex',alignItems:'center',gap:7,marginLeft:12,fontWeight:650,fontSize:13.5}}>
      <span aria-hidden="true" style={{width:10,height:10,borderRadius:'50%',flex:'none',
        background:busy||dirty?'#f59e0b':'#22c55e'}}/>
      {busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span>
  </section>;
}
