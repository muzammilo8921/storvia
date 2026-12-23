'use client';
import CustomSelect from './custom-select';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ORDER_STATUSES } from '@/lib/orders-list';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';

/**
 * Inline status changer for the seller orders list; PATCHes the existing
 * dashboard API. Mirrors the owner orders control (r3): glass confirm before
 * cancelling, toast feedback with Undo, and the displayed value stays synced
 * with the server-confirmed status (prop) instead of a stale mount-time copy.
 */
export default function OrderStatusSelect({ slug, id, status, number }: { slug: string; id: string; status: string; number?: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [v, setV] = useState(status);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Last server-confirmed status; a ref so the toast Undo closure (created
  // before later changes) always reverts to the right value.
  const confirmedRef = useRef(status);
  const busyRef = useRef(false);
  useEffect(() => { confirmedRef.current = status; setV(status); }, [status]);

  async function apply(next: string, opts: { skipConfirm?: boolean; isUndo?: boolean } = {}) {
    const prev = confirmedRef.current;
    if (busyRef.current || next === prev) { setV(prev); return; }
    // Show the picked value + lock while the confirm is open; declining
    // restores `prev`, so the controlled select visibly resets.
    setV(next); setBusy(true); busyRef.current = true; setErr('');
    if (next === 'cancelled' && !opts.skipConfirm) {
      const ok = await confirm({
        title: `Cancel order${number ? ` ${number}` : ''}?`, danger: true,
        description: 'The customer will see this order as cancelled. You can change the status back afterwards.',
        confirmLabel: 'Cancel order', cancelLabel: 'Keep order',
      });
      if (!ok) { setV(prev); setBusy(false); busyRef.current = false; return; }
    }
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error || 'Update failed');
      confirmedRef.current = next;
      toast.success(`Order${number ? ` ${number}` : ''} marked ${next}`, opts.isUndo ? undefined : {
        duration: 6000,
        // Only undo if this change is still the latest one (don't clobber a
        // newer status the seller picked after this toast appeared).
        action: { label: 'Undo', onClick: () => { if (confirmedRef.current === next) void apply(prev, { skipConfirm: true, isUndo: true }); } },
      });
      router.refresh();
    } catch (e: any) {
      setV(prev);
      const msg = e?.message || 'Update failed';
      setErr(msg); toast.error(msg);
    } finally { setBusy(false); busyRef.current = false; }
  }

  return (
    <span>
      <CustomSelect aria-label={`Status for order${number ? ` ${number}` : ''}`} className="input" style={{ width: 140, padding: '8px 10px', textTransform: 'capitalize' }}
        value={v} disabled={busy} onChange={(e) => { void apply(e.target.value); }}>
        {ORDER_STATUSES.filter((s) => s !== 'refunded' && s !== 'returned').map((s) => <option key={s} value={s}>{s}</option>)}
        {!(ORDER_STATUSES as readonly string[]).includes(v) && <option value={v}>{v}</option>}
      </CustomSelect>
      {err && <span className="error" role="alert" style={{ display: 'block', marginTop: 6, padding: '6px 10px' }}>{err}</span>}
    </span>
  );
}
