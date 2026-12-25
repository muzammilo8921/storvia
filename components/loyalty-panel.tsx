'use client';
import { useCallback, useEffect, useState } from 'react';
import CustomSelect from './custom-select';

/** Merchant loyalty admin: liability, tiers, rules, manual adjust, ledger.
 *  Rendered on the Customers page when the Loyalty app is installed. */
export function LoyaltyPanel({ slug, currency }: { slug: string; currency: string }) {
  const [data, setData] = useState<any>(null);
  const [cfg, setCfg] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [adjust, setAdjust] = useState({ customerId: '', delta: '', reason: '' });
  const load = useCallback(async () => {
    const r = await fetch(`/api/dashboard/${slug}/loyalty`);
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setData(d); setCfg(d.config); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  async function post(body: any, okMsg: string) {
    setErr(''); setMsg('');
    const r = await fetch(`/api/dashboard/${slug}/loyalty`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error || 'Failed.'); return; }
    setMsg(okMsg); load();
  }
  const num = (k: string) => (
    <input className="input" type="number" step="any" min={0} value={cfg?.[k] ?? ''}
      onChange={e => setCfg({ ...cfg, [k]: Number(e.target.value) })} />);
  return (
    <section className="card" style={{ marginTop: 24 }} aria-label="Loyalty points">
      <h2 style={{ marginTop: 0 }}>Loyalty points</h2>
      {msg && <div className="success" role="status">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <p className="muted">
        {data.outstandingPoints.toLocaleString()} points outstanding across {data.holders} customer(s) ·
        liability {currency} {Number(data.liability).toLocaleString()}
        {data.tiers && Object.keys(data.tiers).length
          ? ` · ${Object.entries(data.tiers).map(([t, n]) => `${t}: ${n}`).join(' · ')}` : ''}
      </p>
      <div className="form-grid">
        <div><label>Spend to earn 1 point ({currency})</label>{num('earnPer')}</div>
        <div><label>Value of 1 point ({currency})</label>{num('pointValue')}</div>
        <div><label>Minimum points to redeem</label>{num('minRedeem')}</div>
        <div><label>Max % of order payable in points</label>{num('maxRedeemPercent')}</div>
        <div><label>Points for a verified review (0 = off)</label>{num('reviewPoints')}</div>
      </div>
      <button className="btn" style={{ marginTop: 12 }}
        onClick={() => post({ action: 'config', config: cfg }, 'Loyalty rules saved.')}>
        Save rules</button>
      {data.top?.length > 0 && <>
        <h3>Top balances</h3>
        <div className="form-grid">
          <div><label>Customer</label>
            <CustomSelect className="input" style={{width:'100%'}} aria-label="Customer" value={adjust.customerId}
              onChange={e => setAdjust({ ...adjust, customerId: e.target.value })}>
              <option value="">Choose…</option>
              {data.top.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name} ({c.email}) — {c.points} pts · {c.tier}</option>))}
            </CustomSelect></div>
          <div><label>Adjust (+ grant / − claw back)</label>
            <input className="input" type="number" step="1" value={adjust.delta}
              onChange={e => setAdjust({ ...adjust, delta: e.target.value })} /></div>
          <div><label>Reason</label>
            <input className="input" maxLength={200} value={adjust.reason}
              onChange={e => setAdjust({ ...adjust, reason: e.target.value })} /></div>
        </div>
        <button className="btn secondary" style={{ marginTop: 12 }}
          disabled={!adjust.customerId || !Number(adjust.delta)}
          onClick={() => post({ customerId: adjust.customerId, delta: Math.trunc(Number(adjust.delta)), reason: adjust.reason },
            'Points adjusted.')}>
          Adjust points</button>
      </>}
      {data.ledger?.length > 0 && <>
        <h3>Recent points activity</h3>
        {data.ledger.slice(0, 15).map((l: any) => (
          <p key={l.id} className="row between" style={{ margin: '6px 0' }}>
            <span>{l.customer?.name || l.customer?.email || 'Customer'} · {l.reason}
              <span className="muted"> · {new Date(l.createdAt).toLocaleDateString()}</span></span>
            <b style={{ color: l.delta >= 0 ? '#65a30d' : '#dc2626' }}>
              {l.delta >= 0 ? '+' : ''}{l.delta} → {l.balanceAfter}</b>
          </p>))}
      </>}
    </section>
  );
}
