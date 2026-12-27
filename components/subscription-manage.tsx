'use client';
import {useEffect, useState} from 'react';
// Shopper subscription page (silent7): Roman labels, Rs whole numbers,
// readable dates, busy-lock so a double-tap cannot pause+cancel, and a
// two-step confirm before cancel — one accidental tap used to cancel
// instantly with no way back shown.
const STATUS: Record<string, string> = {
  active: 'Chal rahi hai', trialing: 'Trial chal raha hai', paused: 'Ruki hui hai',
  cancelled: 'Cancel ho gayi', expired: 'Muddat khatam', pending_payment: 'Payment ka intezar hai',
};
const INTERVAL: Record<string, string> = {day: 'din', week: 'hafta', month: 'mahina', year: 'saal'};
const fmtDate = (v: any) => v ? new Date(v).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}) : '—';
const fmtMoney = (n: any, cur: string) => /^(rs|pkr)$/i.test(String(cur || '').trim())
  ? `Rs ${Math.round(Number(n || 0)).toLocaleString()}` : `${cur} ${Number(n || 0).toLocaleString(undefined, {maximumFractionDigits: 2})}`;
const btn = {minHeight: 52, justifyContent: 'center'} as const;

export function SubscriptionManage({slug, token}: {slug: string; token: string}) {
  const [sub, setSub] = useState<any>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmCancel, setConfirmCancel] = useState<'' | 'cancel' | 'cancel_at_period_end'>('');
  useEffect(() => {
    fetch(`/api/s/${slug}/subscriptions?token=${encodeURIComponent(token)}`)
      .then(r => r.json().then(d => ({ok: r.ok, d})))
      .then(({ok, d}) => ok ? setSub(d.subscription)
        : setErr('Ye link nahi chal raha — email wala link dobara kholein, ya store se rabta karein.'))
      .catch(() => setErr('Internet ka masla lagta hai — page dobara kholein.'));
  }, [slug, token]);
  async function act(op: string) {
    if (busy) return;
    setBusy(op); setErr(''); setMsg('');
    try {
      const r = await fetch(`/api/s/${slug}/subscriptions`, {method: 'POST',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({token, op})});
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setSub(d.subscription); setMsg('Ho gaya — tabdeeli save ho gayi hai.'); setConfirmCancel(''); }
      else setErr('Ye tabdeeli nahi ho saki — dobara koshish karein, ya store se rabta karein.');
    } catch { setErr('Internet ka masla lagta hai — kuch save nahi hua, dobara koshish karein.'); }
    setBusy('');
  }
  const exits = <div className="row" style={{flexWrap: 'wrap', gap: 8, marginTop: 14}}>
    <a className="btn" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${slug}/shop`}>Shopping karein</a>
    <a className="btn secondary" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${slug}/track`}>Order track karein</a>
    <a className="btn secondary" style={{...btn, alignItems: 'center', display: 'inline-flex'}} href={`/s/${slug}`}>Store par wapas</a>
  </div>;
  if (err && !sub) return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}><div className="error" role="alert">{err}</div>{exits}</div>;
  if (!sub) return <div className="card" style={{maxWidth: 560, margin: '0 auto'}} aria-busy="true">Subscription khul rahi hai…</div>;
  const dead = ['cancelled', 'expired'].includes(sub.status);
  const every = `har ${Number(sub.intervalCount) > 1 ? `${sub.intervalCount} ` : ''}${INTERVAL[sub.interval] || sub.interval}`;
  return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}>
    <h2 style={{marginTop: 0, overflowWrap: 'anywhere'}}>{sub.title}</h2>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    <p>Halat: <span className="pill">{STATUS[sub.status] || sub.status}</span></p>
    <p>{fmtMoney(sub.unitPrice, sub.currency)} × {sub.quantity} — {every}</p>
    {!dead && <p>Agla order: {fmtDate(sub.nextRenewalAt)}
      {sub.trialEndsAt && sub.status === 'trialing' ? ` (trial ${fmtDate(sub.trialEndsAt)} tak)` : ''}</p>}
    <p className="muted">Har dafa ek order ban jata hai jo aap store ke tareeqay se pay karte hain. Card se khud paisay nahi katte.</p>
    {!dead && !confirmCancel && <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
      {sub.status === 'paused'
        ? <button className="btn" style={btn} disabled={!!busy} onClick={() => act('resume')}>{busy === 'resume' ? 'Chal rahi hai…' : 'Dobara chalayein'}</button>
        : <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('pause')}>{busy === 'pause' ? 'Rok rahe hain…' : 'Kuch dair rokein'}</button>}
      <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('skip')}>{busy === 'skip' ? 'Chhor rahe hain…' : 'Agla order chhor dein'}</button>
      <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel_at_period_end')}>Muddat ke baad cancel</button>
      <button className="btn danger" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel')}>Abhi cancel karein</button>
    </div>}
    {!dead && confirmCancel && <div role="alert" style={{marginTop: 12}}>
      <p style={{margin: '0 0 10px'}}><b>{confirmCancel === 'cancel'
        ? 'Pakka abhi cancel kar dein? Agla order nahi banega.'
        : 'Pakka? Is muddat ke baad subscription band ho jayegi, agla order nahi banega.'}</b></p>
      <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
        <button className="btn danger" style={btn} disabled={!!busy} onClick={() => act(confirmCancel)}>{busy ? 'Cancel ho rahi hai…' : 'Haan, cancel kar dein'}</button>
        <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('')}>Nahi, rehne dein</button>
      </div>
    </div>}
    {exits}
  </div>;
}
