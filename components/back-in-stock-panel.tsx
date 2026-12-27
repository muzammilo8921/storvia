'use client';
import { useCallback, useEffect, useState } from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';

/** Merchant view of back-in-stock demand: who is waiting for what, restock
 *  priority, manual notify, and cleanup. On the Inventory page. */
export function BackInStockPanel({ slug }: { slug: string }) {
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [busy, setBusy] = useState(''); const [loadErr, setLoadErr] = useState(''); const confirm = useConfirm();
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`);
      if (r.ok) { setData(await r.json().catch(() => null)); setLoadErr(''); }
      else { const d = await r.json().catch(() => ({})); setLoadErr(humanError({status:r.status,server:d.error,action:'Loading back-in-stock requests'})); }
    } catch { setLoadErr(NETWORK_ERROR('Loading back-in-stock requests')); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  if (!data) return loadErr ? <section className="card" style={{ marginTop: 24 }} aria-label="Back in stock requests">
    <h2 style={{ marginTop: 0 }}>Back-in-stock requests</h2>
    <div className="error" role="alert">{loadErr}</div>
    <button className="btn secondary" style={{minHeight:44,marginTop:10}} onClick={load}>Try again</button>
  </section> : null;
  async function notify(dmd: any) {
    if (busy) return;
    if (!(await confirm({ title: `Email ${dmd.waiting} waiting customer${dmd.waiting===1?'':'s'} about “${dmd.productTitle}”?`,
      description: 'They get a back-in-stock email now. Only send this if the product is really available again.',
      confirmLabel: 'Send email', cancelLabel: 'Not yet' }))) return;
    setBusy(dmd.productId); setErr(''); setMsg('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: dmd.productId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(humanError({status:r.status,server:d.error,action:'Notify',dataSafe:'No notification was sent.'})); return; }
      setMsg(d.sent ? `Emailed ${d.sent} waiting customer${d.sent===1?'':'s'}.` : 'No email was sent — nobody is waiting for this product any more.'); load();
    } catch { setErr(NETWORK_ERROR('Notify') + ' No notification was sent.'); }
    finally { setBusy(''); }
  }
  async function remove(a: any) {
    if (busy) return;
    if (!(await confirm({ title: `Remove ${a.email} from the waiting list?`, danger: true,
      description: `They will not get a back-in-stock email for ${a.product?.title || 'this product'}.`,
      confirmLabel: 'Remove', cancelLabel: 'Keep them' }))) return;
    setBusy(a.id); setErr(''); setMsg('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: a.id }) });
      if (!r.ok) { const d = await r.json().catch(() => ({}));
        setErr(humanError({status:r.status,server:d.error,action:'Remove request',dataSafe:'The request is still saved.'})); return; }
      setMsg('Request removed.'); load();
    } catch { setErr(NETWORK_ERROR('Remove request') + ' The request is still saved.'); }
    finally { setBusy(''); }
  }
  return (
    <section className="card" style={{ marginTop: 24 }} aria-label="Back in stock requests">
      <h2 style={{ marginTop: 0 }}>Back-in-stock requests</h2>
      {msg && <div className="success" role="status">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <p className="muted">{data.pending} waiting · {data.notified} notified.
        Restocking a product emails its waiting customers automatically.</p>
      {data.demand?.length > 0 && <>
        <h3>Restock demand</h3>
        {data.demand.map((d: any) => (
          <p key={`${d.productId}:${d.variantId}`} className="row between" style={{ margin: '6px 0' }}>
            <span><b>{d.productTitle}</b>{d.variantTitle ? ` · ${d.variantTitle}` : ''}
              <span className="muted"> — {d.waiting} waiting since {new Date(d.oldestAt).toLocaleDateString()}</span></span>
            <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => notify(d)}>{busy===d.productId?'Sending…':'Notify now'}</button>
          </p>))}
      </>}
      {data.alerts?.length > 0 && <>
        <h3>Requests</h3>
        {data.alerts.length > 30 && <p className="muted" role="status">Showing latest 30 of {data.alerts.length} requests.</p>}
        {data.alerts.slice(0, 30).map((a: any) => (
          <p key={a.id} className="row between" style={{ margin: '6px 0' }}>
            <span style={{overflowWrap:'anywhere'}}>{a.email} · {a.product?.title || 'Product'}{a.variantTitle ? ` · ${a.variantTitle}` : ''}
              <span className="pill" style={{ marginLeft: 8 }}>{{pending:'Waiting',notified:'Emailed',sent:'Emailed'}[a.status as 'pending'] || String(a.status||'').replace(/_/g,' ')}</span></span>
            <button className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => remove(a)}>Remove</button>
          </p>))}
      </>}
      {!data.alerts?.length && <p className="muted">No requests yet. Sold-out products show a notify-me form when this app is on.</p>}
    </section>
  );
}
