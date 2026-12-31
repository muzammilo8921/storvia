'use client';
// Orders table + bulk actions (parity): select rows, bulk status (loops the
// existing order PATCH so stock restock / emails / webhooks / timeline stay
// in exactly one place), export selected CSV. Draft rows are selectable for
// export only — bulk status skips them (convert on the order page).
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import OrderStatusSelect from './order-status-select';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { money } from '@/lib/utils';
import { ORDER_STATUSES, ordersCsv } from '@/lib/orders-list';
import { canOrderTransition } from '@/lib/order-detail'; // dec31-next122
import { paymentMethodLabel } from '@/lib/order-detail';
import { orderNextAction } from '@/lib/seller-human';
import styles from '../app/dashboard/[storeSlug]/orders/orders.module.css';
import { panelDateTime } from './panel-date';

export type OrderRow = {
  id: string; number: string; name: string; email: string; phone: string; city: string;
  status: string; paymentMethod: string; channel: string; tags: string[];
  itemsCount: number; subtotal: number; discount: number; shipping: number; tax: number;
  total: number; discountCode: string; createdAt: string;
  risk?: { label: string; bg: string; fg: string; title: string } | null;
  cancelBlocked?: boolean; // paid order: staff cancel is owner/admin only
  reactivateBlocked?: boolean; // cancelled with refund: API 409s reactivation (next124)
};
const BULK_STATUSES = ORDER_STATUSES.filter((s) => !['refunded', 'returned', 'partially_refunded'].includes(s)); // next122: partially_refunded is never PATCHable

