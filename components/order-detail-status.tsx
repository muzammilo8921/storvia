'use client';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
// Order detail status (agent 35): timeline + guided status updates.
// Replaces the silent-failure select on the order detail page: errors from
// the PATCH endpoint are surfaced, buttons disable while saving, cancelling
// asks first, and the common next step is one click. The full select remains
// for corrections (server PATCH accepts any of the 5 statuses).
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ORDER_STATUSES, ORDER_STATUS_META, DRAFT_META, orderTimeline,
  type OrderStatusValue,
} from '@/lib/order-detail';
import { useConfirm } from './modal-drawer';

export function OrderStatusPill({ status }: { status: string }) {
  const meta = status === 'draft' ? DRAFT_META : ORDER_STATUS_META[status as OrderStatusValue] || ORDER_STATUS_META.pending;
  return <span className="pill" style={{ background: meta.bg, color: meta.fg }}>{meta.label}</span>;
}

export function OrderDetailStatus({ slug, id, status }: { slug: string; id: string; status: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [current, setCurrent] = useState(status);
  const [busy, setBusy] = useState(false);
  const [busyTarget, setBusyTarget] = useState('');
  // Stay in sync with the server-confirmed status (same as the list select).
  useEffect(() => { setCurrent(status); }, [status]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const meta = ORDER_STATUS_META[current as OrderStatusValue] || ORDER_STATUS_META.pending;
  const steps = orderTimeline(current);

  async function update(to: string) {
    if (to === current || busy) return;
    // Lock before the async confirm so a second click can't queue another
    // dialog/update while it is open (mirrors order-status-select).
    setBusy(true); setBusyTarget(to); setMsg(''); setErr('');
    if (to === 'cancelled') {
      const ok = await confirm({
        title: 'Cancel this order?', danger: true,
        description: 'The customer will see it as cancelled when tracking. You can change the status back afterwards.',
        confirmLabel: 'Cancel order', cancelLabel: 'Keep order',
      });
      if (!ok) { setBusy(false); setBusyTarget(''); return; }
    }
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: to }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(humanError({status:r.status,server:d.error,action:'Order update',dataSafe:'The order was not changed.'})); return; }
      setCurrent(to);
      setMsg(`Status updated to ${ORDER_STATUS_META[to as OrderStatusValue]?.label || to}.`);
      router.refresh();
    } catch {
      setErr(NETWORK_ERROR('Order update'));
    } finally { setBusy(false); setBusyTarget(''); }
  }

  const dot = (state: string) => ({
    width: 26, height: 26, borderRadius: 999, flex: '0 0 auto', display: 'grid', placeItems: 'center',
    fontSize: 13, fontWeight: 800,
    background: state === 'done' ? '#16a34a' : state === 'current' ? '#6d28d9' : state === 'cancelled' ? '#dc2626' : '#e5e7eb',
    color: state === 'todo' ? '#6b7280' : '#fff',
  } as const);

  return (
    <div>
      <div className="row" style={{ marginBottom: 6 }}>
        <OrderStatusPill status={current} />
        <span className="muted" style={{ fontSize: 13 }}>{meta.hint}</span>
      </div>

      <ol style={{ listStyle: 'none', margin: '14px 0', padding: 0, display: 'grid', gap: 10 }} aria-label="Order progress">
        {steps.map((s, i) => (
          <li key={s.status} className="row" style={{ gap: 10 }}>
            <span style={dot(s.state)}>{s.state === 'done' ? '✓' : s.state === 'cancelled' ? '×' : i + 1}</span>
            <span style={{ fontWeight: s.state === 'current' || s.state === 'cancelled' ? 700 : 400, color: s.state === 'todo' ? '#6b7280' : undefined }}>
              {s.label}{s.state === 'current' ? ' — current' : ''}
            </span>
          </li>
        ))}
      </ol>


      {/* One status control, applies on change — same as the orders list. */}
      <label style={{ fontSize: 13, fontWeight: 600 }}>Status{busy ? ' · saving…' : ''}</label>
      <div className="row" style={{ marginTop: 6 }}>
        <CustomSelect className="input" style={{ width: 200 }} value={current} disabled={busy}
          onChange={(e) => update(e.target.value)} aria-label="Order status">
          {ORDER_STATUSES.filter((s) => s !== 'refunded' && s !== 'returned').map((s) => <option key={s} value={s}>{ORDER_STATUS_META[s].label}</option>)}
          {!(ORDER_STATUSES as readonly string[]).includes(current) && <option value={current}>{current}</option>}
        </CustomSelect>
      </div>
      {msg && <p className="pill" style={{ marginTop: 12, background: '#dcfce7', color: '#166534' }}>{msg}</p>}
      {err && <p role="alert" style={{ marginTop: 12, color: '#991b1b', fontWeight: 600, fontSize: 14 }}>{err}</p>}
    </div>
  );
}
