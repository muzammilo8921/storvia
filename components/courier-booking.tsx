'use client';
// Courier booking basics on the order page: manual booking record (seller
// books in their own courier account, pastes tracking/AWB). No courier API
// booking is claimed. Booking can mark shipped + email tracking, and gives
// a one-tap WhatsApp update link.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';

const STATUS_LABEL: Record<string, string> = {
  booked: 'Booked', picked_up: 'Picked up', in_transit: 'In transit',
  out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  returned: 'Returned (RTO)', cancelled: 'Cancelled',
};

export function CourierBooking({ slug, orderId }: { slug: string; orderId: string }) {
  const router = useRouter(); const confirm = useConfirm();
  const api = `/api/dashboard/${slug}/orders/${orderId}/courier`;
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<any>({ courier: 'tcs', trackingNumber: '', trackingUrl: '', fee: '', note: '', markShipped: true, notifyCustomer: true });
  const edit = (patch: any) => { setForm((f: any) => ({ ...f, ...patch })); setResult(null);
    setFieldErr(f => ({ ...f, ...Object.fromEntries(Object.keys(patch).map(k => [k, ''])) })); };
  const [result, setResult] = useState<{zone:'book'|'status';text:string;ok?:boolean}|null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({});
  // Courier pick + shipped/email toggles alone are unsaved too — they used
  // to vanish on a sidebar click with no guard.
  useUnsavedGuard(!!(form.trackingNumber.trim() || form.trackingUrl.trim() || form.note.trim() || form.fee !== '' || form.courier !== 'tcs' || !form.markShipped || !form.notifyCustomer), 'courier booking');
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const latestFormRef = useRef(form); latestFormRef.current = form;
  const [loadErr, setLoadErr] = useState('');
  const load = async () => {
    try {
      const r = await fetch(api); const d = await r.json().catch(() => null);
      if (r.ok && d && d.ok !== false) { setData({ ...d,
        bookings: Array.isArray(d.bookings) ? d.bookings.filter((x: any) => x && typeof x === 'object') : [],
        couriers: Array.isArray(d.couriers) ? d.couriers.filter((x: any) => x && typeof x === 'object') : [],
        statuses: Array.isArray(d.statuses) ? d.statuses.filter((x: any) => typeof x === 'string') : [] }); setLoadErr(''); }
      else setLoadErr(humanError({status:r.status,server:d?.error,action:'Load courier booking',dataSafe:'Booking state is unknown — not "no booking".'}));
    } catch { setLoadErr(NETWORK_ERROR('Load courier booking')); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  // Never vanish silently on a failed load: seller must know booking state
  // is unknown (not "no booking") and be able to retry.
  if (!data) return loadErr ? <div className="card" style={{ marginTop: 18 }}>
    <h3 style={{ marginTop: 0 }}>Courier booking</h3>
    <p role="alert">{loadErr}</p>
    <button className="btn" style={{minHeight:44}} onClick={load}>Try again</button></div> : null;
  const latest = data.bookings[0];
  const cur = data.currency || 'PKR';
  const canMarkShipped = ['pending', 'confirmed'].includes(data.orderStatus);
  // Mirror the server transition guard so dead/backwards options never show.
  const FLOW = ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'];
  const allowedStatuses = (curStatus: string) => data.statuses.filter((st: string) =>
    st === curStatus
    || (FLOW.indexOf(st) > FLOW.indexOf(curStatus) && FLOW.includes(curStatus))
    || (['cancelled', 'returned'].includes(st) && !['delivered', 'cancelled', 'returned'].includes(curStatus)));

  const book = async () => {
    if (lockRef.current) return;
    const fee = form.fee === '' ? 0 : Number(form.fee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 1000000) { setFieldErr({fee:'Fee must be between 0 and 1,000,000.'}); document.getElementById('courier-fee')?.focus(); return; }
    if (form.trackingUrl.trim() && !/^https:\/\//i.test(form.trackingUrl.trim())) { setFieldErr({trackingUrl:'Tracking link must start with https://'}); document.getElementById('courier-url')?.focus(); return; }
    lockRef.current = true; const sentSnap = JSON.stringify(form);
    setBusy(true); setResult(null);
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, fee }) });
      const d = await r.json().catch(() => null);
      if (!r.ok || d?.ok === false) { setResult({zone:'book',text:humanError({status:r.status,server:d?.error,action:'Save booking',dataSafe:'Nothing was saved or emailed.'})}); return; }
      setResult({zone:'book',ok:true,text:d.duplicate
        ? 'This tracking number is already saved for this order — no duplicate booking or email sent.'
        : `Booking saved${d.shipped ? ', order marked shipped' : ''}${d.emailed ? ', tracking emailed to customer'
          : d.emailQueued ? ' — tracking email queued, it will send automatically'
          : d.emailSkipped === 'no-customer-email' ? ' — not emailed (order has no email)'
          : d.emailSkipped ? ' — tracking email could not be sent' : ''}.`});
      // Reset courier/toggles too: leaving them non-default kept the
      // unsaved guard warning forever after a successful save. But a
      // next booking typed during the save must survive the reset.
      if (JSON.stringify(latestFormRef.current) === sentSnap)
        setForm({ courier: 'tcs', trackingNumber: '', trackingUrl: '', fee: '', note: '', markShipped: true, notifyCustomer: true });
      else setResult(r2 => r2 && { ...r2, text: r2.text + ' Newer booking edits are not saved yet.' });
      await load(); router.refresh();
    } catch { setResult({zone:'book',text:'Network error — booking may not have saved. Tap Save again; the same tracking number will not duplicate.'}); }
    finally { setBusy(false); lockRef.current = false; }
  };
  const setStatus = async (status: string) => {
    if (!latest || lockRef.current || status === latest.status) return;
    lockRef.current = true;
    if (['delivered','cancelled','returned'].includes(status)
      && !await confirm({title:`Mark this parcel ${STATUS_LABEL[status].toLowerCase()}?`,danger:status!=='delivered',
        description:status==='delivered'?'This is the final courier status — it cannot move backwards from here.'
          :'The parcel will show as '+(status==='cancelled'?'cancelled':'returned (RTO)')+' and cannot move forwards again.',
        confirmLabel:`Mark ${STATUS_LABEL[status].toLowerCase()}`,cancelLabel:'Keep current status'})) { lockRef.current = false; return; }
    setBusy(true); setResult(null);
    try {
      const r = await fetch(api, { method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookingId: latest.id, status }) });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.ok !== false) { setResult({zone:'status',ok:true,text:`Courier status: ${STATUS_LABEL[status] || status}.`}); await load(); router.refresh(); }
      else { setResult({zone:'status',text:humanError({status:r.status,server:d?.error,action:'Courier status update',dataSafe:'Status is unchanged.'})}); }
    } catch { setResult({zone:'status',text:NETWORK_ERROR('Courier status update')}); }
    finally { setBusy(false); lockRef.current = false; }
  };

  const zoneResult = (zone: 'book'|'status') => result?.zone === zone
    ? <div className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'} style={{ marginTop: 10 }}>{result.text}</div> : null;
  return <div className="card" style={{ marginTop: 18 }}>
    <h3 style={{ marginTop: 0 }}>Courier booking</h3>
    <p className="muted">Book in your own courier account, then save the tracking number here.
      Storvia does not book with couriers directly yet.</p>
    {latest && <div style={{ marginBottom: 14 }}>
      <p><b>{data.couriers.find((c: any) => c.key === latest.courier)?.label || latest.courier}</b>
        {latest.trackingNumber && <> · Tracking: <b>{latest.trackingNumber}</b></>}
        {latest.codAmount > 0 && <> · COD to collect: {cur} {latest.codAmount}</>}
        {latest.fee > 0 && <> · Courier fee: {cur} {latest.fee}</>}
        {latest.note && <> · {latest.note}</>}
        {latest.trackingUrl && /^https:\/\//i.test(latest.trackingUrl) && <> · <a href={latest.trackingUrl} target="_blank" rel="noopener noreferrer" style={{display:'inline-flex',alignItems:'center',minHeight:44}}>Track parcel</a></>}
        <br /><span className="muted">{STATUS_LABEL[latest.status] || latest.status} · {new Date(latest.createdAt).toLocaleString()}</span></p>
      <label htmlFor="courier-status">Courier status</label>
      <CustomSelect id="courier-status" className="input" value={latest.status} disabled={busy}
        onChange={e => setStatus(e.target.value)}>
        {allowedStatuses(latest.status).map((s: string) => <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>)}
      </CustomSelect>
      {zoneResult('status')}
      {data.whatsappLink && <p style={{ marginTop: 10 }}>
        <a href={data.whatsappLink} target="_blank" rel="noreferrer"
          style={{ display:'inline-flex',alignItems:'center',minHeight:44, background: '#25d366', color: '#fff', fontWeight: 700, padding: '9px 16px', borderRadius: 999, textDecoration: 'none' }}>
          WhatsApp customer update</a></p>}
    </div>}
    <div className="form-grid">
      <div><label htmlFor="courier-name">Courier</label>
        <CustomSelect id="courier-name" className="input" value={form.courier} onChange={e => edit({ courier: e.target.value })}>
          {data.couriers.map((c: any) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </CustomSelect></div>
      <div><label htmlFor="courier-awb">Tracking / AWB number</label>
        <input id="courier-awb" className="input" style={{ minHeight: 44 }} maxLength={80} value={form.trackingNumber}
          onChange={e => edit({ trackingNumber: e.target.value })} placeholder="From courier slip" /></div>
      <div><label htmlFor="courier-fee">Courier fee ({cur})</label>
        <input id="courier-fee" className="input" type="number" inputMode="decimal" style={{ minHeight: 44 }} value={form.fee} placeholder="0"
          aria-invalid={!!fieldErr.fee} aria-describedby={fieldErr.fee ? 'courier-fee-err' : undefined}
          onChange={e => edit({ fee: e.target.value })} />
        {fieldErr.fee && <span id="courier-fee-err" role="alert" style={{ display: 'block', marginTop: 6, color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr.fee}</span>}</div>
      <div><label htmlFor="courier-url">Tracking link (optional)</label>
        <input id="courier-url" className="input" maxLength={500} style={{ minHeight: 44 }} value={form.trackingUrl} placeholder="https://…"
          aria-invalid={!!fieldErr.trackingUrl} aria-describedby={fieldErr.trackingUrl ? 'courier-url-err' : undefined}
          onChange={e => edit({ trackingUrl: e.target.value })} />
        {fieldErr.trackingUrl && <span id="courier-url-err" role="alert" style={{ display: 'block', marginTop: 6, color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr.trackingUrl}</span>}</div>
      <div><label htmlFor="courier-note">Note (optional)</label>
        <input id="courier-note" className="input" style={{ minHeight: 44 }} maxLength={300} value={form.note} placeholder="e.g. Fragile, call before delivery"
          onChange={e => edit({ note: e.target.value })} /></div>
    </div>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44, marginTop: 12, opacity: canMarkShipped ? 1 : .55 }}>
      <input type="checkbox" style={{ width: 20, height: 20 }} disabled={!canMarkShipped} checked={canMarkShipped && form.markShipped} onChange={e => edit({ markShipped: e.target.checked })} />
      Mark order shipped{canMarkShipped ? '' : ` (order is already ${String(data.orderStatus).replace(/_/g,' ')})`}</label>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44, marginTop: 8 }}>
      <input type="checkbox" style={{ width: 20, height: 20 }} disabled={!data.hasEmail} checked={data.hasEmail && form.notifyCustomer} onChange={e => edit({ notifyCustomer: e.target.checked })} />
      Email tracking to customer{data.hasEmail ? '' : ' (order has no email)'}</label>
    {!form.trackingNumber.trim() && <p role="status" style={{ color: '#92400e', fontWeight: 650, fontSize: 13.5, marginTop: 12 }}>
      No tracking number yet — saving now can still mark the order shipped and email the customer
      without tracking. Add the AWB from your courier slip if you have it.</p>}
    {data.bookings.length > 1 && <p className="muted" style={{marginTop:12}}>Showing the latest of {data.bookings.length} bookings for this order.</p>}
    {zoneResult('book')}
    <button className="btn" style={{ marginTop: 14, minHeight: 44 }} disabled={busy} onClick={book}>
      {busy ? 'Saving…' : latest ? 'Save new booking' : 'Save booking'}</button>
  </div>;
}
