'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent

export type AppliedLoyalty = { points: number; discount: number; balance: number; tier: string };

/** Checkout loyalty redemption: balance only for the signed-in customer
 *  whose email matches checkout (never by email alone), quoted against the
 *  merchandise subtotal. The server re-quotes and spends atomically. */
export function LoyaltyApply({ slug, currency, email, subtotal, onApplied }: {
  slug: string; currency: string; email: string; subtotal: number;
  onApplied: (a: AppliedLoyalty | null) => void;
}) {
  const [info, setInfo] = useState<any>(null);
  const [points, setPoints] = useState('');
  const [applied, setApplied] = useState<AppliedLoyalty | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [cappedNote, setCappedNote] = useState('');

  // Balance follows the checkout email; changing email drops any quote.
  useEffect(() => {
    setApplied(null); onApplied(null); setInfo(null); setErr(''); setSignIn(false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return;
    let live = true;
    const t = setTimeout(() => {
      fetch(`/api/s/${slug}/loyalty?email=${encodeURIComponent(email.trim())}`)
        .then(async r => ({ ok: r.ok, d: await r.json().catch(() => null) }))
        .then(({ ok, d }) => { if (!live) return;
          if (ok && d?.ok) setInfo(d);
          else if (d?.signInRequired) setSignIn(true); })
        .catch(() => {});
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [slug, email]); // eslint-disable-line react-hooks/exhaustive-deps

  // A changed subtotal (discount applied/removed, cart edit) invalidates
  // the quote — drop it rather than show a total checkout won't match.
  const subtotalRef = useRef(subtotal);
  useEffect(() => {
    if (subtotalRef.current !== subtotal) {
      subtotalRef.current = subtotal;
      if (applied) { setApplied(null); onApplied(null); setErr('Order ka total badal gaya hai — points dobara Apply karein, taake rakam sahi rahe.'); }
    }
  }, [subtotal]); // eslint-disable-line react-hooks/exhaustive-deps

  if (signIn) return (
    <div style={{ marginTop: 18 }}>
      <label>Loyalty points (points se discount)</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        <Link href={`/s/${slug}/account`} style={{display:'inline-flex',alignItems:'center',minHeight:52}}>Sign in karein</Link> isi email se, phir points nazar aayein ge aur use ho sakein ge. Baghair points ke bhi order ho jayega.
      </p>
    </div>
  );
  if (!info || !(info.points > 0)) return null;
  const cfg = info.config || {};
  // dec29-next55: server quote cap (max % of subtotal) khamoshi se
  // points kaat deta tha; balance < min par Apply hamesha fail hota tha.
  const usable=Math.max(0,Math.min(info.points,
    cfg.pointValue>0?Math.floor((Math.max(0,subtotal)*(cfg.maxRedeemPercent??100)/100)/cfg.pointValue):info.points));
  const belowMin=usable<(cfg.minRedeem||0);
  async function apply() {
    const want = Math.floor(Number(points) || 0);
    if (want <= 0) { setErr('Kitne points use karne hain, woh number likhein — ya upar wala button dabayein.'); return; }
    if (want > info.points) { setErr(`Aap ke paas ${info.points} points hain — is se zyada use nahi ho sakte. Number kam kar ke Apply karein.`); return; }
    if (cfg.minRedeem && want < cfg.minRedeem) { setErr(`Kam az kam ${cfg.minRedeem} points use karne hote hain — number barha kar Apply karein.`); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/s/${slug}/loyalty`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), points: want, subtotal }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(/sign in|session|unauthor/i.test(String(d.error||''))?'Points ke liye pehle isi email se sign in karein — baghair points ke bhi order ho jayega.':/min|least/i.test(String(d.error||''))?`Kam az kam ${cfg.minRedeem||''} points use karne hote hain. Number barha kar Apply karein.`:/max|percent|exceed|balance|enough/i.test(String(d.error||''))?'Itne points is order par use nahi ho sakte — number kam kar ke Apply karein.':'Points apply nahi hue — kuch save nahi hua. Dobara Apply karein, ya baghair points ke order kar dein.'); return; }
      const a = { points: d.points, discount: d.discount, balance: d.balance, tier: info.tier };
      setCappedNote(d.points<want?` Aap ne ${want} likhe thay — is order par zyada se zyada ${d.points} hi lag sakte hain, baaki points bache rahe.`:'');
      setApplied(a); onApplied(a);
    } catch { setErr('Internet ka masla hai — points apply nahi hue, kuch save nahi hua. Dobara Apply karein.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ marginTop: 18 }}>
      <label htmlFor="co-loyalty">Loyalty points (points se discount)</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        Aap ke paas <b>{info.points}</b> points hain ({info.tier}), qeemat {/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(info.value||0)).toLocaleString()}`:`${currency} ${Number(info.value||0).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`}.
        {info.progress?.nextTier ? ` ${info.progress.pointsToNext} points aur hon to ${info.progress.nextTier} ho jayega.` : ''}
        {cfg.minRedeem ? ` Kam az kam ${cfg.minRedeem} points use hote hain.` : ''}{belowMin?` Abhi use nahi ho sakte — ${info.points<(cfg.minRedeem||0)?`${(cfg.minRedeem||0)-info.points} aur points chahiye`:'is order ka total itna kam hai ke points nahi lag sakte, zyada shopping par lagein ge'}.`:` Is order par zyada se zyada ${usable} points use ho sakte hain${usable<info.points?' — baaki points agle order ke liye bachein ge':''}.`}
      </p>
      {applied ? (
        <div className="success" role="status">
          {applied.points} points lag gaye{cappedNote} — {/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(applied.discount).toLocaleString()}`:`${currency} ${applied.discount.toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`} discount.{' '}
          <button type="button" className="btn secondary" style={{minHeight:52,marginTop:6}}
            onClick={() => { setApplied(null); onApplied(null); }}>Points hatayein</button>
        </div>
      ) : belowMin ? null : (<>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input id="co-loyalty" className="input" type="number" min={0} max={info.points}
            inputMode="numeric" placeholder="Kitne points?" value={points}
            onChange={e => setPoints(e.target.value)} style={{ flex: '1 1 130px', minWidth: 0, minHeight: 52, fontSize: 16 }} />
          <button type="button" className="btn secondary" disabled={busy} style={{ minHeight: 52, flex: '1 1 110px', justifyContent: 'center' }}
            onClick={() => { setPoints(String(usable)); setErr(''); }}>{usable<info.points?'Zyada se zyada likhein':'Saray likhein'}</button>
          <button type="button" className="btn" disabled={busy} onClick={apply} style={{ minHeight: 52, flex: '1 1 110px', justifyContent: 'center' }}>
            {busy ? 'Check ho raha hai…' : 'Apply karein'}</button>
        </div>
        <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Button sirf number likhta hai — discount ke liye phir "Apply karein" dabayein.</p>
      </>)}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}
