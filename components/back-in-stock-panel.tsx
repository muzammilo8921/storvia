'use client';
import { useCallback, useEffect, useState } from 'react';

/** Merchant view of back-in-stock demand: who is waiting for what, restock
 *  priority, manual notify, and cleanup. On the Inventory page. */
export function BackInStockPanel({ slug }: { slug: string }) {
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const r = await fetch(`/api/dashboard/${slug}/back-in-stock`);
    if (r.ok) setData(await r.json().catch(() => null));
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  async function notify(productId: string) {
    setErr(''); setMsg('');
    const r = await fetch(`/api/dashboard/${slug}/back-in-stock`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error || 'Could not notify.'); return; }
    setMsg(`Emailed ${d.sent} waiting customer(s).`); load();
  }
  async function remove(id: string) {
    await fetch(`/api/dashboard/${slug}/back-in-stock`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }) }).catch(() => {});
    load();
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
            <button className="btn secondary small" onClick={() => notify(d.productId)}>Notify now</button>
          </p>))}
      </>}
      {data.alerts?.length > 0 && <>
        <h3>Requests</h3>
        {data.alerts.slice(0, 30).map((a: any) => (
          <p key={a.id} className="row between" style={{ margin: '6px 0' }}>
            <span>{a.email} · {a.product?.title || 'Product'}{a.variantTitle ? ` · ${a.variantTitle}` : ''}
              <span className="pill" style={{ marginLeft: 8 }}>{a.status}</span></span>
            <button className="btn danger small" onClick={() => remove(a.id)}>Remove</button>
          </p>))}
      </>}
      {!data.alerts?.length && <p className="muted">No requests yet. Sold-out products show a notify-me form when this app is on.</p>}
    </section>
  );
}
