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
  // Corrupt initial (text languages, object default) crashed the tab
  // (next63 probe): keep only real locales, default inside the list.
  const cleanLangs=(v:any):Locale[]=>{const l=Array.isArray(v)?[...new Set(v.filter((x:any)=>(LOCALES as readonly string[]).includes(x)))] as Locale[]:[];return l.length?l:['en']};
  const initLangs=cleanLangs((initial as any)?.languages);
  const initDef=(LOCALES as readonly string[]).includes((initial as any)?.defaultLanguage)&&initLangs.includes((initial as any).defaultLanguage)?(initial as any).defaultLanguage:initLangs[0];
  const [languages, setLanguages] = useState<Locale[]>(initLangs);
  const [def, setDef] = useState<Locale>(initDef);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState(() => JSON.stringify({languages: initLangs, def: initDef}));
  const dirty = JSON.stringify({languages, def}) !== snap;
  const busyRef = useRef(false);
  const currentRef = useRef({languages, def}); currentRef.current = {languages, def};
  useUnsavedGuard(dirty, 'language settings');

  const langsRef = useRef(languages); langsRef.current = languages;
  const defRef = useRef(def); defRef.current = def;
  function toggle(l: Locale, on: boolean) {
    // Two toggles in one tick used the stale list and ate the first.
    const next = on ? [...new Set([...langsRef.current, l])] : langsRef.current.filter(x => x !== l);
    if (!next.length) { setErr('Keep at least one language on.'); return; }
    setErr(''); langsRef.current = next; setLanguages(next);
    if (!next.includes(defRef.current)) { defRef.current = next[0]; setDef(next[0]);
      setMsg(`Default language moved to ${localeName[next[0]]} — the old default is now off. Save to apply.`); }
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
      if (r.ok && d.ok === true) { // ok:"false" + echo still claimed Saved (next63)
        // Adopt the server echo (deduped languages, default repaired):
        // snapshotting raw picks could mark Saved over a default the
        // storefront does not use. No echo = unconfirmed.
        const langs = Array.isArray(d.languages)
          ? d.languages.filter((l: any) => (LOCALES as readonly string[]).includes(l)) : [];
        // Echo dropping a picked language (or moving the default) was
        // adopted as Saved and unchecked the seller's pick (next78).
        const echoOk = langs.length === sent.languages.length
          && sent.languages.every(l => langs.includes(l))
          && d.defaultLanguage === sent.def;
        if (!echoOk) {
          setErr('Save could not be confirmed — your picks are kept. Try again.');
        } else {
          const echo = {languages: langs, def: d.defaultLanguage};
          const newer = JSON.stringify(currentRef.current) !== JSON.stringify(sent);
          setSnap(JSON.stringify(echo));
          if (!newer) { setLanguages(langs); setDef(d.defaultLanguage); }
          setMsg(newer ? 'Saved — your newer changes are not saved yet.' : '');
          router.refresh();
        }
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