export default function OrdersTable({ slug, rows: rowsRaw, currency, canExport, canManage = true }: {
  slug: string; rows: OrderRow[]; currency: string; canExport: boolean; canManage?: boolean;
}) {
  // Corrupt rows (null, text tags/total, junk date, object risk) crashed.
  // Duplicate id rows listed one order twice, "3 selected" for 2
  // orders, and bulk PATCHed/counted it twice (next86 probe).
  const rows: OrderRow[] = (Array.isArray(rowsRaw) ? rowsRaw : [])
    .filter((o: any, i: number, a: any[]) => o && typeof o === 'object' && typeof o.id === 'string' && o.id
      && a.findIndex((x: any) => x && x.id === o.id) === i)
    .map((o: any) => ({ ...o,
      number: typeof o.number === 'string' ? o.number : '', name: typeof o.name === 'string' ? o.name : '',
      email: typeof o.email === 'string' ? o.email : '', city: typeof o.city === 'string' ? o.city : '',
      status: typeof o.status === 'string' && o.status ? o.status : 'pending',
      paymentMethod: typeof o.paymentMethod === 'string' ? o.paymentMethod : '',
      phone: typeof o.phone === 'string' ? o.phone : '', channel: typeof o.channel === 'string' ? o.channel : '',
      discountCode: typeof o.discountCode === 'string' ? o.discountCode : '',
      tags: [...new Set((Array.isArray(o.tags) ? o.tags : []).filter((t: any) => typeof t === 'string' && t))],
      itemsCount: Number.isFinite(o.itemsCount) ? Math.min(1e9, Math.max(0, Math.trunc(o.itemsCount))) : 0,
      total: Number.isFinite(o.total) ? Math.min(1e12, Math.max(0, o.total)) : 0,
      createdAt: typeof o.createdAt === 'string' && !isNaN(+new Date(o.createdAt)) ? o.createdAt : '',
      cancelBlocked: o.cancelBlocked === true,
      reactivateBlocked: o.reactivateBlocked === true,
      risk: o.risk && typeof o.risk === 'object' && typeof o.risk.label === 'string'
        ? { label: o.risk.label, bg: typeof o.risk.bg === 'string' ? o.risk.bg : '#fef3c7',
            fg: typeof o.risk.fg === 'string' ? o.risk.fg : '#92400e',
            title: typeof o.risk.title === 'string' ? o.risk.title : '' } : null }));
  const router = useRouter();
  const confirm = useConfirm();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<string>('confirmed');
  const [busy, setBusy] = useState(false);
  // Bulk result lives by the bulk bar/table, not in a toast that can be
  // missed (and two toasts for ok+failed said it twice, far from the rows).
  const [result, setResult] = useState<{ ok: string; err: string }>({ ok: '', err: '' });
  const base = `/dashboard/${slug}/orders`;
  const sel = useMemo(() => rows.filter((r) => selected.has(r.id)), [rows, selected]);
  // Prune ids that left the page (filter/search/paging): a ghost selection
  // hid the bulk bar yet kept the unsaved guard warning, and resurrected
  // ticked when the row came back.
  useEffect(() => { setSelected((s) => { const ids = new Set(rows.map((r) => r.id));
    const n = new Set([...s].filter((id) => ids.has(id))); return n.size === s.size ? s : n; }); }, [rows]);
  const acting = useRef(false); // bulk lock from first tap, before the cancel confirm
  const allChecked = rows.length > 0 && sel.length === rows.length;

  const toggle = (id: string) => { setResult({ ok: '', err: '' }); setSelected((s) => {
    const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n;
  }); };
  // A ticked selection used to vanish silently on sidebar/bottom-nav/tab
  // leave; guard it like unsaved edits (Clear/Apply are the explicit exits).
  useUnsavedGuard(!busy && sel.length > 0, 'selected orders (bulk selection)');

  async function applyBulk() {
    if (acting.current) return; acting.current = true;
    try { await applyBulkInner(); } finally { acting.current = false; }
  }
  async function applyBulkInner() {
    const targets = sel.filter((r) => r.status !== 'draft' && r.status !== bulkStatus
      && !['refunded', 'returned', 'partially_refunded'].includes(r.status)
      && canOrderTransition(r.status, bulkStatus, canManage)
      && !(r.status === 'cancelled' && r.reactivateBlocked) // refund: 409 (next124)
      && !(bulkStatus === 'cancelled' && r.cancelBlocked && !canManage));
    const skipped = sel.length - targets.length;
    if (!targets.length) { setResult({ ok: '', err: 'No selected order can move to that status for your role — draft, refunded/returned, cancelled with a refund, already there, or owner/admin only.' }); return; }
    if (bulkStatus === 'cancelled' && !(await confirm({
      title: `Cancel ${targets.length} order(s)?`, danger: true,
      // Any paid target gets a pending refund and cannot come back.
      description: targets.some((r) => r.cancelBlocked)
        ? 'Stock is restocked and customers see them as cancelled. Paid orders get a refund due and cannot be reactivated.'
        : 'Stock is restocked and customers see them as cancelled. You can change a status back afterwards.',
      confirmLabel: 'Cancel orders', cancelLabel: 'Keep orders',
    }))) return;
    setBusy(true); setResult({ ok: '', err: '' });
    let ok = 0; const failed: string[] = []; const failedIds = new Set<string>();
    for (const r of targets) {
      try {
        const res = await fetch(`/api/dashboard/${slug}/orders/${r.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: bulkStatus }),
        });
        const d = await res.json().catch(() => ({}));
        // ok:"false"/empty-200 counted as marked + cleared selection;
        // order PATCH returns ok:true + data.status echo (next67).
        if (res.ok && d?.ok === true && d?.data?.status === bulkStatus) ok++; else { failed.push(r.number); failedIds.add(r.id); }
      } catch { failed.push(r.number); failedIds.add(r.id); }
    }
    setBusy(false);
    setResult({
      ok: ok ? `${ok} order(s) marked ${bulkStatus.replaceAll('_', ' ')}${skipped ? ` · ${skipped} skipped (not a valid move for your role)` : ''}.` : '',
      err: failed.length ? `Could not update: ${failed.join(', ')} — still selected, tap Apply to retry.` : '',
    });
    // Only the failed orders stay selected, so retry acts on exactly them.
    setSelected(failedIds); // by id, not number (duplicate numbers kept the wrong rows ticked)
    if (!failedIds.size) requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('input[aria-label="Select all orders on this page"]')?.focus()); // bulk bar unmounts
    router.refresh();
  }

  function exportSelected() {
    const blob = new Blob([ordersCsv(sel)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `orders-${slug}-selected.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div>
      {sel.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}
          aria-live="polite">
          <b>{sel.length} selected</b>
          <CustomSelect className="input" style={{ width: 160, minHeight: 44 }} value={bulkStatus} disabled={busy}
            aria-label="Bulk status" onChange={(e: any) => { setBulkStatus(e.target.value); setResult({ ok: '', err: '' }); }}>
            {BULK_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}
          </CustomSelect>
          <button className="btn small" style={{minHeight:44}} disabled={busy} onClick={applyBulk}>
            {busy ? 'Updating…' : 'Apply status'}
          </button>
          {canExport && <button className="btn secondary small" style={{minHeight:44}} disabled={busy} onClick={exportSelected}>
            Export selected CSV
          </button>}
          <button className="btn secondary small" style={{minHeight:44}} disabled={busy} onClick={() => { setSelected(new Set()); setResult({ ok: '', err: '' }); requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('input[aria-label="Select all orders on this page"]')?.focus()); }}>
            Clear
          </button>
        </div>
      )}
      {(result.ok || result.err) && <div style={{ marginBottom: 12 }}>
        {result.ok && <div className="success" role="status">{result.ok}</div>}
        {result.err && <div className="error" role="alert">{result.err}</div>}
      </div>}
      <table>
        <thead><tr>
          <th data-select-scope="page"><label style={{display:'flex',alignItems:'center',minHeight:44,minWidth:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} aria-label="Select all orders on this page" ref={el=>{if(el)el.indeterminate=sel.length>0&&!allChecked}} checked={allChecked}
            onChange={(e) => { setResult({ ok: '', err: '' }); setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set()); }} /></label></th>
          <th>Order</th><th>Customer</th><th>Items</th><th>Payment</th><th>Status</th><th>Total</th><th>Date</th>
        </tr></thead>
        <tbody>
          {rows.map((o, i) => {
            const d = new Date(o.createdAt);
            return (
              <tr key={o.id} className={styles.row} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                <td><label style={{display:'flex',alignItems:'center',minHeight:44,minWidth:44,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20}} aria-label={`Select order ${o.number}`}
                  checked={selected.has(o.id)} onChange={() => toggle(o.id)} /></label></td>
                <td>{(o.status==='draft'||orderNextAction(o.status).label)
                  ?<span style={{fontWeight:700}}>{o.number}</span>
                  :<Link href={`${base}/${o.id}`} className={styles.orderLink}>{o.number}</Link>}
                  {o.risk && <><br /><span className="pill" style={{ background: o.risk.bg, color: o.risk.fg }}>{o.risk.label}</span>
                    {o.risk.title && <span className="muted" style={{ display: 'block', fontSize: 12, marginTop: 2, overflowWrap: 'anywhere' }}>{o.risk.title} — check before dispatch.</span>}</>}
                  {o.tags.length > 0 && <div style={{ marginTop: 4 }}>
                    {o.tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4 }}>{t}</span>)}
                  </div>}</td>
                <td data-label="Customer"><span style={{fontWeight:650}}><bdi>{o.name}</bdi></span>
                  <br /><span className="muted" style={{ overflowWrap: 'anywhere' }}>{o.email}{o.city ? ` · ${o.city}` : ''}</span></td>
                <td data-label="Items">{o.itemsCount}</td>
                <td data-label="Payment">{paymentMethodLabel(o.paymentMethod)}</td>
                <td>{o.status === 'draft'
                  ? <span className="pill" style={{ background: '#e5e7eb', color: '#374151' }}>Draft</span>
                  : <OrderStatusSelect slug={slug} id={o.id} status={o.status} number={o.number} canManage={canManage} cancelBlocked={o.cancelBlocked} reactivateBlocked={o.reactivateBlocked} />}
                  {(()=>{const n=o.status==='draft'?'Open to convert':orderNextAction(o.status).label;
                    return n?<div><Link href={`${base}/${o.id}`}
                      style={{display:'inline-flex',alignItems:'center',minHeight:44,fontSize:13,fontWeight:800,color:'#4d7c0f'}}>Next: {n} →</Link></div>:null})()}</td>
                <td data-label="Total" className={styles.total}>{money(o.total, currency)}</td>
                <td data-label="Date" className={styles.date} title={o.createdAt ? panelDateTime(d, undefined, '') || undefined : undefined}>
                  {o.createdAt ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                  {o.createdAt && <><br /><span className="muted">{d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
