'use client';
// Automations / flows panel (Newsletter page): welcome, abandoned series,
// win-back, post-purchase thank-you. Config saves to Store.settings.marketing
// via POST /api/dashboard/[slug]/marketing; "Run now" triggers one sweep.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FLOW_DEFS, type MarketingConfig, type FlowKey } from '@/lib/marketing-shared';

export function MarketingAutomations({ slug, initial }: { slug: string; initial: MarketingConfig }) {
  const router = useRouter();
  const [cfg, setCfg] = useState<MarketingConfig>(initial);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [password, setPassword] = useState('');
  const set = (key: FlowKey, patch: Partial<MarketingConfig[FlowKey]>) =>
    setCfg(c => ({ ...c, [key]: { ...c[key], ...patch } }));

  async function post(body: any, tag: string) {
    setBusy(tag); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/marketing`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Failed'); return null; }
      return d;
    } catch { setErr('Network error. Please try again.'); return null; }
    finally { setBusy(''); }
  }

  return <section className="card" style={{ marginTop: 20 }} aria-label="Automations">
    <h3 style={{ marginTop: 0 }}>Automations</h3>
    <p className="muted">Flows run on a daily sweep (and when you tap Run now). One marketing email per person per day, unsubscribed people are never emailed.</p>
    {msg && <div className="success" role="status">{msg}</div>}
    {err && <div className="error" role="alert">{err}</div>}
    {FLOW_DEFS.map(def => {
      const f = cfg[def.key];
      const isDays = def.key === 'winback';
      const delayValue = isDays ? Math.round(f.delayHours / 24) : f.delayHours;
      return <div key={def.key} style={{ borderTop: '1px solid var(--border,#e5e7eb)', padding: '14px 0' }}>
        <label className="row" style={{ gap: 10, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={f.enabled}
            onChange={e => set(def.key, { enabled: e.target.checked })} />
          <b>{def.label}</b>
        </label>
        <p className="muted" style={{ margin: '6px 0 10px' }}>{def.hint}</p>
        {f.enabled && def.key !== 'welcome' && <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label>{def.delayLabel}
            <input className="input" type="number" min={def.minDelay} max={def.maxDelay}
              style={{ width: 110, marginLeft: 8 }} value={delayValue}
              onChange={e => set(def.key, { delayHours: (Number(e.target.value) || def.minDelay) * (isDays ? 24 : 1) })} />
          </label>
        </div>}
        {f.enabled && (def.key === 'winback' || def.key === 'postPurchase') && <>
          <label htmlFor={`flow-${def.key}-subject`}>Subject</label>
          <input id={`flow-${def.key}-subject`} className="input" value={f.subject}
            onChange={e => set(def.key, { subject: e.target.value })} />
          <label htmlFor={`flow-${def.key}-body`}>Message</label>
          <textarea id={`flow-${def.key}-body`} className="input" rows={4} value={f.body}
            onChange={e => set(def.key, { body: e.target.value })} />
          <p className="muted" style={{ fontSize: 12 }}>{'Variables: {{customer_name}}, {{store_name}}'}{def.key === 'postPurchase' ? ', {{order_number}}' : ''}</p>
        </>}
      </div>;
    })}
    <label htmlFor="flow-password" style={{ display: 'block', marginTop: 14 }}>
      Your password (required to save or run automations)</label>
    <input id="flow-password" className="input" type="password" autoComplete="current-password"
      value={password} onChange={e => setPassword(e.target.value)}
      placeholder="Confirm with your password" />
    <div className="row" style={{ gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
      <button className="btn" disabled={!!busy} onClick={async () => {
        const d = await post({ action: 'save', automations: cfg, password }, 'save');
        if (d) { setCfg(d.automations); setMsg('Automations saved.'); router.refresh(); }
      }}>{busy === 'save' ? 'Saving…' : 'Save automations'}</button>
      <button className="btn secondary" disabled={!!busy} onClick={async () => {
        const d = await post({ action: 'run', password }, 'run');
        if (d) setMsg(`Flow sweep done: abandoned ${d.result.abandoned}, win-back ${d.result.winback}, thank-you ${d.result.postPurchase} sent.`);
      }}>{busy === 'run' ? 'Running…' : 'Run flows now'}</button>
    </div>
  </section>;
}
