'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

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
      if (applied) { setApplied(null); onApplied(null); setErr('Order total changed — apply your points again.'); }
    }
  }, [subtotal]); // eslint-disable-line react-hooks/exhaustive-deps

  if (signIn) return (
    <div style={{ marginTop: 18 }}>
      <label>Loyalty points</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        <Link href={`/s/${slug}/account`} style={{display:'inline-flex',alignItems:'center',minHeight:44}}>Sign in</Link> with this email to see and spend your points.
      </p>
    </div>
  );
  if (!info || !(info.points > 0)) return null;
  const cfg = info.config || {};
  async function apply() {
    const want = Math.floor(Number(points) || 0);
    if (want <= 0) { setErr('Enter how many points to use.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/s/${slug}/loyalty`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), points: want, subtotal }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Could not apply points.'); return; }
      const a = { points: d.points, discount: d.discount, balance: d.balance, tier: info.tier };
      setApplied(a); onApplied(a);
    } catch { setErr('Network error — try again.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ marginTop: 18 }}>
      <label htmlFor="co-loyalty">Loyalty points</label>
      <p className="muted" style={{ margin: '4px 0 8px' }}>
        You have <b>{info.points}</b> points ({info.tier}) worth {currency} {Number(info.value || 0).toLocaleString()}.
        {info.progress?.nextTier ? ` ${info.progress.pointsToNext} more to ${info.progress.nextTier}.` : ''}
        {cfg.minRedeem ? ` Redeem at least ${cfg.minRedeem}, up to ${cfg.maxRedeemPercent}% of your items total.` : ''}
      </p>
      {applied ? (
        <div className="success" role="status">
          Using {applied.points} points — {/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(applied.discount).toLocaleString()}`:`${currency} ${applied.discount.toLocaleString(undefined,{maximumFractionDigits:2})}`} off.{' '}
          <button type="button" className="btn secondary small"
            onClick={() => { setApplied(null); onApplied(null); }}>Remove</button>
        </div>
      ) : (
        <div className="row" style={{ gap: 8 }}>
          <input id="co-loyalty" className="input" type="number" min={0} max={info.points}
            inputMode="numeric" placeholder="Points to use" value={points}
            onChange={e => setPoints(e.target.value)} style={{ flex: 1 }} />
          <button type="button" className="btn secondary" disabled={busy}
            onClick={() => setPoints(String(info.points))}>Use all</button>
          <button type="button" className="btn" disabled={busy} onClick={apply}>
            {busy ? 'Checking…' : 'Apply'}</button>
        </div>
      )}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}
