'use client';
// Notifications centre: email send log, suppression list, honest
// SMS/WhatsApp preferences. Mounted under Settings → Notifications.
import { useEffect, useRef, useState } from 'react';
import { PanelPagination } from './panel-pagination';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';
import { useConfirm } from './modal-drawer';

const plain=(s:string)=>String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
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
  const [page, setPage] = useState(1); const [per, setPer] = useState(25);
  const [snap, setSnap] = useState('');
  const snapInit = useRef(false); const confirm = useConfirm();

  const load = async (status = filter, pg = page, pp = per) => {
    try {
      const qs = new URLSearchParams({ page: String(pg), per: String(pp), ...(status ? { status } : {}) });
      const r = await fetch(`${api}?${qs}`);
      const d = await r.json().catch(() => null);
      if (r.ok && d) { setData(d);
        if (!snapInit.current) { snapInit.current = true; setSnap(JSON.stringify(d.messaging)); } }
      else setMsg(humanError({ status: r.status, server: d?.error, action: 'Load', dataSafe: 'Nothing was changed.' }));
    } catch { setMsg(NETWORK_ERROR('Load')); }
  };
  useEffect(() => { load('', 1, 25); /* eslint-disable-next-line */ }, []);
  const post = async (body: any, okMsg: string) => {
    if (busy) return null;
    setBusy(true); setMsg('');
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(humanError({ status: r.status, server: d?.error, action: 'Save', dataSafe: 'Your saved notification settings are unchanged.' })); return null; }
      if (body.action === 'messaging') setSnap(JSON.stringify(body.action ? { smsOrderUpdates: body.smsOrderUpdates, whatsappOrderUpdates: body.whatsappOrderUpdates, whatsappCodConfirm: body.whatsappCodConfirm, senderId: String(body.senderId||'').trim() } : body));
      setMsg(d?.message || okMsg); await load(); return d;
    } catch { setMsg(NETWORK_ERROR('Save')); return null; }
    finally { setBusy(false); }
  };
  const m = data?.messaging;
  const dirty = !!m && snap !== '' && JSON.stringify(m) !== snap;
  useUnsavedGuard(dirty, 'notification preferences');
  if (!data) return msg ? <div className="card" style={{marginTop:18}}><div className="error" role="alert">{msg}</div><button className="btn secondary" style={{minHeight:48,marginTop:10}} onClick={()=>{setMsg('');load('',1,25);}}>Try again</button></div> : <p className="muted">Loading send log…</p>;
  const setM = (patch: any) => setData({ ...data, messaging: { ...m, ...patch } });

  return <div style={{ display: 'grid', gap: 18, marginTop: 18 }}>
    {msg && <p role="status">{msg}</p>}

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Email send log</h3>
      <p className="muted">Every store email attempt — sent, failed, skipped or suppressed.
        {Object.entries(data.counts || {}).map(([k, v]: any) => ` ${STATUS_LABEL[k] || k}: ${v}.`).join('')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {['', 'sent', 'failed', 'skipped', 'suppressed'].map(s =>
          <button key={s || 'all'} className="btn small" disabled={busy} aria-pressed={filter===s}
            style={{minHeight:44,...(filter === s ? { fontWeight: 800 } : {})}}
            onClick={() => { setFilter(s); setPage(1); load(s, 1, per); }}>{s ? STATUS_LABEL[s] : 'All'}</button>)}
      </div>
      {data.log.length === 0 ? <p className="muted">{filter ? `No ${STATUS_LABEL[filter] || filter} emails — try All.` : 'No emails yet. Order and newsletter emails will appear here.'}</p> :
        <div style={{ overflowX:'visible' }}><table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><colgroup><col style={{width:'22%'}}/><col style={{width:'30%'}}/><col style={{width:'26%'}}/><col style={{width:'22%'}}/></colgroup>
          <thead><tr><th>When</th><th>Email</th><th>To</th><th>Status</th></tr></thead>
          <tbody>{data.log.map((l: any) => <tr key={l.id}>
            <td>{new Date(l.createdAt).toLocaleString()}</td>
            <td>{l.templateKey?plain(l.templateKey):'—'}<br /><small className="muted">{l.subject}</small></td>
            <td>{l.toEmail}</td>
            <td>{STATUS_LABEL[l.status] || l.status}{l.status==='failed' && <><br /><small className="muted">Not delivered — check store mail in Settings → Integrations.</small></>}</td>
          </tr>)}</tbody></table></div>}
      <PanelPagination page={page} perPage={per} total={data.logTotal ?? data.log.length} label="Email send log"
        onSelect={(pg, pp) => { setPage(pg); setPer(pp); load(filter, pg, pp); }} />
    </section>

    <section className="card" style={{ padding: 18 }}>
      <h3 style={{ marginTop: 0 }}>Suppression list</h3>
      <p className="muted">These addresses never get marketing email again. Bounce/complaint also
        blocks order emails; unsubscribe still allows order emails. Unsubscribing from your
        newsletter adds people here automatically.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="input" type="email" aria-label="Email to suppress" autoComplete="off" placeholder="email@example.com" value={email}
          onChange={e => setEmail(e.target.value)} style={{ flex: '1 1 220px', minHeight: 48, fontSize: 16 }} />
        <button className="btn" style={{minHeight:48}} disabled={busy || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())}
          onClick={async () => { if (!(await confirm({ title: `Stop marketing email to ${email.trim()}?`, description: 'They get no marketing email again until you remove them below. Order emails still go through.', confirmLabel: 'Suppress', cancelLabel: 'Keep emailing' }))) return; if (await post({ action: 'suppress', email: email.trim(), reason }, 'Added to suppression list.')) setEmail(''); }}>
          Suppress</button>
      </div>
      {!!email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && <p role="alert" style={{color:'#b91c1c',fontWeight:650}}>That email looks incomplete — check it before suppressing, or the wrong person stays blocked.</p>}
      {(data.suppressionTotal ?? data.suppressions.length) > data.suppressions.length &&
        <p className="muted" role="status">Showing latest {data.suppressions.length} of {data.suppressionTotal} suppressed addresses.</p>}
      {data.suppressions.length === 0 ? <p className="muted">Nobody suppressed yet.</p> :
        <table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><tbody>{data.suppressions.map((s: any) => <tr key={s.id}>
          <td>{s.email}</td><td>{plain(s.reason)}{s.source ? ` · ${plain(s.source)}` : ''}</td>
          <td>{new Date(s.createdAt).toLocaleDateString()}</td>
          <td>{s.reason === 'manual'
            ? <button className="btn small" style={{minHeight:44}} disabled={busy}
              onClick={async () => { if (await confirm({ title: `Email ${s.email} again?`, description: 'Marketing email can go to them again from the next send.', confirmLabel: 'Remove from list', cancelLabel: 'Keep suppressed' })) post({ action: 'unsuppress', email: s.email }, 'Removed from suppression list.'); }}>Remove</button>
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
        <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6, minHeight:44, cursor: 'pointer' }}>
          <input type="checkbox" style={{ width: 20, height: 20 }} checked={!!m[key]}
            onChange={e => setM({ [key]: e.target.checked })} /><b>{label}</b></label>)}
      <div style={{ maxWidth: 320, marginTop: 14 }}>
        <label htmlFor="nc-sender">SMS sender ID (when you connect a provider)</label>
        <input id="nc-sender" className="input" maxLength={20} value={m.senderId} placeholder="e.g. MYSTORE"
          onChange={e => setM({ senderId: e.target.value })} />
      </div>
      <div className="row" style={{ marginTop: 16, gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn" disabled={busy || !dirty}
          onClick={() => post({ action: 'messaging', ...m }, 'Preferences saved. Nothing will send until a provider is connected.')}>
          {busy ? 'Saving…' : dirty ? 'Save preferences' : 'Saved ✓'}</button>
        <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 650 }}>
          <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 99, background: busy || dirty ? '#f59e0b' : '#22c55e' }} />
          {busy ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
      </div>
      <p style={{display:'flex',gap:8,flexWrap:'wrap',margin:'14px 0 0'}}>
        <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${slug}/apps#app-whatsapp`}>WhatsApp Chat in Apps →</a>
        <a className="btn secondary small" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`/dashboard/${slug}/email-templates`}>Email templates &amp; store mail →</a></p>
    </section>
  </div>;
}
