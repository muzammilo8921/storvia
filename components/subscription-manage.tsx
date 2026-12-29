'use client';
import {useEffect, useState} from 'react';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
// Shopper subscription page (silent7): Roman labels, Rs whole numbers,
// readable dates, busy-lock so a double-tap cannot pause+cancel, and a
// two-step confirm before cancel — one accidental tap used to cancel
// instantly with no way back shown.
const STATUS: Record<string, string> = {
  active: 'Chal rahi hai', trialing: 'Trial chal raha hai', paused: 'Ruki hui hai',
  cancelled: 'Cancel ho gayi', expired: 'Muddat khatam', pending_payment: 'Payment ka intezar hai',
  on_hold: 'Ruki hui hai — store se rabta karein',
};
const INTERVAL: Record<string, string> = {day: 'din', week: 'hafta', month: 'mahina', year: 'saal'};
const fmtDate = (v: any) => v ? new Date(v).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}) : '—';
const fmtMoney = (n: any, cur: string) => /^(rs|pkr)$/i.test(String(cur || '').trim())
  ? `Rs ${Math.round(Number(n || 0)).toLocaleString()}` : `${cur} ${Number(n || 0).toLocaleString(undefined, {maximumFractionDigits: currencyExponent(cur)})}`;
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
  // dec29-next42: server truth — renewal sweep + skip only run for
  // active/trialing; pause is rejected for pending/on_hold; a paused
  // sub never reaches its cancel-at-period-end date; resume clears
  // that flag; cancel is rejected until minCycles are done. The page
  // promised "Agla order: <date>" + every button in all those states.
  const live = ['active', 'trialing'].includes(sub.status);
  const paused = sub.status === 'paused';
  const waiting = !dead && !live && !paused; // pending_payment / on_hold
  const cancelBlocked = Number(sub.minCycles) > 0 && Number(sub.cyclesDone) < Number(sub.minCycles);
  const kul = Number(sub.unitPrice || 0) * Number(sub.quantity || 1);
  const every = `har ${Number(sub.intervalCount) > 1 ? `${sub.intervalCount} ` : ''}${INTERVAL[sub.interval] || sub.interval}`;
  return <div className="card" style={{maxWidth: 560, margin: '0 auto'}}>
    <h2 style={{marginTop: 0, overflowWrap: 'anywhere'}}>{sub.title}</h2>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    <p>Halat: <span className="pill">{STATUS[sub.status] || 'Halat store se pooch lein'}</span>
      {sub.cancelAtPeriodEnd && !dead ? ' · muddat par cancel tay hai' : ''}</p>
    <p>{sub.status === 'trialing'
      ? <>Trial mein paisay nahi hain — trial ke baad {every} kul <b>{fmtMoney(kul, sub.currency)}</b></>
      : <>{every.charAt(0).toUpperCase() + every.slice(1)} kul <b>{fmtMoney(kul, sub.currency)}</b></>}
      {Number(sub.quantity) > 1 ? ` (${fmtMoney(sub.unitPrice, sub.currency)} × ${sub.quantity} cheezein)` : ''}</p>
    {live && !sub.cancelAtPeriodEnd && <p>{sub.status === 'trialing'
      ? `Trial ${fmtDate(sub.trialEndsAt || sub.nextRenewalAt)} tak hai — us ke baad pehla paisay wala order banega.`
      : `Agla order: ${fmtDate(sub.nextRenewalAt)}`}</p>}
    {live && sub.cancelAtPeriodEnd && <p role="status"><b>{fmtDate(sub.nextRenewalAt)} par subscription band ho jayegi</b> — us din naya order nahi banega. Rok kar dobara chalaya to ye muddat wala cancel hat jayega, phir dobara cancel karna hoga.</p>}
    {paused && <p role="status">Ruki hui hai — <b>agla order nahi banega</b> jab tak aap dobara na chalayein.{sub.cancelAtPeriodEnd ? ' Muddat wala cancel ruki hui halat mein nahi lagega; dobara chalane par wo hat jayega — band karna hai to abhi cancel kar dein.' : ''}</p>}
    {waiting && <p role="status">{sub.status === 'pending_payment'
      ? 'Payment confirm hone ke baad hi subscription chalegi — abhi agla order tay nahi hai.'
      : 'Abhi ruki hui hai aur agla order tay nahi hai — store se rabta karein.'}</p>}
    {Number(sub.maxCycles) > 0 && !dead && <p className="muted">Kul {sub.maxCycles} dafa tak hai — {Number(sub.cyclesDone) || 0} ho chuki hain.</p>}
    {cancelBlocked && !dead && <p role="status" style={{color: '#b45309', fontWeight: 600}}>Kam se kam {sub.minCycles} dafa ka waada hai — {Number(sub.cyclesDone) || 0} ho chuki hain, is liye abhi cancel nahi ho sakti. Pehle cancel karna ho to store se rabta karein.</p>}
    <p className="muted">Har dafa ek order ban jata hai jo aap store ke tareeqay se pay karte hain. Card se khud paisay nahi katte.</p>
    {!dead && !confirmCancel && <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
      {paused
        ? <button className="btn" style={btn} disabled={!!busy} onClick={() => act('resume')}>{busy === 'resume' ? 'Chal rahi hai…' : 'Dobara chalayein'}</button>
        : live
          ? <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('pause')}>{busy === 'pause' ? 'Rok rahe hain…' : 'Kuch dair rokein'}</button>
          : null}
      {live && <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => act('skip')}>{busy === 'skip' ? 'Chhor rahe hain…' : 'Agla order chhor dein'}</button>}
      {live && !sub.cancelAtPeriodEnd && !cancelBlocked && <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel_at_period_end')}>Muddat ke baad cancel</button>}
      {!cancelBlocked && <button className="btn danger" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('cancel')}>Abhi cancel karein</button>}
    </div>}
    {!dead && confirmCancel && <div role="alert" style={{marginTop: 12}}>
      <p style={{margin: '0 0 10px'}}><b>{confirmCancel === 'cancel'
        ? 'Pakka abhi cancel kar dein? Agla order nahi banega.'
        : `Pakka? ${fmtDate(sub.nextRenewalAt)} par subscription band ho jayegi, us din naya order nahi banega.`}</b></p>
      <div className="row" style={{flexWrap: 'wrap', gap: 8}}>
        <button className="btn danger" style={btn} disabled={!!busy} onClick={() => act(confirmCancel)}>{busy ? 'Cancel ho rahi hai…' : 'Haan, cancel kar dein'}</button>
        <button className="btn secondary" style={btn} disabled={!!busy} onClick={() => setConfirmCancel('')}>Nahi, rehne dein</button>
      </div>
    </div>}
    {exits}
  </div>;
}
