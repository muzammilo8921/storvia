'use client';
// Settings → Languages: seller picks published storefront languages +
// default. Free on all plans. Product/page content stays seller-entered
// (never auto-translated); platform chrome (header, cart, checkout,
// tracking) renders in the shopper's chosen language, Urdu = RTL.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { LOCALES, localeName, type Locale } from '@/lib/i18n';

export function LanguageSettings({ slug, initial }:
  { slug: string; initial: { languages: Locale[]; defaultLanguage: Locale } }) {
  const router = useRouter();
  const [languages, setLanguages] = useState<Locale[]>(initial.languages);
  const [def, setDef] = useState<Locale>(initial.defaultLanguage);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  function toggle(l: Locale, on: boolean) {
    const next = on ? [...new Set([...languages, l])] : languages.filter(x => x !== l);
    if (!next.length) { setErr('Keep at least one language on.'); return; }
    setErr(''); setLanguages(next);
    if (!next.includes(def)) setDef(next[0]);
  }
  async function save() {
    if (busy) return; setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/settings-section`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'languages', languages, defaultLanguage: def }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setMsg('Saved.'); router.refresh(); }
      else setErr(d.error || 'Failed to save.');
    } catch { setErr('Network error — not saved.'); }
    setBusy(false);
  }
  return <section className="card" style={{ marginTop: 20, maxWidth: 860 }}>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    {LOCALES.map(l => (
      <label key={l} style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 12, minHeight: 32 }}>
        <input type="checkbox" checked={languages.includes(l)} style={{ width: 20, height: 20 }}
          onChange={e => toggle(l, e.target.checked)} />
        <b lang={l}>{localeName[l]}</b>
        {l === 'ur' && <span className="muted">right-to-left storefront + checkout</span>}
      </label>
    ))}
    <div style={{ marginTop: 16, maxWidth: 320 }}>
      <label htmlFor="lang-default">Default language</label>
      <CustomSelect id="lang-default" className="input" value={def}
        onChange={(e: any) => setDef(e.target.value)}>
        {languages.map(l => <option key={l} value={l}>{localeName[l]}</option>)}
      </CustomSelect>
    </div>
    <p className="muted">Shoppers can switch in your store header. Your product names and
      pages stay exactly as you wrote them.</p>
    <button type="button" className="btn" style={{ marginTop: 10 }} disabled={busy} onClick={save}>
      {busy ? 'Saving…' : 'Save languages'}
    </button>
  </section>;
}
