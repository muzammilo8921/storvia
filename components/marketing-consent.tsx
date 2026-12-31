'use client';
// Landing for signed email links: confirm-subscription + unsubscribe.
// dec27-next17: English like the email that links here and every other
// public page (was Roman Urdu under an English title/back link).
// Button POSTs the token (never auto-act on GET — mail scanners prefetch).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard'; // dec30-next84

export function MarketingConsent({ mode, apiUrl, backHref: rawBackHref, backLabel: rawBackLabel, brand: rawBrand, roman: rawRoman }: {
  mode: 'confirm' | 'unsubscribe'; apiUrl: string; backHref: string; backLabel: string;
  // dec27-next21: store shopper pages are Roman (back label already was);
  // platform newsletter pages stay English like their email.
  roman?: boolean;
  // dec27-silent11: platform email landings show the Storvia mark so the
  // visitor knows whose page this is; seller-store pages leave it off.
  brand?: boolean;
}) {
  // dec30-next79: garbage mode unsubscribe ban jata tha, roman/brand
  // 'false' string sach ban jati thi, javascript: back link render hota tha.
  const roman = rawRoman === true; const brand = rawBrand === true;
  const backLabel = typeof rawBackLabel === 'string' && rawBackLabel.trim() ? rawBackLabel.trim().slice(0, 80) : 'Wapas / Back';
  const backHref = typeof rawBackHref === 'string' && (isSafeInternalPath(rawBackHref.trim()) || isPublicHttpUrl(rawBackHref.trim())) ? rawBackHref.trim() : '/'; // dec30-next84: user:pass@evil back link tha
  const safeApi = typeof apiUrl === 'string' && isSafeInternalPath(apiUrl.trim()) ? apiUrl.trim() : ''; // dec30-next84: token bahar ke server ko POST ho sakta tha
  const validMode = (mode === 'confirm' || mode === 'unsubscribe') && !!safeApi;
  const [token, setToken] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tk=q.get('t') || ''; setToken(tk.length<=2000?tk:''); // dec30-next84: be-had lamba token
  }, []);
  const isConfirm = mode === 'confirm';
  if (!validMode) return <div className={brand?"card mc-brand-card":"card"} style={{ maxWidth: 520, width: 'calc(100% - 32px)', margin: 'clamp(16px,6vw,40px) auto' }}>
    <h1 style={{ marginTop: 0 }}>{roman ? 'Ye link theek nahi hai' : 'This link is not valid'}</h1>
    <div className="error" role="alert">{roman ? 'Is link se kuch confirm ya band nahi hoga — email mein aaya sab se naya link kholein. Paisay nahi katay.' : 'Nothing will be confirmed or stopped from this link — use the newest link from your email.'}</div>
    <p><Link href={backHref} style={{ fontWeight: 700, display:'inline-flex', alignItems:'center', minHeight:52, padding:'0 6px' }}>{backLabel}</Link></p>
  </div>;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || !token) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(safeApi, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const d = await r.json().catch(() => ({}));
      // dec29-next73: already:'false' string par "pehle se subscribed"
      // jhoot tha; ok echo tay na ho to kamyabi ka dawa nahi.
      if (r.ok && d.ok === true) setMsg(isConfirm
        ? (d.already === true ? (roman?'Aap pehle se subscribed hain — aur kuch nahi karna.':'You are already subscribed — nothing more to do.') : (roman?'Subscription confirm ho gayi hai. Khush aamdeed!':'Subscription confirmed. Welcome!'))
        : (roman?'Unsubscribe ho gaya hai — offer wali emails band ho jayengi. Order ki emails phir bhi aayengi.':'Unsubscribed — offer emails will stop. Order emails will still arrive.'));
      else setErr(r.status === 429 || /too many/i.test(d.error||'') ? (roman?'Bohat zyada koshish ho gayi hai — kuch dair ruk kar dobara try karein, link kharab nahi hai.':'Too many tries. Please try again in a little while — the link is not broken.')
        : r.status === 404 ? (roman?'Ye store link ab kaam nahi kar raha — email wala sab se naya link kholein.':'This store link no longer works — use the newest link from your email.')
        : r.status >= 500 || r.ok ? (roman?'Store ki taraf se masla hai — ye save hua ya nahi, tay nahi hai. Thodi dair baad yehi button dobara dabayein, doosri baar dabane se nuqsan nahi hoga.':'Store problem — whether this saved is not certain. Tap the same button again in a little while; tapping twice does no harm.')
        : /invalid|expired/i.test(d.error||'') ? (roman?'Ye link purana hai ya ghalat hai. Email mein aaya sab se naya link kholein.':'This link is old or incorrect. Use the newest link from your email.')
        : (roman?'Abhi ye nahi ho saka. Thodi dair baad dobara try karein.':'That did not work yet. Please try again in a little while.'));
    } catch { setErr(roman?'Internet ka masla hai — ye save hua ya nahi, tay nahi hai. Dobara yehi button dabayein, doosri baar dabane se koi nuqsan nahi hoga.':'Connection problem — whether this saved is not certain. Tap the same button again; tapping twice does no harm.'); } // dec29-next60
    setBusy(false);
  }
  return <div className={brand?"card mc-brand-card":"card"} style={{ maxWidth: 520, width: 'calc(100% - 32px)', margin: 'clamp(16px,6vw,40px) auto' }}>
    {brand && <p style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 16px', fontWeight: 800, fontSize: 20 }}>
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
