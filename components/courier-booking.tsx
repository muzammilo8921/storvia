'use client';
// Courier booking basics on the order page: manual booking record (seller
// books in their own courier account, pastes tracking/AWB). No courier API
// booking is claimed. Booking can mark shipped + email tracking, and gives
// a one-tap WhatsApp update link.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';

const STATUS_LABEL: Record<string, string> = {
  booked: 'Booked', picked_up: 'Picked up', in_transit: 'In transit',
  out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  returned: 'Returned (RTO)', cancelled: 'Cancelled',
};

export function CourierBooking({ slug, orderId }: { slug: string; orderId: string }) {
  const router = useRouter();
  const api = `/api/dashboard/${slug}/orders/${orderId}/courier`;
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<any>({ courier: 'tcs', trackingNumber: '', trackingUrl: '', fee: 0, note: '', markShipped: true, notifyCustomer: true });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const load = async () => {
    try {
      const r = await fetch(api); const d = await r.json().catch(() => null);
      if (r.ok && d) { setData(d); setLoadErr(''); }
      else setLoadErr(d?.error || 'Could not load courier booking.');
    } catch { setLoadErr('Could not load courier booking. Check your connection.'); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  // Never vanish silently on a failed load: seller must know booking state
  // is unknown (not "no booking") and be able to retry.
  if (!data) return loadErr ? <div className="card" style={{ marginTop: 18 }}>
    <h3 style={{ marginTop: 0 }}>Courier booking</h3>
    <p role="alert">{loadErr}</p>
    <button className="btn" onClick={load}>Retry</button></div> : null;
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
    if (busy) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(d?.error || 'Could not save booking.'); return; }
      setMsg(d.duplicate
        ? '✅ This tracking number is already saved for this order — no duplicate booking or email sent.'
        : `✅ Booking saved${d.shipped ? ', order marked shipped' : ''}${d.emailed ? ', tracking emailed to customer'
          : d.emailQueued ? ' — tracking email queued, it will send automatically'
          : d.emailSkipped === 'no-customer-email' ? ' — not emailed (order has no email)'
          : d.emailSkipped ? ' — tracking email could not be sent' : ''}.`);
      setForm((f: any) => ({ ...f, trackingNumber: '', trackingUrl: '', note: '' }));
      await load(); router.refresh();
    } catch { setMsg('Network error — booking may not have saved. Tap Save again; the same tracking number will not duplicate.'); }
    finally { setBusy(false); }
  };
  const setStatus = async (status: string) => {
    if (!latest || busy) return; setBusy(true); setMsg('');
    try {
      const r = await fetch(api, { method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookingId: latest.id, status }) });
      if (r.ok) { await load(); router.refresh(); }
      else { const d = await r.json().catch(() => null); setMsg(d?.error || 'Could not update courier status.'); }
    } catch { setMsg('Network error — courier status was not updated.'); }
    finally { setBusy(false); }
  };

  return <div className="card" style={{ marginTop: 18 }}>
    <h3 style={{ marginTop: 0 }}>Courier booking</h3>
    <p className="muted">Book in your own courier account, then save the tracking number here.
      Storvia does not book with couriers directly yet.</p>
    {msg && <p role="status">{msg}</p>}
    {latest && <div style={{ marginBottom: 14 }}>
      <p><b>{data.couriers.find((c: any) => c.key === latest.courier)?.label || latest.courier}</b>
        {latest.trackingNumber && <> · Tracking: <b>{latest.trackingNumber}</b></>}
        {latest.codAmount > 0 && <> · COD to collect: {cur} {latest.codAmount}</>}
        {latest.fee > 0 && <> · Courier fee: {cur} {latest.fee}</>}
        {latest.note && <> · {latest.note}</>}
        {latest.trackingUrl && /^https:\/\//i.test(latest.trackingUrl) && <> · <a href={latest.trackingUrl} target="_blank" rel="noopener noreferrer">Track parcel</a></>}
        <br /><span className="muted">{STATUS_LABEL[latest.status] || latest.status} · {new Date(latest.createdAt).toLocaleString()}</span></p>
      <label>Courier status</label>
      <CustomSelect className="input" value={latest.status} disabled={busy}
        onChange={e => setStatus(e.target.value)}>
        {allowedStatuses(latest.status).map((s: string) => <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>)}
      </CustomSelect>
      {data.whatsappLink && <p style={{ marginTop: 10 }}>
        <a href={data.whatsappLink} target="_blank" rel="noreferrer"
          style={{ background: '#25d366', color: '#fff', fontWeight: 700, padding: '9px 16px', borderRadius: 999, textDecoration: 'none' }}>
          WhatsApp customer update</a></p>}
    </div>}
    <div className="form-grid">
      <div><label>Courier</label>
        <CustomSelect className="input" value={form.courier} onChange={e => setForm({ ...form, courier: e.target.value })}>
          {data.couriers.map((c: any) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </CustomSelect></div>
      <div><label>Tracking / AWB number</label>
        <input className="input" maxLength={80} value={form.trackingNumber}
          onChange={e => setForm({ ...form, trackingNumber: e.target.value })} placeholder="From courier slip" /></div>
      <div><label>Courier fee ({cur})</label>
        <input className="input" type="number" min={0} value={form.fee}
          onChange={e => setForm({ ...form, fee: Math.max(0, Math.min(1000000, Number(e.target.value) || 0)) })} /></div>
      <div><label>Tracking link (optional)</label>
        <input className="input" maxLength={500} value={form.trackingUrl} placeholder="https://…"
          onChange={e => setForm({ ...form, trackingUrl: e.target.value })} /></div>
      <div><label>Note (optional)</label>
        <input className="input" maxLength={300} value={form.note} placeholder="e.g. Fragile, call before delivery"
          onChange={e => setForm({ ...form, note: e.target.value })} /></div>
    </div>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, opacity: canMarkShipped ? 1 : .55 }}>
      <input type="checkbox" disabled={!canMarkShipped} checked={canMarkShipped && form.markShipped} onChange={e => setForm({ ...form, markShipped: e.target.checked })} />
      Mark order shipped{canMarkShipped ? '' : ` (order is already ${data.orderStatus})`}</label>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
      <input type="checkbox" disabled={!data.hasEmail} checked={data.hasEmail && form.notifyCustomer} onChange={e => setForm({ ...form, notifyCustomer: e.target.checked })} />
      Email tracking to customer{data.hasEmail ? '' : ' (order has no email)'}</label>
    {!form.trackingNumber.trim() && <p role="status" style={{ color: '#92400e', fontWeight: 650, fontSize: 13.5, marginTop: 12 }}>
      No tracking number yet — saving now can still mark the order shipped and email the customer
      without tracking. Add the AWB from your courier slip if you have it.</p>}
    <button className="btn" style={{ marginTop: 14 }} disabled={busy} onClick={book}>
      {busy ? 'Saving…' : latest ? 'Save new booking' : 'Save booking'}</button>
  </div>;
}
