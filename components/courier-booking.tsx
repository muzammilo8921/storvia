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
  const load = async () => {
    const r = await fetch(api); const d = await r.json().catch(() => null);
    if (r.ok && d) setData(d);
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);
  if (!data) return null;
  const latest = data.bookings[0];

  const book = async () => {
    setBusy(true); setMsg('');
    const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    const d = await r.json().catch(() => null); setBusy(false);
    if (!r.ok) { setMsg(d?.error || 'Could not save booking.'); return; }
    setMsg(`✅ Booking saved${d.shipped ? ', order marked shipped' : ''}${d.emailed ? ', tracking emailed to customer' : ''}.`);
    await load(); router.refresh();
  };
  const setStatus = async (status: string) => {
    if (!latest) return; setBusy(true);
    const r = await fetch(api, { method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookingId: latest.id, status }) });
    setBusy(false);
    if (r.ok) { await load(); router.refresh(); } else setMsg('Could not update courier status.');
  };

  return <div className="card" style={{ marginTop: 18 }}>
    <h3 style={{ marginTop: 0 }}>Courier booking</h3>
    <p className="muted">Book in your own courier account, then save the tracking number here.
      Storvia does not book with couriers directly yet.</p>
    {msg && <p role="status">{msg}</p>}
    {latest && <div style={{ marginBottom: 14 }}>
      <p><b>{data.couriers.find((c: any) => c.key === latest.courier)?.label || latest.courier}</b>
        {latest.trackingNumber && <> · Tracking: <b>{latest.trackingNumber}</b></>}
        {latest.codAmount > 0 && <> · COD: {latest.codAmount}</>}
        {latest.fee > 0 && <> · Fee: {latest.fee}</>}
        <br /><span className="muted">{STATUS_LABEL[latest.status] || latest.status} · {new Date(latest.createdAt).toLocaleString()}</span></p>
      <label>Courier status</label>
      <CustomSelect className="input" value={latest.status} disabled={busy}
        onChange={e => setStatus(e.target.value)}>
        {data.statuses.map((s: string) => <option key={s} value={s}>{STATUS_LABEL[s] || s}</option>)}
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
      <div><label>Courier fee</label>
        <input className="input" type="number" min={0} value={form.fee}
          onChange={e => setForm({ ...form, fee: Number(e.target.value) || 0 })} /></div>
      <div><label>Tracking link (optional)</label>
        <input className="input" maxLength={500} value={form.trackingUrl} placeholder="https://…"
          onChange={e => setForm({ ...form, trackingUrl: e.target.value })} /></div>
    </div>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
      <input type="checkbox" checked={form.markShipped} onChange={e => setForm({ ...form, markShipped: e.target.checked })} />
      Mark order shipped</label>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
      <input type="checkbox" checked={form.notifyCustomer} onChange={e => setForm({ ...form, notifyCustomer: e.target.checked })} />
      Email tracking to customer</label>
    <button className="btn" style={{ marginTop: 14 }} disabled={busy} onClick={book}>
      {busy ? 'Saving…' : latest ? 'Save new booking' : 'Save booking'}</button>
  </div>;
}
