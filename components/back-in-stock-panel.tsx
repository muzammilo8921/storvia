'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useConfirm} from './modal-drawer';

/** Merchant view of back-in-stock demand: who is waiting for what, restock
 *  priority, manual notify, and cleanup. On the Inventory page. */
export function BackInStockPanel({ slug }: { slug: string }) {
  const [data, setData] = useState<any>(null);
  const [result, setResult] = useState<{zone:string;id?:string;text:string;err?:boolean}|null>(null);
  const [busy, setBusy] = useState(''); const [loadErr, setLoadErr] = useState(''); const confirm = useConfirm();
  const acting = useRef(false); // lock from first tap, before the confirm (double-tap queued two dialogs)
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`);
      const d = await r.json().catch(() => null);
      // Corrupt/ok:false load used to setData as-is: a non-array demand/
      // alerts then crashed .map, and ok:false read as an empty list.
      if (r.ok && d && d.ok !== false) { setData({ ...d,
        demand: Array.isArray(d.demand) ? d.demand.filter((x: any) => x && typeof x === 'object') : [],
        alerts: Array.isArray(d.alerts) ? d.alerts.filter((x: any) => x && typeof x === 'object') : [] }); setLoadErr(''); }
      else setLoadErr(humanError({status:r.status,server:d?.error,action:'Loading back-in-stock requests'}));
    } catch { setLoadErr(NETWORK_ERROR('Loading back-in-stock requests')); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);
  if (!data) return loadErr ? <section className="card" style={{ marginTop: 24 }} aria-label="Back in stock requests">
    <h2 style={{ marginTop: 0 }}>Back-in-stock requests</h2>
    <div className="error" role="alert">{loadErr}</div>
    <button className="btn secondary" style={{minHeight:44,marginTop:10}} onClick={load}>Try again</button>
  </section> : null;
  async function notify(dmd: any) {
    if (acting.current) return; acting.current = true;
    try { await notifyInner(dmd); } finally { acting.current = false; }
  }
  async function notifyInner(dmd: any) {
    if (!(await confirm({ title: `Email ${dmd.waiting} waiting customer${dmd.waiting===1?'':'s'} about “${dmd.productTitle}”?`,
      description: 'They get a back-in-stock email now. Only send this if the product is really available again.',
      confirmLabel: 'Send email', cancelLabel: 'Not yet' }))) return;
    setBusy(dmd.productId); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: dmd.productId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setResult({zone:'demand',id:dmd.productId,err:true,text:humanError({status:r.status,server:d.error,action:'Notify',dataSafe:'No notification was sent.'})}); return; }
      setResult({zone:'demand',id:dmd.productId,text:d.sent ? `Emailed ${d.sent} waiting customer${d.sent===1?'':'s'}.` : 'No email was sent — nobody is waiting for this product any more.'}); load();
    } catch { setResult({zone:'demand',id:dmd.productId,err:true,text:NETWORK_ERROR('Notify') + ' No notification was sent.'}); }
    finally { setBusy(''); }
  }
  async function remove(a: any) {
    if (acting.current) return; acting.current = true;
    try { await removeInner(a); } finally { acting.current = false; }
  }
  async function removeInner(a: any) {
    if (!(await confirm({ title: `Remove ${a.email} from the waiting list?`, danger: true,
      description: `They will not get a back-in-stock email for ${a.product?.title || 'this product'}.`,
      confirmLabel: 'Remove', cancelLabel: 'Keep them' }))) return;
    setBusy(a.id); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/back-in-stock`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: a.id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) {
        setResult({zone:'alerts',id:a.id,err:true,text:humanError({status:r.status,server:d.error,action:'Remove request',dataSafe:'The request is still on the list.'})}); return; }
      setResult({zone:'alerts',text:'Request removed.'}); load();
    } catch { setResult({zone:'alerts',id:a.id,err:true,text:NETWORK_ERROR('Remove request') + ' The request is still on the list.'}); }
    finally { setBusy(''); }
  }
  return (
    <section className="card" style={{ marginTop: 24 }} aria-label="Back in stock requests">
      <h2 style={{ marginTop: 0 }}>Back-in-stock requests</h2>
      <p className="muted">{data.pending} waiting · {data.notified} notified.
        Restocking a product emails its waiting customers automatically.</p>
      {result?.zone==='demand'&&!(data.demand||[]).some((d:any)=>d.productId===result.id)&&<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:10}}>{result.text}</div>}
      {data.demand?.length > 0 && <>
        <h3>Restock demand</h3>
        {data.demand.map((d: any) => (
          <p key={`${d.productId}:${d.variantId}`} className="row between" style={{ margin: '6px 0', flexWrap:'wrap', gap:8 }}>
            <span><b>{d.productTitle}</b>{d.variantTitle ? ` · ${d.variantTitle}` : ''}
              <span className="muted"> — {d.waiting} waiting since {new Date(d.oldestAt).toLocaleDateString()}</span></span>
            <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => notify(d)}>{busy===d.productId?'Sending…':'Notify now'}</button>
            {result?.zone==='demand'&&result.id===d.productId&&<span className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{flexBasis:'100%'}}>{result.text}</span>}
          </p>))}
      </>}
      {result?.zone==='alerts'&&!result.id&&<div className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{marginTop:10}}>{result.text}</div>}
      {data.alerts?.length > 0 && <>
        <h3>Requests</h3>
        {data.alerts.length > 30 && <p className="muted" role="status">Showing latest 30 of {data.alerts.length} requests.</p>}
        {data.alerts.slice(0, 30).map((a: any) => (
          <p key={a.id} className="row between" style={{ margin: '6px 0', flexWrap:'wrap', gap:8 }}>
            <span style={{overflowWrap:'anywhere'}}>{a.email} · {a.product?.title || 'Product'}{a.variantTitle ? ` · ${a.variantTitle}` : ''}
              <span className="pill" style={{ marginLeft: 8 }}>{{pending:'Waiting',notified:'Emailed',sent:'Emailed'}[a.status as 'pending'] || String(a.status||'').replace(/_/g,' ')}</span></span>
            <button className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => remove(a)}>Remove</button>
            {result?.zone==='alerts'&&result.id===a.id&&<span className={result.err?'error':'success'} role={result.err?'alert':'status'} style={{flexBasis:'100%'}}>{result.text}</span>}
          </p>))}
      </>}
      {!data.alerts?.length && <p className="muted">No requests yet. Sold-out products show a notify-me form when this app is on.</p>}
    </section>
  );
}
