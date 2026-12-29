'use client';
// Settings → Languages: seller picks published storefront languages +
// default. Free on all plans. Product/page content stays seller-entered
// (never auto-translated); platform chrome (header, cart, checkout,
// tracking) renders in the shopper's chosen language, Urdu = RTL.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { LOCALES, localeName, type Locale } from '@/lib/i18n';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';

export function LanguageSettings({ slug, initial }:
  { slug: string; initial: { languages: Locale[]; defaultLanguage: Locale } }) {
  const router = useRouter();
  const [languages, setLanguages] = useState<Locale[]>(initial.languages);
  const [def, setDef] = useState<Locale>(initial.defaultLanguage);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState(() => JSON.stringify({languages: initial.languages, def: initial.defaultLanguage}));
  const dirty = JSON.stringify({languages, def}) !== snap;
  const busyRef = useRef(false);
  const currentRef = useRef({languages, def}); currentRef.current = {languages, def};
  useUnsavedGuard(dirty, 'language settings');

  function toggle(l: Locale, on: boolean) {
    const next = on ? [...new Set([...languages, l])] : languages.filter(x => x !== l);
    if (!next.length) { setErr('Keep at least one language on.'); return; }
    setErr(''); setLanguages(next);
    if (!next.includes(def)) { setDef(next[0]); setMsg(`Default language moved to ${localeName[next[0]]} — the old default is now off. Save to apply.`); }
    else setMsg('');
  }
  async function save() {
    if (busyRef.current) return; busyRef.current = true;
    const sent = {languages, def}; setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/settings-section`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'languages', languages: sent.languages, defaultLanguage: sent.def }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok !== false) {
        setSnap(JSON.stringify(sent));
        setMsg(JSON.stringify(currentRef.current) !== JSON.stringify(sent)
          ? 'Saved — your newer changes are not saved yet.' : '');
        router.refresh();
      }
      else setErr(humanError({status: r.status, server: typeof d.error === 'string' ? d.error : undefined,
        action: 'Language save', dataSafe: 'Your saved languages are unchanged.'}));
    } catch { setErr(NETWORK_ERROR('Language save')); }
    busyRef.current = false; setBusy(false);
  }
  return <section className="card" style={{ marginTop: 20 }}>
    {LOCALES.map(l => (
      <label key={l} style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 12, minHeight: 44 }}>
        <input type="checkbox" checked={languages.includes(l)} style={{ width: 20, height: 20 }}
          onChange={e => toggle(l, e.target.checked)} />
        <b lang={l}>{localeName[l]}</b>
        {l === 'ur' && <span className="muted">right-to-left storefront + checkout</span>}
        {l === 'ur-Latn' && <span className="muted">Urdu in English letters — checkout, COD, tracking, returns</span>}
      </label>
    ))}
    {msg && <div className="success" role="status" style={{marginTop:12}}>{msg}</div>}
    {err && <p role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{err}</p>}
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
      {busy ? 'Saving…' : 'Save languages'}
    </button>
    <span style={{marginLeft:12}}><SaveStatus busy={busy} dirty={dirty} /></span>
  </section>;
}
