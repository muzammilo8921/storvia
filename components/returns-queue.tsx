'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import CustomSelect from './custom-select';
import { reasonLabel, toMajor } from '@/lib/returns';
import { PanelPagination } from '@/components/panel-pagination';

export function ReturnsQueue({ slug, canWrite }: { slug: string; canWrite: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(10);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [receive, setReceive] = useState<Record<string, Record<string, { r: number; s: number; d: number }>>>({});
  async function load() {
    try {
      const r = await fetch(`/api/dashboard/${slug}/returns${filter ? `?status=${filter}` : ''}`);
      if (r.ok) { setData(await r.json()); setErr(''); }
      else setErr('Could not load returns.');
    } catch { setErr('Could not load returns. Check your connection.'); }
  }
  useEffect(() => { load(); }, [filter]); // eslint-disable-line
  async function act(url: string, body: any, okMsg: string) {
    setErr(''); setMsg('');
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error || 'Could not save.'); return; }
    setMsg(okMsg); await load(); router.refresh();
  }
  const fmt = (minor: number, cur = 'PKR') => `${cur} ${toMajor(minor, cur).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (!data) return err
    ? <p className="error" role="alert">{err} <button type="button" className="btn secondary small" onClick={load}>Retry</button></p>
    : <p className="muted">Loading returns…</p>;
  return (
    <div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row" style={{ gap: 10, flexWrap:'wrap', overflowX:'visible', width: '100%', margin: '14px 0', paddingBottom: 2 }}>
        {['', 'requested', 'approved', 'inspected', 'completed', 'declined'].map(s => (
          <button key={s || 'all'} type="button" className={`btn small ${filter === s ? '' : 'secondary'}`}
            aria-pressed={filter === s}
            onClick={() => { setFilter(s); setPage(1); }}>{s || 'All'}</button>
        ))}
        <Link className="btn secondary small" href={`/dashboard/${slug}/settings`}>Return rules in Settings</Link>
      </div>

      {!!data.pendingPayouts?.length && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3 style={{ marginTop: 0 }}>Pending payouts</h3>
          {data.pendingPayouts.map((r: any) => (
            <p key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span>{r.number} · {fmt(r.amountMinor, r.currency)} · {r.method.replace('_', ' ')} · {r.status}
                {' · '}<Link href={`/dashboard/${slug}/orders/${r.order.id}`}>{r.order.number}</Link> {r.order.email}</span>
              {canWrite && r.status === 'pending' && (
                <button type="button" className="btn small"
                  onClick={() => act(`/api/dashboard/${slug}/refunds/${r.id}/mark-paid`,
                    { note: window.prompt('Payout reference / note (optional)') || '' }, 'Payout marked paid.')}>
                  Mark paid</button>)}
            </p>
          ))}
        </div>
      )}

      {!data.cases.length && <div className="card"><p className="muted" style={{ margin: 0 }}>No return cases{filter ? ` with status ${filter}` : ''} yet.</p></div>}
      {data.cases.slice((Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage))) - 1) * perPage,
        Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage))) * perPage).map((c: any) => (
        <div key={c.id} className="card" style={{ marginBottom: 16 }}>
          <p className="row between" style={{ flexWrap: 'wrap', gap: 8, marginTop: 0 }}>
            <span><b>{c.number}</b> · {c.kind.replace('_', ' ')} → {c.outcome.replace('_', ' ')} · <b>{c.status}</b>
              {' · '}{reasonLabel(c.reasonCode)}{c.reasonNote ? ` — ${c.reasonNote}` : ''}</span>
            {c.order && <Link href={`/dashboard/${slug}/orders/${c.order.id}`}>{c.order.number}</Link>}
          </p>
          <p className="muted" style={{ fontSize: 13 }}>
            {c.order?.name} · {c.order?.email} · {new Date(c.createdAt).toLocaleString()}
            {c.returnTracking ? ` · return tracking ${c.returnTracking}` : ''}
            {c.balanceDueMinor > 0 ? ` · balance due ${fmt(c.balanceDueMinor, c.order?.currency)}` : ''}
            {c.declineReason ? ` · declined: ${c.declineReason}` : ''}
          </p>
          {c.photoUrl && <p><a href={c.photoUrl} target="_blank" rel="noreferrer">Customer photo</a></p>}
          {c.lines.map((l: any) => {
            const cur = receive[c.id]?.[l.id] || { r: l.qtyReceived || l.qtyRequested, s: l.qtyRestock || l.qtyRequested, d: l.qtyDamaged || 0 };
            const set = (patch: any) => setReceive(prev => ({ ...prev, [c.id]: { ...(prev[c.id] || {}), [l.id]: { ...cur, ...patch } } }));
            return (
              <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
                <span style={{ flex: '1 1 200px' }}>{l.title}{l.variant ? ` (${l.variant})` : ''} × {l.qtyRequested}
                  <span className="muted"> · paid {fmt(l.unitPaidMinor, c.order?.currency)}
                    {l.exchangeProductId ? ` · exchange × ${l.exchangeQty}` : ''}</span></span>
                {canWrite && ['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (
                  <>
                    <label style={{ fontSize: 12 }}>Received <input className="input" type="number" min={0} max={l.qtyRequested} style={{ width: 64 }}
                      value={cur.r} onChange={e => set({ r: Number(e.target.value) || 0 })} /></label>
                    <label style={{ fontSize: 12 }}>Restock <input className="input" type="number" min={0} max={l.qtyRequested} style={{ width: 64 }}
                      value={cur.s} onChange={e => set({ s: Number(e.target.value) || 0 })} /></label>
                    <label style={{ fontSize: 12 }}>Damaged <input className="input" type="number" min={0} max={l.qtyRequested} style={{ width: 64 }}
                      value={cur.d} onChange={e => set({ d: Number(e.target.value) || 0 })} /></label>
                  </>)}
              </div>
            );
          })}
          {!!c.refunds?.length && <p className="muted" style={{ fontSize: 13 }}>
            {c.refunds.map((r: any) => `${r.number} ${fmt(r.amountMinor, r.currency)} ${r.method.replace('_', ' ')} ${r.status}${r.storeCreditCode ? ` ${r.storeCreditCode}` : ''}`).join(' · ')}
          </p>}
          {canWrite && (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {c.status === 'requested' && <>
                <button type="button" className="btn small" onClick={() =>
                  act(`/api/dashboard/${slug}/returns/${c.id}/approve`,
                    { instructions: window.prompt('Return instructions for the customer', c.instructions || '') || '' }, 'Approved.')}>Approve</button>
                <button type="button" className="btn secondary small" onClick={() => {
                  const reason = window.prompt('Reason for declining (shown to the customer)');
                  if (!reason?.trim()) return;
                  act(`/api/dashboard/${slug}/returns/${c.id}/decline`,
                    { declineReason: reason.trim() }, 'Declined.');
                }}>Decline</button>
              </>}
              {['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (
                <button type="button" className="btn secondary small" onClick={() =>
                  act(`/api/dashboard/${slug}/returns/${c.id}/receive`, {
                    lines: c.lines.map((l: any) => { const v = receive[c.id]?.[l.id] || { r: l.qtyRequested, s: l.qtyRequested, d: 0 };
                      return { lineId: l.id, qtyReceived: v.r, qtyRestock: v.s, qtyDamaged: v.d }; }),
                  }, 'Received and restocked.')}>Receive items</button>)}
              {['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (
                <button type="button" className="btn small" onClick={() => {
                  if (['return', 'exchange'].includes(c.kind) && !['received', 'inspected'].includes(c.status)
                    && !window.confirm('Items have not been marked received yet. Settle anyway?')) return;
                  act(`/api/dashboard/${slug}/returns/${c.id}/settle`, {}, 'Settled.');
                }}>
                  Settle {c.outcome.replace('_', ' ')}</button>)}
            </div>
          )}
        </div>
      ))}

      {!!data.cases.length && <PanelPagination
        page={Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage)))}
        perPage={perPage} total={data.cases.length} label="Returns pages"
        onSelect={(pg, per) => { setPerPage(per); setPage(pg); }} />}
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Returns report</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          By reason: {data.report.byReason.map((r: any) => `${reasonLabel(r.reasonCode)} ${r.count}`).join(' · ') || '—'}
        </p>
        <p className="muted" style={{ fontSize: 13 }}>
          Top returned: {data.report.topReturned.map((r: any) => `${r.title} × ${r.qty}`).join(' · ') || '—'}
        </p>
      </div>
    </div>
  );
}
