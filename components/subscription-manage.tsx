'use client';
import {useEffect, useState} from 'react';
export function SubscriptionManage({slug, token}: {slug: string; token: string}) {
  const [sub, setSub] = useState<any>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => {
    fetch(`/api/s/${slug}/subscriptions?token=${encodeURIComponent(token)}`)
      .then(r => r.json().then(d => ({ok: r.ok, d})))
      .then(({ok, d}) => ok ? setSub(d.subscription) : setErr(d.error || 'Link invalid'))
      .catch(() => setErr('Failed to load'));
  }, [slug, token]);
  async function act(op: string) {
    setErr(''); setMsg('');
    const r = await fetch(`/api/s/${slug}/subscriptions`, {method: 'POST',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify({token, op})});
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setSub(d.subscription); setMsg('Saved'); } else setErr(d.error || 'Failed');
  }
  if (err && !sub) return <div className="card"><div className="error">{err}</div></div>;
  if (!sub) return <div className="card" aria-busy="true">Loading…</div>;
  const dead = ['cancelled', 'expired'].includes(sub.status);
  return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}>
    <h2 style={{marginTop: 0}}>{sub.title}</h2>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    <p>Status: <span className="pill">{sub.status}</span></p>
    <p>{sub.currency} {sub.unitPrice} × {sub.quantity} — every {sub.intervalCount} {sub.interval}(s)</p>
    <p>Next renewal: {sub.nextRenewalAt ? new Date(sub.nextRenewalAt).toISOString().slice(0, 10) : '—'}
      {sub.trialEndsAt && sub.status === 'trialing' ? ` (trial ends ${new Date(sub.trialEndsAt).toISOString().slice(0, 10)})` : ''}</p>
    <p className="muted">Each cycle creates an order you pay for with the store&apos;s payment methods. No automatic card charge.</p>
    {!dead && <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
      {sub.status === 'paused'
        ? <button className="btn" onClick={() => act('resume')}>Resume</button>
        : <button className="btn secondary" onClick={() => act('pause')}>Pause</button>}
      <button className="btn secondary" onClick={() => act('skip')}>Skip next</button>
      <button className="btn danger" onClick={() => act('cancel_at_period_end')}>Cancel at period end</button>
      <button className="btn danger" onClick={() => act('cancel')}>Cancel now</button>
    </div>}
  </div>;
}
