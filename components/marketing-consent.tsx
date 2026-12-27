'use client';
// Landing for signed email links: confirm-subscription + unsubscribe.
// Button POSTs the token (never auto-act on GET — mail scanners prefetch).
import { useEffect, useState } from 'react';
import Link from 'next/link';

export function MarketingConsent({ mode, apiUrl, backHref, backLabel, brand }: {
  mode: 'confirm' | 'unsubscribe'; apiUrl: string; backHref: string; backLabel: string;
  // dec27-silent11: platform email landings show the Storvia mark so the
  // visitor knows whose page this is; seller-store pages leave it off.
  brand?: boolean;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setToken(q.get('t') || '');
  }, []);
  const isConfirm = mode === 'confirm';
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || !token) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setMsg(isConfirm
        ? (d.already ? 'Aap pehle se subscribed hain — dobara kuch nahi karna.' : 'Subscription confirm ho gayi. Khush aamdeed!')
        : 'Unsubscribe ho gaya — ab offers wali email nahi aayegi. Order wali email phir bhi aayegi.');
      else setErr(/too many/i.test(d.error||'') ? 'Bohat zyada koshish ho gayi hai. Thodi dair baad dobara try karein.'
        : /invalid|expired/i.test(d.error||'') ? 'Yeh link purana ya ghalat hai. Email mein diye gaye naye link se koshish karein.'
        : 'Abhi nahi hua. Thodi dair baad dobara koshish karein.');
    } catch { setErr('Internet masla hai — kuch save nahi hua. Dobara koshish karein.'); }
    setBusy(false);
  }
  return <div className="card" style={{ maxWidth: 520, width: 'calc(100% - 32px)', margin: 'clamp(16px,6vw,40px) auto' }}>
    {brand && <p style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 14px', fontWeight: 800, fontSize: 19 }}>
      <img src="/logo-96.webp" alt="" width={34} height={34} decoding="async" />Storvia</p>}
    <h1 style={{ marginTop: 0 }}>{isConfirm ? 'Subscription confirm karein' : 'Unsubscribe karein'}</h1>
    {msg ? <><div className="success" role="status">{msg}</div>
      <p><Link href={backHref} style={{ fontWeight: 700, display:'inline-flex', alignItems:'center', minHeight:48, padding:'0 6px' }}>{backLabel}</Link></p></>
    : <form onSubmit={submit}>
      <p className="muted">{isConfirm
        ? 'Neeche tap karein — phir offers wali email aana shuru ho jayegi.'
        : 'Neeche tap karein — offers wali email band ho jayegi. Order wali email phir bhi aayegi.'}</p>
      {err && <div className="error" role="alert">{err}</div>}
      {token === '' && <div className="error" role="alert">{isConfirm
        ? 'Is link mein confirm wala code nahi hai. Dobara subscribe karein, nayi email aa jayegi.'
        : 'Is link mein unsubscribe wala code nahi hai. Kisi email ke neeche diye gaye unsubscribe link par tap karein.'}</div>}
      {/* dec27-next15: no code in the link = no dead green button to
          tap; the error above + Back link are the whole way out. */}
      {token !== '' && <button className="btn" disabled={busy || !token}
        style={{ marginTop: 16, width: '100%', justifyContent: 'center', minHeight: 52 }}>
        {busy ? 'Bhej rahay hain…' : token === null ? 'Link check ho raha hai…' : isConfirm ? 'Haan, confirm karein' : 'Haan, unsubscribe karein'}
      </button>}
      <p style={{ textAlign: 'center', marginTop: 14 }}>
        <Link href={backHref} style={{ fontWeight: 700, display:'inline-flex', alignItems:'center', minHeight:48, padding:'0 6px' }}>{backLabel}</Link>
      </p>
    </form>}
  </div>;
}
