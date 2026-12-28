'use client';
// Landing for signed email links: confirm-subscription + unsubscribe.
// dec27-next17: English like the email that links here and every other
// public page (was Roman Urdu under an English title/back link).
// Button POSTs the token (never auto-act on GET — mail scanners prefetch).
import { useEffect, useState } from 'react';
import Link from 'next/link';

export function MarketingConsent({ mode, apiUrl, backHref, backLabel, brand, roman }: {
  mode: 'confirm' | 'unsubscribe'; apiUrl: string; backHref: string; backLabel: string;
  // dec27-next21: store shopper pages are Roman (back label already was);
  // platform newsletter pages stay English like their email.
  roman?: boolean;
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
        ? (d.already ? (roman?'Aap pehle se subscribed hain — aur kuch nahi karna.':'You are already subscribed — nothing more to do.') : (roman?'Subscription confirm ho gayi hai. Khush aamdeed!':'Subscription confirmed. Welcome!'))
        : (roman?'Unsubscribe ho gaya hai — offer wali emails band ho jayengi. Order ki emails phir bhi aayengi.':'Unsubscribed — offer emails will stop. Order emails will still arrive.'));
      else setErr(/too many/i.test(d.error||'') ? (roman?'Bohat zyada koshish ho gayi hai — kuch dair ruk kar dobara try karein.':'Too many tries. Please try again in a little while.')
        : /invalid|expired/i.test(d.error||'') ? (roman?'Ye link purana hai ya ghalat hai. Email mein aaya sab se naya link kholein.':'This link is old or incorrect. Use the newest link from your email.')
        : (roman?'Abhi ye nahi ho saka. Thodi dair baad dobara try karein.':'That did not work yet. Please try again in a little while.'));
    } catch { setErr(roman?'Internet ka masla hai — kuch save nahi hua. Dobara try karein.':'Connection problem — nothing was saved. Please try again.'); }
    setBusy(false);
  }
  return <div className="card" style={{ maxWidth: 520, width: 'calc(100% - 32px)', margin: 'clamp(16px,6vw,40px) auto' }}>
    {brand && <p style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 14px', fontWeight: 800, fontSize: 19 }}>
      <img src="/logo-96.webp" alt="" width={34} height={34} decoding="async" />Storvia</p>}
    <h1 style={{ marginTop: 0 }}>{isConfirm ? (roman?'Subscription confirm karein':'Confirm subscription') : (roman?'Offer emails band karein':'Unsubscribe')}</h1>
    {msg ? <><div className="success" role="status">{msg}</div>
      <p><Link href={backHref} style={{ fontWeight: 700, display:'inline-flex', alignItems:'center', minHeight:52, padding:'0 6px' }}>{backLabel}</Link></p></>
    : <form onSubmit={submit}>
      {/* next33: no code = no button below, so no "Tap below" line. */}
      {token !== '' && <p className="muted">{isConfirm
        ? (roman?'Neeche wala button dabayein — phir offer wali emails aana shuru ho jayengi.':'Tap below — offer emails will then start arriving.')
        : (roman?'Neeche wala button dabayein — offer wali emails band ho jayengi. Order ki emails phir bhi aayengi.':'Tap below — offer emails will stop. Order emails will still arrive.')}</p>}
      {err && <div className="error" role="alert">{err}</div>}
      {token === '' && <div className="error" role="alert">{isConfirm
        ? (roman?'Is link mein confirm karne ka code nahi hai. Dobara subscribe karein, nayi email aa jayegi.':'This link has no confirmation code. Subscribe again and a new email will arrive.')
        : (roman?'Is link mein unsubscribe ka code nahi hai. Kisi bhi email ke neeche diye gaye unsubscribe link ko dabayein.':'This link has no unsubscribe code. Tap the unsubscribe link at the bottom of any email.')}</div>}
      {/* dec27-next15: no code in the link = no dead green button to
          tap; the error above + Back link are the whole way out. */}
      {token !== '' && <button className="btn" disabled={busy || !token}
        style={{ marginTop: 16, width: '100%', justifyContent: 'center', minHeight: 52 }}>
        {busy ? (roman?'Bhej rahe hain…':'Sending…') : token === null ? (roman?'Link check ho raha hai…':'Checking link…') : isConfirm ? (roman?'Haan, confirm karein':'Yes, confirm') : (roman?'Haan, band kar dein':'Yes, unsubscribe')}
      </button>}
      <p style={{ textAlign: 'center', marginTop: 14 }}>
        <Link href={backHref} style={{ fontWeight: 700, display:'inline-flex', alignItems:'center', minHeight:52, padding:'0 6px' }}>{backLabel}</Link>
      </p>
    </form>}
  </div>;
}
