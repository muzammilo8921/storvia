'use client';
// Notifications centre: email send log, suppression list, honest
// SMS/WhatsApp preferences. Mounted under Settings → Notifications.
import { useEffect, useState } from 'react';

const STATUS_LABEL: Record<string, string> = {
  sent: '✅ Sent', failed: '❌ Failed', dev: '🧪 Dev (not delivered)',
  skipped: '⏭️ Skipped', suppressed: '🚫 Suppressed',
};

export function NotificationsCenter({ slug }: { slug: string }) {
  const api = `/api/dashboard/${slug}/notifications`;
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('manual');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (status = filter) => {
    const r = await fetch(status ? `${api}?status=${status}` : api);
    const d = await r.json().catch(() => null);
    if (r.ok && d) setData(d); else setMsg(d?.error || 'Could not load notifications.');
  };
  useEffect(() => { load(''); /* eslint-disable-next-line */ }, []);
  const post = async (body: any, okMsg: string) => {
    setBusy(true); setMsg('');
    const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    setBusy(false);
    if (!r.ok) { setMsg(d?.error || 'Could not save.'); return null; }
    setMsg(okMsg); await load(); return d;
  };
  if (!data) return <p className="muted">{msg || 'Loading send log…'}</p>;
  const m = data.messaging;
  const setM = (patch: any) => setData({ ...data, messaging: { ...m, ...patch } });

  return <div style={{ display: 'grid', gap: 18, marginTop: 18 }}>
    {msg && <p role="status">{msg}</p>}

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Email send log</h3>
      <p className="muted">Every store email attempt — sent, failed, skipped or suppressed.
        {Object.entries(data.counts || {}).map(([k, v]: any) => ` ${STATUS_LABEL[k] || k}: ${v}.`).join('')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {['', 'sent', 'failed', 'skipped', 'suppressed'].map(s =>
          <button key={s || 'all'} className="btn small" disabled={busy}
            style={filter === s ? { fontWeight: 800 } : undefined}
            onClick={() => { setFilter(s); load(s); }}>{s ? STATUS_LABEL[s] : 'All'}</button>)}
      </div>
      {data.log.length === 0 ? <p className="muted">No emails yet. Order and newsletter emails will appear here.</p> :
        <div style={{ overflowX:'visible' }}><table>
          <thead><tr><th>When</th><th>Email</th><th>To</th><th>Status</th></tr></thead>
          <tbody>{data.log.map((l: any) => <tr key={l.id}>
            <td>{new Date(l.createdAt).toLocaleString()}</td>
            <td>{l.templateKey || '—'}<br /><small className="muted">{l.subject}</small></td>
            <td>{l.toEmail}</td>
            <td>{STATUS_LABEL[l.status] || l.status}{l.error && <><br /><small className="muted">{l.error}</small></>}</td>
          </tr>)}</tbody></table></div>}
    </section>

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Suppression list</h3>
      <p className="muted">These addresses never get marketing email again. Bounce/complaint also
        blocks order emails; unsubscribe still allows order emails. Unsubscribing from your
        newsletter adds people here automatically.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="input" type="email" placeholder="email@example.com" value={email}
          onChange={e => setEmail(e.target.value)} style={{ flex: '1 1 220px' }} />
        <select className="input" value={reason} onChange={e => setReason(e.target.value)} style={{ width: 'auto' }} aria-label="Suppression reason">
          <option value="manual">Manual</option>
        </select>
        <button className="btn" disabled={busy || !email.trim()}
          onClick={async () => { if (await post({ action: 'suppress', email: email.trim(), reason }, 'Added to suppression list.')) setEmail(''); }}>
          Suppress</button>
      </div>
      {data.suppressions.length === 0 ? <p className="muted">Nobody suppressed yet.</p> :
        <table><tbody>{data.suppressions.map((s: any) => <tr key={s.id}>
          <td>{s.email}</td><td>{s.reason}{s.source ? ` · ${s.source}` : ''}</td>
          <td>{new Date(s.createdAt).toLocaleDateString()}</td>
          <td>{s.reason === 'manual'
            ? <button className="btn small" disabled={busy}
              onClick={() => post({ action: 'unsuppress', email: s.email }, 'Removed from suppression list.')}>Remove</button>
            : <span className="muted" style={{ fontSize: 12 }}>{s.reason === 'unsubscribe' ? 'Clears on re-subscribe + confirm' : 'Cannot be removed'}</span>}</td>
        </tr>)}</tbody></table>}
    </section>

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>SMS &amp; WhatsApp</h3>
      <p className="card" style={{ padding: 12 }}>⚠️ {data.messagingStatus.note}</p>
      {([
        ['smsOrderUpdates', 'SMS order updates (preference — needs your SMS provider)'],
        ['whatsappOrderUpdates', 'WhatsApp order updates (preference — needs WhatsApp Business API)'],
        ['whatsappCodConfirm', 'WhatsApp COD confirmation link on orders (works today, you tap to send)'],
      ] as const).map(([key, label]) =>
        <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, cursor: 'pointer' }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={!!m[key]}
            onChange={e => setM({ [key]: e.target.checked })} /><b>{label}</b></label>)}
      <div style={{ maxWidth: 320, marginTop: 14 }}>
        <label>SMS sender ID (when you connect a provider)</label>
        <input className="input" maxLength={20} value={m.senderId} placeholder="e.g. MYSTORE"
          onChange={e => setM({ senderId: e.target.value })} />
      </div>
      <button className="btn" style={{ marginTop: 16 }} disabled={busy}
        onClick={() => post({ action: 'messaging', ...m }, 'Preferences saved. Nothing will send until a provider is connected.')}>
        Save preferences</button>
      <p className="muted">WhatsApp chat button: <a href={`/dashboard/${slug}/apps`}>Apps</a> ·
        Email wording &amp; store mail: <a href={`/dashboard/${slug}/email-templates`}>Email templates</a></p>
    </section>
  </div>;
}
