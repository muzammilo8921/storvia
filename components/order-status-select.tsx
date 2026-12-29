'use client';
import CustomSelect from './custom-select';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ORDER_STATUSES } from '@/lib/orders-list';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
const plainStatus=(s:string)=>({ready_for_pickup:'Ready for pickup',partially_refunded:'Partially refunded'} as Record<string,string>)[s]||s.replace(/_/g,' ').replace(/^\w/,c=>c.toUpperCase());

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
      const d=await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) {
        throw new Error(humanError({status:r.status,server:d?.error,action:'Status change',dataSafe:'The order status was not changed.'})); }
      confirmedRef.current = next;
      toast.success(`Order${number ? ` ${number}` : ''} marked ${plainStatus(next)}`, opts.isUndo ? undefined : {
        duration: 6000,
        // Only undo if this change is still the latest one (don't clobber a
        // newer status the seller picked after this toast appeared).
        action: { label: 'Undo', onClick: () => { if (confirmedRef.current === next) void apply(prev, { skipConfirm: true, isUndo: true }); } },
      });
      router.refresh();
    } catch (e: any) {
      setV(prev);
      const msg = e?.message && !/failed to fetch|networkerror|load failed/i.test(e.message)
        ? e.message : NETWORK_ERROR('Status change');
      setErr(msg); // once, under the select — no duplicate toast
    } finally { setBusy(false); busyRef.current = false; }
  }

  return (
    <span>
      <CustomSelect aria-label={`Status for order${number ? ` ${number}` : ''}`} className="input" style={{ width: 205, maxWidth:'100%', minHeight: 44, padding: '8px 10px' }}
        value={v} disabled={busy} onChange={(e) => { void apply(e.target.value); }}>
        {/* Refunded/returned are set from the returns flow, not picked here —
            but when the order IS in one of those states it must still show,
            or the select silently displays the first option (Pending). */}
        {ORDER_STATUSES.filter((s) => (s !== 'refunded' && s !== 'returned') || s === v)
          .map((s) => <option key={s} value={s}>{plainStatus(s)}</option>)}
        {!(ORDER_STATUSES as readonly string[]).includes(v) && <option value={v}>{plainStatus(v)}</option>}
      </CustomSelect>
      {err && <span className="error" role="alert" style={{ display: 'block', marginTop: 6, padding: '6px 10px', overflowWrap:'anywhere' }}>{err}</span>}
    </span>
  );
}
