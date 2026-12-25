'use client';
// Refunds / returns / exchanges panel (parity 05). Line-item partial refunds,
// restock per item, store credit / split, exchange replacement, COD payout
// pending -> paid. Server computes money; this only sends choices.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import CustomSelect from './custom-select';
import { RETURN_REASONS, toMajor } from '@/lib/returns';

type Props = { slug: string; order: any; products: { id: string; title: string; price: number; variants: { title: string; price: number }[] }[] };

export function OrderReturns({ slug, order, products }: Props) {
  const router = useRouter();
  const cur = order.currency || 'PKR';
  const fmt = (minor: number) => `${cur} ${toMajor(minor, cur).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const [data, setData] = useState<any>(null);
  const [kind, setKind] = useState('refund_only');
  const [outcome, setOutcome] = useState('refund');
  const [method, setMethod] = useState('');
  const [reasonCode, setReasonCode] = useState('damaged');
  const [reasonNote, setReasonNote] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [exchangeFor, setExchangeFor] = useState<Record<string, string>>({});
  const [includeShipping, setIncludeShipping] = useState(false);
  const [includeTax, setIncludeTax] = useState(false);
  const [feePercent, setFeePercent] = useState('');
  const [returnShipFee, setReturnShipFee] = useState('');
  const [override, setOverride] = useState('');
  const [creditSplit, setCreditSplit] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const idem = useRef(`ui-${order.id}-${Math.random().toString(36).slice(2, 10)}`);

  async function load() {
    const r = await fetch(`/api/dashboard/${slug}/orders/${order.id}/returns`);
    if (r.ok) setData(await r.json());
  }
  useEffect(() => { load(); }, []); // eslint-disable-line
  const returnables = data?.returnables || [];
  const estimated = useMemo(() => returnables.reduce((s: number, r: any) =>
    s + r.unitPaidMinor * Math.min(r.refundableQty, qty[r.orderItemId] || 0), 0), [data, qty]); // eslint-disable-line
  const netEstimated = useMemo(() => {
    const factor = 10 ** (['JPY','KRW','VND'].includes(cur.toUpperCase()) ? 0 : 2);
    if (override !== '') return Math.max(0, Math.round((Number(override) || 0) * factor));
    const ship = includeShipping ? Math.round((order.shipping || 0) * factor) : 0;
    const tax = includeTax ? Math.round((order.tax || 0) * factor) : 0;
    const restockFee = Math.round(estimated * Math.min(100, Math.max(0, Number(feePercent) || 0)) / 100);
    const shipFee = Math.round((Number(returnShipFee) || 0) * factor);
    return Math.max(0, estimated + ship + tax - restockFee - shipFee);
  }, [estimated, override, includeShipping, includeTax, feePercent, returnShipFee, order, cur]);
  if (['cancelled', 'draft'].includes(order.status) && !data?.refunds?.length) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    const lines = returnables.filter((r: any) => (qty[r.orderItemId] || 0) > 0).map((r: any) => ({
      orderItemId: r.orderItemId, qty: qty[r.orderItemId], restock: restock[r.orderItemId] !== false,
      exchangeProductId: kind === 'exchange' ? (exchangeFor[r.orderItemId] || '') : '',
      exchangeQty: qty[r.orderItemId],
    }));
    if (!lines.length) { setErr('Choose a quantity for at least one item.'); return; }
    if (kind === 'exchange' && lines.some((l: any) => !l.exchangeProductId)) {
      setErr('Choose a replacement product for each exchanged item.'); return;
    }
    setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders/${order.id}/returns`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, outcome: kind === 'exchange' ? 'exchange' : outcome,
          reasonCode, reasonNote, lines, settle: true, method: method || undefined,
          includeShipping, includeTax,
          restockingFeePercent: feePercent === '' ? undefined : Number(feePercent),
          returnShippingFee: returnShipFee === '' ? undefined : Number(returnShipFee),
          amountOverride: override === '' ? undefined : Number(override),
          storeCreditAmount: creditSplit === '' ? undefined : Number(creditSplit),
          idempotencyKey: idem.current }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Could not save.'); return; }
      idem.current = `ui-${order.id}-${Math.random().toString(36).slice(2, 10)}`;
      const parts = (d.refunds || []).map((x: any) =>
        `${fmt(x.amountMinor)} ${x.method.replace('_', ' ')} (${x.status})${x.storeCreditCode ? ` code ${x.storeCreditCode}` : ''}`);
      setMsg([`Case ${d.case?.number || ''} completed.`, ...parts,
        d.replacementOrder ? `Replacement ${d.replacementOrder.number}.` : ''].filter(Boolean).join(' '));
      setQty({}); await load(); router.refresh();
    } catch { setErr('Network error — nothing was saved.'); }
    finally { setBusy(false); }
  }

  async function refundAction(id: string, action: string) {
    const note = action === 'mark-paid' ? window.prompt('Payout reference / note (optional)') || '' : '';
    const r = await fetch(`/api/dashboard/${slug}/refunds/${id}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error || 'Could not update.'); return; }
    setMsg(action === 'mark-paid' ? 'Payout marked paid.' : 'Payout cancelled.');
    await load(); router.refresh();
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Refund / return / exchange</h3>
      <p className="muted" style={{ fontSize: 13 }}>
        Paid {fmt(data?.paidMinor || order.paidMinor || Math.round(order.total * 100))}
        {' · '}Refunded {fmt(data?.refundedMinor ?? order.refundedMinor ?? 0)}
        {' · '}{order.paymentMethod} / {order.paymentStatus}
      </p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      {!['refunded', 'returned'].includes(order.status) && (
        <form onSubmit={submit}>
          <div className="form-grid">
            <div><label>Type</label>
              <CustomSelect className="input" value={kind} onChange={e => setKind(e.target.value)}>
                <option value="refund_only">Refund (no return)</option>
                <option value="return">Return (items received)</option>
                <option value="exchange">Exchange</option>
                <option value="cancel_request">Cancel + refund</option>
              </CustomSelect></div>
            <div><label>Outcome</label>
              <CustomSelect className="input" value={outcome} onChange={e => setOutcome(e.target.value)} disabled={kind === 'exchange'}>
                <option value="refund">Refund money</option>
                <option value="store_credit">Store credit</option>
              </CustomSelect></div>
            <div><label>Refund method</label>
              <CustomSelect className="input" value={method} onChange={e => setMethod(e.target.value)}
                disabled={kind === 'exchange' || outcome === 'store_credit'}>
                <option value="">Original payment / automatic</option>
                <option value="provider">Provider refund</option>
                <option value="cod_payout">COD payout (pending → paid)</option>
                <option value="bank">Bank transfer</option>
                <option value="wallet">Wallet</option>
                <option value="manual">Manual</option>
              </CustomSelect></div>
            <div><label>Reason</label>
              <CustomSelect className="input" value={reasonCode} onChange={e => setReasonCode(e.target.value)}>
                {RETURN_REASONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </CustomSelect></div>
          </div>
          {returnables.map((r: any) => (
            <div key={r.orderItemId} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '10px 0' }}>
              <span style={{ flex: '1 1 160px' }}>{r.title}{r.variant ? ` (${r.variant})` : ''}
                <span className="muted"> · paid {fmt(r.unitPaidMinor)} · {r.refundableQty} returnable</span></span>
              <input className="input" type="number" min={0} max={r.refundableQty} style={{ width: 76 }}
                aria-label={`Quantity for ${r.title}`} value={qty[r.orderItemId] || 0}
                onChange={e => setQty(q => ({ ...q, [r.orderItemId]: Math.max(0, Math.min(r.refundableQty, Number(e.target.value) || 0)) }))} />
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={restock[r.orderItemId] !== false}
                  onChange={e => setRestock(s => ({ ...s, [r.orderItemId]: e.target.checked }))} /> Restock</label>
              {kind === 'exchange' && (qty[r.orderItemId] || 0) > 0 && (
                <CustomSelect className="input" style={{ maxWidth: 220 }} value={exchangeFor[r.orderItemId] || ''}
                  onChange={e => setExchangeFor(s => ({ ...s, [r.orderItemId]: e.target.value }))}>
                  <option value="">Replacement…</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.title} — {cur} {p.price}</option>)}
                </CustomSelect>)}
            </div>
          ))}
          <label>Note</label>
          <input className="input" maxLength={500} value={reasonNote} onChange={e => setReasonNote(e.target.value)} />
          <div className="form-grid" style={{ marginTop: 10 }}>
            <div><label>Restocking fee %</label>
              <input className="input" type="number" min={0} max={100} step="0.1" value={feePercent} onChange={e => setFeePercent(e.target.value)} placeholder="Settings default" /></div>
            <div><label>Return shipping fee</label>
              <input className="input" type="number" min={0} step="0.01" value={returnShipFee} onChange={e => setReturnShipFee(e.target.value)} placeholder="0" /></div>
            <div><label>Amount override (optional)</label>
              <input className="input" type="number" min={0} step="0.01" value={override} onChange={e => setOverride(e.target.value)} placeholder={String(toMajor(estimated, cur))} /></div>
            {kind !== 'exchange' && outcome === 'refund' && <div><label>Store-credit part (split)</label>
              <input className="input" type="number" min={0} step="0.01" value={creditSplit} onChange={e => setCreditSplit(e.target.value)} placeholder="0" /></div>}
          </div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', margin: '12px 0' }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={includeShipping} onChange={e => setIncludeShipping(e.target.checked)} />
              Refund shipping ({cur} {order.shipping})</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={includeTax} onChange={e => setIncludeTax(e.target.checked)} />
              Refund tax ({cur} {order.tax})</label>
          </div>
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : kind === 'exchange' ? 'Settle exchange'
            : `Settle${estimated ? ` ≈ ${fmt(netEstimated)}` : ''}`}</button>
          {estimated > 0 && kind !== 'exchange' && <span className="muted" style={{ fontSize: 13, marginLeft: 10 }}>
            items {fmt(estimated)}{override !== '' ? ' · amount override applied' : ' · after fees above'}; server confirms exact amount</span>}
        </form>
      )}
      {!!data?.refunds?.length && (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ margin: '0 0 8px' }}>Refunds</h4>
          {data.refunds.map((r: any) => (
            <p key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
              <span>{r.number} · {fmt(r.amountMinor)} · {r.method.replace('_', ' ')} · <b>{r.status}</b>
                {r.storeCreditCode ? ` · ${r.storeCreditCode}` : ''}{r.note ? ` · ${r.note}` : ''}</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <Link className="btn secondary small" href={`/dashboard/${slug}/orders/${order.id}/credit-note/${r.id}`}>Credit note</Link>
                {r.status === 'pending' && <>
                  <button type="button" className="btn small" onClick={() => refundAction(r.id, 'mark-paid')}>Mark paid</button>
                  <button type="button" className="btn secondary small" onClick={() => refundAction(r.id, 'cancel')}>Cancel</button>
                </>}
              </span>
            </p>
          ))}
        </div>
      )}
      {!!data?.cases?.length && (
        <p className="muted" style={{ fontSize: 13 }}>
          Cases: {data.cases.map((c: any) => `${c.number} ${c.kind}/${c.status}`).join(' · ')}
          {' '}<Link href={`/dashboard/${slug}/returns`}>Open returns queue</Link>
        </p>
      )}
    </div>
  );
}
