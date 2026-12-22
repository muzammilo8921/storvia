'use client';
import CustomSelect from './custom-select';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from './modal-drawer';

type Campaign = any;
const glass: React.CSSProperties = {
  background: 'linear-gradient(145deg,rgba(255,255,255,.82),rgba(237,233,254,.62))',
  border: '1px solid rgba(255,255,255,.75)', borderRadius: 22, padding: 24,
  boxShadow: '0 18px 45px rgba(76,29,149,.14)', backdropFilter: 'blur(14px)',
};
const statusColor: Record<string, string> = {
  draft: '#6b7280', scheduled: '#b45309', sending: '#2563eb', sent: '#047857', failed: '#dc2626',
};

export function NewsletterCampaigns({ initial, counts, audiences, smtpConfigured, ownerEmail }:
  { initial: Campaign[]; counts: Record<string, number>; audiences: any[]; smtpConfigured: boolean; ownerEmail: string }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [list, setList] = useState<Campaign[]>(initial);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<any>({ name: '', subject: '', preheader: '', body: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const stats = useMemo(() => ({
    total: list.length,
    sent: list.filter(c => c.status === 'sent').length,
    scheduled: list.filter(c => c.status === 'scheduled').length,
    delivered: list.reduce((n, c) => n + (c.sent || 0), 0),
    failed: list.reduce((n, c) => n + (c.failed || 0), 0),
  }), [list]);

  async function call(action: string, extra: any = {}) {
    setBusy(action); setMsg(''); setErr('');
    try {
      const r = await fetch('/api/owner/newsletter', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: editing?.id || '', ...form, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Failed.'); return null; }
      const fresh = await fetch('/api/owner/newsletter').then(x => x.json()).catch(() => null);
      if (fresh?.campaigns) setList(fresh.campaigns);
      router.refresh();
      return d;
    } catch {
      // A thrown fetch (offline/timeout) must not leave `busy` set forever,
      // which would disable every button until a manual page reload.
      setErr('Network error — check your connection and try again. Refresh the page to confirm the latest campaign state before retrying a send.');
      return null;
    } finally { setBusy(''); }
  }
  function edit(c: Campaign) {
    setEditing(c);
    setForm({ name: c.name, subject: c.subject, preheader: c.preheader || '', body: c.body, ctaLabel: c.ctaLabel || '', ctaUrl: c.ctaUrl || '', audience: c.audience, scheduledAt: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function reset() {
    setEditing(null);
    setForm({ name: '', subject: '', preheader: '', body: '', ctaLabel: '', ctaUrl: '', audience: 'platform', scheduledAt: '' });
  }
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  return <div>
    <h1 style={{ marginBottom: 4 }}>Newsletter campaigns</h1>
    <p className="muted">Compose, test, schedule and send real email campaigns to your subscribers and store owners.</p>
    {!smtpConfigured && <div className="error" style={{ marginTop: 14 }}>
      SMTP is not configured yet, so campaigns can be drafted and scheduled but will not send.
      Set <b>SMTP_HOST</b>, <b>SMTP_USER</b> and <b>SMTP_PASS</b> in the server environment, then send again — nothing is counted as sent until mail actually goes out.
    </div>}
    {msg && <div className="success" role="status" aria-live="polite" style={{ marginTop: 14 }}>{msg}</div>}
    {err && <div className="error" role="alert" style={{ marginTop: 14 }}>{err}</div>}

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14, margin: '18px 0' }}>
      {[['Campaigns', stats.total], ['Sent campaigns', stats.sent], ['Scheduled', stats.scheduled], ['Emails delivered', stats.delivered], ['Failed', stats.failed]]
        .map(([label, v]) => <div key={label as string} style={glass}><div style={{ fontSize: 28, fontWeight: 800 }}>{v}</div><div className="muted">{label}</div></div>)}
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 18, alignItems: 'start' }}>
      <form style={glass} onSubmit={e => e.preventDefault()}>
        <h2 style={{ marginTop: 0 }}>{editing ? `Edit: ${editing.name}` : 'New campaign'}</h2>
        <label>Campaign name (only you see this)</label>
        <input className="input" value={form.name} onChange={set('name')} placeholder="July feature launch" />
        <label style={{ display: 'block', marginTop: 14 }}>Subject</label>
        <input className="input" value={form.subject} onChange={set('subject')} placeholder="Something new on Storvia" />
        <label style={{ display: 'block', marginTop: 14 }}>Preheader (inbox preview text)</label>
        <input className="input" value={form.preheader} onChange={set('preheader')} placeholder="A quick look at what changed" />
        <label style={{ display: 'block', marginTop: 14 }}>Audience</label>
        <CustomSelect className="input" value={form.audience} onChange={set('audience')}>
          {audiences.map(a => <option key={a.id} value={a.id}>{a.label} — {counts[a.id] ?? 0} people</option>)}
        </CustomSelect>
        <p className="muted" style={{ fontSize: 13 }}>{audiences.find(a => a.id === form.audience)?.hint}. This campaign will go to <b>{counts[form.audience] ?? 0}</b> recipient(s).</p>
        <label style={{ display: 'block', marginTop: 8 }}>Message</label>
        <textarea className="input" rows={9} value={form.body} onChange={set('body')}
          placeholder={'Assalam o Alaikum,\n\nWrite your update here. Blank lines make new paragraphs.'} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
          <div><label>Button label (optional)</label><input className="input" value={form.ctaLabel} onChange={set('ctaLabel')} placeholder="Open Storvia" /></div>
          <div><label>Button link</label><input className="input" value={form.ctaUrl} onChange={set('ctaUrl')} placeholder="https://…" /></div>
        </div>
        <label style={{ display: 'block', marginTop: 14 }}>Schedule for (optional)</label>
        <input className="input" type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')} />
        <p className="muted" style={{ fontSize: 13 }}>Scheduled campaigns send automatically when due the next time this page or the campaigns API is opened.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
          <button className="btn secondary" disabled={!!busy} onClick={async () => {
            const d = await call(editing ? 'update' : 'create');
            if (d) { setMsg('Draft saved.'); if (!editing && d.campaign) setEditing(d.campaign); }
          }}>{busy ? '…' : 'Save draft'}</button>
          <button className="btn secondary" disabled={!!busy} onClick={async () => {
            const d = await call('test'); if (d) setMsg(`Test email sent to ${d.sentTo || ownerEmail}.`);
          }}>Send test to me</button>
          <button className="btn secondary" disabled={!!busy || !editing} onClick={async () => {
            const d = await call('schedule'); if (d) setMsg(`Scheduled for ${new Date(d.campaign.scheduledAt).toLocaleString()}.`);
          }}>Schedule</button>
          <button className="btn" disabled={!!busy || !editing} onClick={async () => {
            if (!(await confirmDialog({
              title: `Send "${form.subject || 'this campaign'}" now?`,
              description: `This will go to ${counts[form.audience] ?? 0} recipient(s) straight away and cannot be unsent. Send a test to yourself first if you have not already.`,
              confirmLabel: 'Send now', cancelLabel: 'Not yet' }))) return;
            const d = await call('send');
            if (d?.campaign) { setMsg(`Sent to ${d.campaign.sent} of ${d.campaign.recipients} recipients${d.campaign.failed ? ` (${d.campaign.failed} failed)` : ''}.`); reset(); }
          }}>{busy === 'send' ? 'Sending…' : 'Send now'}</button>
          {editing && <button type="button" className="btn secondary" disabled={!!busy} onClick={reset}>New campaign</button>}
        </div>
        {!editing && <p className="muted" style={{ fontSize: 13 }}>Save the draft first, then Schedule or Send now unlocks.</p>}
      </form>

      <div style={glass}>
        <h2 style={{ marginTop: 0 }}>Live preview</h2>
        <div style={{ background: '#0b1020', borderRadius: 18, padding: 18 }}>
          <div style={{ background: 'rgba(255,255,255,.97)', borderRadius: 18, padding: 24 }}>
            <p style={{ margin: '0 0 4px', color: '#7c3aed', fontWeight: 800, letterSpacing: 2, fontSize: 12 }}>STORVIA</p>
            <h3 style={{ margin: '0 0 14px' }}>{form.subject || 'Your subject line'}</h3>
            {(form.body || 'Your message will appear here…').split(/\n{2,}/).map((p: string, i: number) =>
              <p key={i} style={{ lineHeight: 1.65, color: '#374151', whiteSpace: 'pre-line' }}>{p}</p>)}
            {form.ctaLabel && <span style={{ display: 'inline-block', marginTop: 12, background: 'linear-gradient(135deg,#7c3aed,#db2777)', color: '#fff', fontWeight: 700, padding: '12px 24px', borderRadius: 999 }}>{form.ctaLabel}</span>}
          </div>
        </div>
      </div>
    </div>

    <div className="card" style={{ overflowX: 'auto', marginTop: 20 }}>
      <h2 style={{ marginTop: 0 }}>All campaigns</h2>
      {list.length === 0 ? <EmptyState compact bare kind="campaigns" /> :
        <table><thead><tr><th>Campaign</th><th>Audience</th><th>Status</th><th>Recipients</th><th>Sent / Failed</th><th>When</th><th></th></tr></thead>
          <tbody>{list.map(c => <tr key={c.id}>
            <td><b>{c.name}</b><br /><span className="muted">{c.subject}</span>{c.lastError && <><br /><span style={{ color: '#dc2626', fontSize: 13 }}>{c.lastError}</span></>}</td>
            <td>{audiences.find(a => a.id === c.audience)?.label || c.audience}</td>
            <td><span className="pill" style={{ color: statusColor[c.status] || '#6d28d9' }}>{c.status}</span></td>
            <td>{c.recipients || '—'}</td><td>{c.sent || 0} / {c.failed || 0}</td>
            <td>{c.sentAt ? new Date(c.sentAt).toLocaleString() : c.scheduledAt ? `⏰ ${new Date(c.scheduledAt).toLocaleString()}` : new Date(c.createdAt).toLocaleDateString()}</td>
            <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {c.status !== 'sent' && c.status !== 'sending' && <button className="btn secondary small" disabled={!!busy} onClick={() => edit(c)}>Edit</button>}
              {c.status === 'scheduled' && <button className="btn secondary small" disabled={!!busy} onClick={async () => { await call('unschedule', { id: c.id }); }}>Unschedule</button>}
              <button className="btn secondary small" disabled={!!busy} onClick={async () => { const d = await call('duplicate', { id: c.id }); if (d) setMsg('Duplicated as a new draft.'); }}>Duplicate</button>
              <button className="btn danger small" disabled={!!busy} onClick={async () => { if (await confirmDialog({
                title: `Delete campaign "${c.name}"?`, danger: true,
                description: 'The draft and its send history will be removed. This cannot be undone.',
                confirmLabel: 'Delete campaign', cancelLabel: 'Keep it' })) { await call('delete', { id: c.id }); if (editing?.id === c.id) reset(); } }}>Delete</button>
            </div></td>
          </tr>)}</tbody></table>}
    </div>
  </div>;
}
