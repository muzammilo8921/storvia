'use client';
// Refunds / returns / exchanges panel (parity 05). Line-item partial refunds,
// restock per item, store credit / split, exchange replacement, COD payout
// pending -> paid. Server computes money; this only sends choices.
import { useEffect, useMemo, useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import CustomSelect from './custom-select';
import { RETURN_REASONS, toMajor } from '@/lib/returns';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { paymentMeaning } from '@/lib/seller-human';
const plain = (s: string) => String(s || '').replaceAll('_', ' ');

type Props = { slug: string; order: any; products: { id: string; title: string; price: number; variants: { title: string; price: number }[] }[] };

export function OrderReturns({ slug, order, products }: Props) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutBusy, setPayoutBusy] = useState('');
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
  const [result, setResult] = useState<{zone:'form'|'payout';id?:string;text:string;ok?:boolean}|null>(null);
  // Editing the form after a result must not leave the old verdict over
  // new choices (a completed case read as if the next settle was done).
  const touch = () => { setFieldErr(''); setResult(r => r?.zone === 'form' ? null : r); };
  const [fieldErr, setFieldErr] = useState('');
  const idem = useRef(`ui-${order.id}-${Math.random().toString(36).slice(2, 10)}`);
  const lockRef = useRef(false); const payoutLockRef = useRef(false);
  const formSnap = () => JSON.stringify({ kind, outcome, method, reasonCode, reasonNote, qty, restock, exchangeFor, includeShipping, includeTax, feePercent, returnShipFee, override, creditSplit });
  const latestRef = useRef({ snap: '', payoutNote }); latestRef.current = { snap: formSnap(), payoutNote };

  async function load() {
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders/${order.id}/returns`);
      const d = await r.json().catch(() => null);
      if (r.ok && d && d.ok !== false) setData({ ...d,
        returnables: Array.isArray(d.returnables) ? d.returnables.filter((x: any) => x && typeof x === 'object') : [],
        refunds: Array.isArray(d.refunds) ? d.refunds.filter((x: any) => x && typeof x === 'object') : [],
        cases: Array.isArray(d.cases) ? d.cases.filter((x: any) => x && typeof x === 'object') : [] });
    } catch { /* keep last known data */ }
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
  const dirty = kind !== 'refund_only' || outcome !== 'refund' || !!method || reasonCode !== 'damaged'
    || !!reasonNote.trim() || Object.values(qty).some(q => q > 0) || Object.values(restock).some(v => v === false)
    || Object.values(exchangeFor).some(Boolean) || includeShipping || includeTax
    || feePercent !== '' || returnShipFee !== '' || override !== '' || creditSplit !== '' || !!payoutNote.trim();
  useUnsavedGuard(dirty, 'return / refund choices');
  if (['cancelled', 'draft'].includes(order.status) && !data?.refunds?.length) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (lockRef.current) return;
    const lines = returnables.filter((r: any) => (qty[r.orderItemId] || 0) > 0).map((r: any) => ({
      orderItemId: r.orderItemId, qty: qty[r.orderItemId], restock: restock[r.orderItemId] !== false,
      exchangeProductId: kind === 'exchange' ? (exchangeFor[r.orderItemId] || '') : '',
      exchangeQty: qty[r.orderItemId],
    }));
    if (!lines.length) { setFieldErr('Choose a quantity for at least one item.'); return; }
    if (kind === 'exchange' && lines.some((l: any) => !l.exchangeProductId)) {
      setFieldErr('Choose a replacement product for each exchanged item.'); return;
    }
    lockRef.current = true; const sentSnap = formSnap();
    setBusy(true); setResult(null); setFieldErr('');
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
      if (!r.ok || d?.ok === false) { setResult({zone:'form',text:humanError({status:r.status,server:d.error,action:'Return update',dataSafe:'The return was not changed.'})}); return; }
      idem.current = `ui-${order.id}-${Math.random().toString(36).slice(2, 10)}`;
      const parts = (d.refunds || []).map((x: any) =>
        `${fmt(x.amountMinor)} ${plain(x.method)} (${plain(x.status)})${x.storeCreditCode ? ` code ${x.storeCreditCode}` : ''}`);
      const newer = latestRef.current.snap !== sentSnap;
      setResult({zone:'form',ok:true,text:[`Case ${d.case?.number || ''} completed.`, ...parts,
        d.replacementOrder ? `Replacement ${d.replacementOrder.number}.` : '',
        newer ? 'Newer choices are not settled yet.' : ''].filter(Boolean).join(' ')});
      // Choices typed/ticked during the settle are the next case — keep them.
      if (!newer) { setQty({}); setRestock({}); setExchangeFor({}); setReasonNote(''); setFeePercent('');
        setReturnShipFee(''); setOverride(''); setCreditSplit(''); setIncludeShipping(false);
        setIncludeTax(false); setKind('refund_only'); setOutcome('refund'); setMethod(''); setReasonCode('damaged'); }
      await load(); router.refresh();
    } catch { setResult({zone:'form',text:'Network error — nothing was saved.'}); }
    finally { setBusy(false); lockRef.current = false; }
  }

  async function refundAction(id: string, action: string) {
    if (payoutLockRef.current) return; payoutLockRef.current = true;
    const sentNote = payoutNote;
    if (action === 'cancel' && !(await confirmDialog({ title: 'Cancel this payout?', danger: true,
      description: 'The customer will not be paid this refund. The order itself does not change.',
      confirmLabel: 'Cancel payout', cancelLabel: 'Keep payout' }))) { payoutLockRef.current = false; return; }
    setPayoutBusy(id + action); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/refunds/${id}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: action === 'mark-paid' ? sentNote.trim() : '' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setResult({zone:'payout',id,text:humanError({status:r.status,server:d.error,action:'Return update',dataSafe:'The payout was not changed.'})}); return; }
      setResult({zone:'payout',id,ok:true,text:action === 'mark-paid' ? 'Payout marked paid.' : 'Payout cancelled.'});
      // Cancelling one payout used to wipe the reference typed for Mark paid.
      if (action === 'mark-paid' && latestRef.current.payoutNote === sentNote) setPayoutNote('');
      await load(); router.refresh();
    } catch { setResult({zone:'payout',id,text:'Network error — the payout was not changed.'}); }
    finally { setPayoutBusy(''); payoutLockRef.current = false; }
  }

  const zoneResult = (zone: 'form'|'payout') => result?.zone === zone
    ? <div className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'} style={{ marginTop: 10 }}>{result.text}</div> : null;
  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Refund / return / exchange</h3>
      <p className="muted" style={{ fontSize: 13 }}>
        Paid {fmt(data?.paidMinor || order.paidMinor || Math.round(order.total * 100))}
        {' · '}Refunded {fmt(data?.refundedMinor ?? order.refundedMinor ?? 0)}
        {' · '}{paymentMeaning(order.paymentMethod, order.paymentStatus)}
      </p>
      {!['refunded', 'returned'].includes(order.status) && (
        <form onSubmit={submit}>
          <div className="form-grid">
            <div><label htmlFor="ret-kind">Type</label>
              <CustomSelect id="ret-kind" className="input" value={kind} onChange={e => { touch(); setKind(e.target.value); }}>
                <option value="refund_only">Refund (no return)</option>
                <option value="return">Return (items received)</option>
                <option value="exchange">Exchange</option>
                <option value="cancel_request">Cancel + refund</option>
              </CustomSelect></div>
            <div><label htmlFor="ret-outcome">Outcome</label>
              <CustomSelect id="ret-outcome" className="input" value={outcome} onChange={e => { touch(); setOutcome(e.target.value); }} disabled={kind === 'exchange'}>
                <option value="refund">Refund money</option>
                <option value="store_credit">Store credit</option>
              </CustomSelect></div>
            <div><label htmlFor="ret-method">Refund method</label>
              <CustomSelect id="ret-method" className="input" value={method} onChange={e => { touch(); setMethod(e.target.value); }}
                disabled={kind === 'exchange' || outcome === 'store_credit'}>
                <option value="">Original payment / automatic</option>
                <option value="provider">Provider refund</option>
                <option value="cod_payout">COD payout (pending → paid)</option>
                <option value="bank">Bank transfer</option>
                <option value="wallet">Wallet</option>
                <option value="manual">Manual</option>
              </CustomSelect></div>
            <div><label htmlFor="ret-reason">Reason</label>
              <CustomSelect id="ret-reason" className="input" value={reasonCode} onChange={e => { touch(); setReasonCode(e.target.value); }}>
                {RETURN_REASONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </CustomSelect></div>
          </div>
          {returnables.map((r: any) => (
            <div key={r.orderItemId} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '10px 0' }}>
              <span style={{ flex: '1 1 160px' }}>{r.title}{r.variant ? ` (${r.variant})` : ''}
                <span className="muted"> · paid {fmt(r.unitPaidMinor)} · {r.refundableQty} returnable</span></span>
              <input className="input" type="number" min={0} max={r.refundableQty} style={{ width: 76, minHeight: 44 }}
                aria-label={`Quantity for ${r.title}`} value={qty[r.orderItemId] || 0}
                onChange={e => { touch(); setQty(q => ({ ...q, [r.orderItemId]: Math.max(0, Math.min(r.refundableQty, Number(e.target.value) || 0)) })); }} />
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 44, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 20, height: 20 }} checked={restock[r.orderItemId] !== false}
                  onChange={e => { touch(); setRestock(s => ({ ...s, [r.orderItemId]: e.target.checked })); }} /> Restock</label>
              {kind === 'exchange' && (qty[r.orderItemId] || 0) > 0 && (
                <CustomSelect aria-label={`Replacement for ${r.title}`} className="input" style={{ maxWidth: 220 }} value={exchangeFor[r.orderItemId] || ''}
                  onChange={e => { touch(); setExchangeFor(s => ({ ...s, [r.orderItemId]: e.target.value })); }}>
                  <option value="">Replacement…</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.title} — {cur} {p.price}</option>)}
                </CustomSelect>)}
            </div>
          ))}
          {fieldErr && <p id="ret-field-err" role="alert" style={{ margin: '6px 0', color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr}</p>}
          <label htmlFor="ret-note">Note</label>
          <input id="ret-note" className="input" style={{ minHeight: 44 }} maxLength={500} value={reasonNote} onChange={e => { touch(); setReasonNote(e.target.value); }} />
          <div className="form-grid" style={{ marginTop: 10 }}>
            <div><label htmlFor="ret-fee">Restocking fee %</label>
              <input id="ret-fee" className="input" style={{ minHeight: 44 }} type="number" min={0} max={100} step="0.1" value={feePercent} onChange={e => { touch(); setFeePercent(e.target.value); }} placeholder="Settings default" /></div>
            <div><label htmlFor="ret-shipfee">Return shipping fee</label>
              <input id="ret-shipfee" className="input" style={{ minHeight: 44 }} type="number" min={0} step="0.01" value={returnShipFee} onChange={e => { touch(); setReturnShipFee(e.target.value); }} placeholder="0" /></div>
            <div><label htmlFor="ret-override">Amount override (optional)</label>
              <input id="ret-override" className="input" style={{ minHeight: 44 }} type="number" min={0} step="0.01" value={override} onChange={e => { touch(); setOverride(e.target.value); }} placeholder={String(toMajor(estimated, cur))} /></div>
            {kind !== 'exchange' && outcome === 'refund' && <div><label htmlFor="ret-credit">Store-credit part (split)</label>
              <input id="ret-credit" className="input" style={{ minHeight: 44 }} type="number" min={0} step="0.01" value={creditSplit} onChange={e => { touch(); setCreditSplit(e.target.value); }} placeholder="0" /></div>}
          </div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', margin: '12px 0' }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 20, height: 20 }} checked={includeShipping} onChange={e => { touch(); setIncludeShipping(e.target.checked); }} />
              Refund shipping ({cur} {order.shipping})</label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 20, height: 20 }} checked={includeTax} onChange={e => { touch(); setIncludeTax(e.target.checked); }} />
              Refund tax ({cur} {order.tax})</label>
          </div>
          {zoneResult('form')}
          <button className="btn" style={{ minHeight: 48, marginTop: 10 }} disabled={busy}>{busy ? 'Saving…' : kind === 'exchange' ? 'Settle exchange'
            : `Settle${estimated ? ` ≈ ${fmt(netEstimated)}` : ''}`}</button>
          {estimated > 0 && kind !== 'exchange' && <span className="muted" style={{ fontSize: 13, marginLeft: 10 }}>
            items {fmt(estimated)}{override !== '' ? ' · amount override applied' : ' · after fees above'}; server confirms exact amount</span>}
        </form>
      )}
      {!!data?.refunds?.length && (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ margin: '0 0 8px' }}>Refunds</h4>
          {result?.zone === 'payout' && !data.refunds.some((r: any) => r.id === result.id) && zoneResult('payout')}
          {['refunded', 'returned'].includes(order.status) && zoneResult('form')}
          {data.refunds.some((r: any) => r.status === 'pending') && <div style={{ marginBottom: 10, maxWidth: 420 }}>
            <label htmlFor="ret-payout-note">Payout reference / note (optional)</label>
            <input id="ret-payout-note" className="input" style={{ minHeight: 44 }} maxLength={200} value={payoutNote}
              placeholder="e.g. JazzCash TID 123456" onChange={e => { setResult(r => r?.zone === 'payout' ? null : r); setPayoutNote(e.target.value); }} />
            <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>Saved with the payout when you tap Mark paid.</p>
          </div>}
          {data.refunds.map((r: any) => (
            <p key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
              <span style={{ overflowWrap: 'anywhere' }}>{r.number} · {fmt(r.amountMinor)} · {plain(r.method)} · <b>{plain(r.status)}</b>
                {r.storeCreditCode ? ` · ${r.storeCreditCode}` : ''}{r.note ? ` · ${r.note}` : ''}</span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link className="btn secondary small" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }} href={`/dashboard/${slug}/orders/${order.id}/credit-note/${r.id}`}>Credit note</Link>
                {r.status === 'pending' && <>
                  <button type="button" className="btn small" style={{ minHeight: 44 }} disabled={!!payoutBusy} onClick={() => refundAction(r.id, 'mark-paid')}>{payoutBusy === r.id + 'mark-paid' ? 'Saving…' : 'Mark paid'}</button>
                  <button type="button" className="btn secondary small" style={{ minHeight: 44 }} disabled={!!payoutBusy} onClick={() => refundAction(r.id, 'cancel')}>Cancel payout</button>
                </>}
              </span>
              {result?.zone === 'payout' && result.id === r.id && (
                <span className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'}
                  style={{ flexBasis: '100%' }}>{result.text}</span>)}
            </p>
          ))}
        </div>
      )}
      {!!data?.cases?.length && (
        <p className="muted" style={{ fontSize: 13 }}>
          Cases: {data.cases.map((c: any) => `${c.number} ${plain(c.kind)} · ${plain(c.status)}`).join(' · ')}
          {' '}<Link style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, fontWeight: 700 }} href={`/dashboard/${slug}/returns`}>Open returns queue</Link>
        </p>
      )}
    </div>
  );
}
