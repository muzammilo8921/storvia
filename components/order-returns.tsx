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
import { blockEnterSubmit } from '@/lib/shopper-enter'; // dec30-next109 Enter note/qty par refund settle kar deta tha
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
  // Raw qty text: 1.5 used to commit as a fractional quantity and
  // clearing snapped back to 0 mid-retype (next90).
  const [qtyText, setQtyText] = useState<Record<string, string>>({});
  const qtyNum = (id: string) => { const t = (qtyText[id] ?? '').trim();
    return /^\d+$/.test(t) ? parseInt(t, 10) : 0; };
  const qtyBad = (r: any) => { const t = (qtyText[r.orderItemId] ?? '').trim();
    return t !== '' && (!/^\d+$/.test(t) || parseInt(t, 10) > r.refundableQty); };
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
  const formSnap = () => JSON.stringify({ kind, outcome, method, reasonCode, reasonNote, qtyText, restock, exchangeFor, includeShipping, includeTax, feePercent, returnShipFee, override, creditSplit });
  const latestRef = useRef({ snap: '', payoutNote }); latestRef.current = { snap: formSnap(), payoutNote };

  async function load() {
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/orders/${encodeURIComponent(order.id)}/returns`);
      const d = await r.json().catch(() => null);
      // ok:"false" load rendered ghost returnables (next70); API sends ok:true.
      if (r.ok && d && d.ok === true) {
        // Corrupt rows (object title, text qty) crashed the whole
        // order panel; duplicates listed/refunded twice (next90).
        const str = (v: any) => typeof v === 'string' ? v : '';
        const int = (v: any) => Number.isInteger(v) && v >= 0 ? v : 0;
        const dedupe = (rows: any[], key: (x: any) => string) => {
          const seen = new Set<string>();
          return rows.filter((x: any) => x && typeof x === 'object' && key(x)
            && !seen.has(key(x)) && !!seen.add(key(x))); };
        setData({ ...d,
          paidMinor: int(d.paidMinor), refundedMinor: int(d.refundedMinor),
          returnables: dedupe(Array.isArray(d.returnables) ? d.returnables : [], x => str(x.orderItemId))
            .map((x: any) => ({ orderItemId: x.orderItemId, title: str(x.title) || 'Item',
              variant: str(x.variant), quantity: int(x.quantity),
              refundableQty: int(x.refundableQty), unitPaidMinor: int(x.unitPaidMinor) })),
          refunds: dedupe(Array.isArray(d.refunds) ? d.refunds : [], x => str(x.id))
            .map((x: any) => ({ ...x, number: str(x.number), amountMinor: int(x.amountMinor),
              method: str(x.method), status: str(x.status), note: str(x.note),
              storeCreditCode: str(x.storeCreditCode) })),
          cases: dedupe(Array.isArray(d.cases) ? d.cases : [], x => str(x.id))
            .map((x: any) => ({ ...x, number: str(x.number), kind: str(x.kind), status: str(x.status) })) });
      }
    } catch { /* keep last known data */ }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line
  const returnables = data?.returnables || [];
  const estimated = useMemo(() => returnables.reduce((s: number, r: any) =>
    s + r.unitPaidMinor * Math.min(r.refundableQty, qtyNum(r.orderItemId)), 0), [data, qtyText]); // eslint-disable-line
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
    || !!reasonNote.trim() || Object.values(qtyText).some(t => t.trim() !== '' && t.trim() !== '0') || Object.values(restock).some(v => v === false)
    || Object.values(exchangeFor).some(Boolean) || includeShipping || includeTax
    || feePercent !== '' || returnShipFee !== '' || override !== '' || creditSplit !== '' || !!payoutNote.trim();
  useUnsavedGuard(dirty, 'return / refund choices');
  if (['cancelled', 'draft'].includes(order.status) && !data?.refunds?.length) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (lockRef.current) return;
    const badQty = returnables.find((r: any) => qtyBad(r));
    if (badQty) { setFieldErr(`Quantity for ${badQty.title} must be a whole number up to ${badQty.refundableQty}.`);
      document.getElementById(`ret-qty-${badQty.orderItemId}`)?.focus(); return; }
    // Fee over 100 / negative amounts were blocked only by the
    // browser bubble (or sent raw); name the field instead (next90).
    const moneyBad = (v: string, max = Infinity) => v.trim() !== ''
      && (!Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > max);
    for (const [v, id, label, max] of [[feePercent, 'ret-fee', 'Restocking fee % must be 0 to 100.', 100],
      [returnShipFee, 'ret-shipfee', 'Return shipping fee cannot be negative.', Infinity],
      [override, 'ret-override', 'Amount override cannot be negative.', Infinity],
      [creditSplit, 'ret-credit', 'Store-credit part cannot be negative.', Infinity]] as const) {
      if (moneyBad(v, max)) { setFieldErr(label); document.getElementById(id)?.focus(); return; }
    }
    const lines = returnables.filter((r: any) => qtyNum(r.orderItemId) > 0).map((r: any) => ({
      orderItemId: r.orderItemId, qty: qtyNum(r.orderItemId), restock: restock[r.orderItemId] !== false,
      exchangeProductId: kind === 'exchange' ? (exchangeFor[r.orderItemId] || '') : '',
      exchangeQty: qtyNum(r.orderItemId),
    }));
    if (!lines.length) { setFieldErr('Choose a quantity for at least one item.'); return; }
    if (kind === 'exchange' && lines.some((l: any) => !l.exchangeProductId)) {
      setFieldErr('Choose a replacement product for each exchanged item.'); return;
    }
    lockRef.current = true; const sentSnap = formSnap();
    setBusy(true); setResult(null); setFieldErr('');
    try {
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/orders/${encodeURIComponent(order.id)}/returns`, {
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
      // ok:"false"/empty-200 read "Case completed." and cleared choices.
      if (!r.ok || d?.ok !== true) { setResult({zone:'form',text:humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Return update',dataSafe:'The return was not changed.'})}); return; }
      // Ghost echo (no case number, PKR 9,999 refund) read "Case
      // completed" and cleared the choices (next90). The echo must
      // name this kind of case with whole, non-negative refunds;
      // the idempotency key is kept so a retry cannot double-settle.
      const echoOk = typeof d.case?.number === 'string' && d.case.number
        && d.case.kind === kind && Array.isArray(d.refunds)
        && d.refunds.every((x: any) => x && typeof x.id === 'string' && x.id
          && Number.isInteger(x.amountMinor) && x.amountMinor >= 0)
        && (!d.replacementOrder || (typeof d.replacementOrder.number === 'string' && d.replacementOrder.number));
      if (!echoOk) { setResult({zone:'form',text:'Settle could not be confirmed — your choices are kept. Check the cases below before settling again, so the customer is not refunded twice.'}); await load();
        setTimeout(() => document.querySelector<HTMLButtonElement>('[data-ret-settle]')?.focus(), 400); return; }
      idem.current = `ui-${order.id}-${Math.random().toString(36).slice(2, 10)}`;
      const parts = (Array.isArray(d.refunds) ? d.refunds : []).filter((x: any) => x && typeof x === 'object').map((x: any) =>
        `${fmt(Number.isFinite(x.amountMinor) ? x.amountMinor : 0)} ${plain(typeof x.method === 'string' ? x.method : '')} (${plain(typeof x.status === 'string' ? x.status : '')})${typeof x.storeCreditCode === 'string' && x.storeCreditCode ? ` code ${x.storeCreditCode}` : ''}`);
      const newer = latestRef.current.snap !== sentSnap;
      setResult({zone:'form',ok:true,text:[`Case ${typeof d.case?.number === 'string' ? d.case.number : ''} completed.`, ...parts,
        typeof d.replacementOrder?.number === 'string' ? `Replacement ${d.replacementOrder.number}.` : '',
        newer ? 'Newer choices are not settled yet.' : ''].filter(Boolean).join(' ')});
      // Choices typed/ticked during the settle are the next case — keep them.
      if (!newer) { setQtyText({}); setRestock({}); setExchangeFor({}); setReasonNote(''); setFeePercent('');
        setReturnShipFee(''); setOverride(''); setCreditSplit(''); setIncludeShipping(false);
        setIncludeTax(false); setKind('refund_only'); setOutcome('refund'); setMethod(''); setReasonCode('damaged'); }
      await load(); router.refresh();
      // Settle disables itself while saving; focus fell to body.
      requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body)
        document.querySelector<HTMLButtonElement>('[data-ret-settle]')?.focus(); });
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
      const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/refunds/${encodeURIComponent(id)}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: action === 'mark-paid' ? sentNote.trim() : '' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok !== true) { setResult({zone:'payout',id,text:humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Return update',dataSafe:'The payout was not changed.'})}); return; }
      // ok:true with no refund echo read "Payout marked paid" and
      // wiped the reference note (next90).
      const wantStatus = action === 'mark-paid' ? 'paid' : 'cancelled';
      if (!(d.refund?.id === id && d.refund?.status === wantStatus)) {
        setResult({zone:'payout',id,text:'Payout update could not be confirmed — your note is kept. Check this row before trying again.'});
        await load();
        setTimeout(() => document.querySelector<HTMLButtonElement>('[data-ret-markpaid]')?.focus(), 400); return; }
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
        <form onSubmit={submit} onKeyDown={blockEnterSubmit} noValidate>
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
              <span style={{ flex: '1 1 160px', overflowWrap: 'anywhere', minWidth: 0 }}>{r.title}{r.variant ? ` (${r.variant})` : ''}
                <span className="muted"> · paid {fmt(r.unitPaidMinor)} · {r.refundableQty} returnable</span></span>
              <input id={`ret-qty-${r.orderItemId}`} className="input" type="text" inputMode="numeric"
                autoComplete="off" style={{ width: 76, minHeight: 44 }}
                aria-label={`Quantity for ${r.title}`} aria-invalid={qtyBad(r) || undefined}
                value={qtyText[r.orderItemId] ?? ''}
                placeholder="0"
                onChange={e => { touch(); setQtyText(q => ({ ...q, [r.orderItemId]: e.target.value })); }} />
              {qtyBad(r) && <span role="alert" style={{ color: '#b45309', fontSize: 12, fontWeight: 650 }}>
                Whole numbers up to {r.refundableQty} only.</span>}
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 44, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 20, height: 20 }} checked={restock[r.orderItemId] !== false}
                  onChange={e => { touch(); setRestock(s => ({ ...s, [r.orderItemId]: e.target.checked })); }} /> Restock</label>
              {kind === 'exchange' && qtyNum(r.orderItemId) > 0 && (
                <CustomSelect aria-label={`Replacement for ${r.title}`} className="input" style={{ maxWidth: 220 }} value={exchangeFor[r.orderItemId] || ''}
                  onChange={e => { touch(); setExchangeFor(s => ({ ...s, [r.orderItemId]: e.target.value })); }}>
                  <option value="">Replacement…</option>
                  {[...new Map((Array.isArray(products) ? products : [])
                    .filter((p: any) => p && typeof p.id === 'string' && typeof p.title === 'string')
                    .map((p: any) => [p.id, p])).values()]
                    .map((p: any) => <option key={p.id} value={p.id}>{p.title} — {cur} {p.price}</option>)}
                </CustomSelect>)}
            </div>
          ))}
          {fieldErr && <p id="ret-field-err" role="alert" style={{ margin: '6px 0', color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr}</p>}
          <label htmlFor="ret-note">Note</label>
          <input id="ret-note" className="input" style={{ minHeight: 44 }} maxLength={500} value={reasonNote} onChange={e => { touch(); setReasonNote(e.target.value); }} />
          <div className="form-grid" style={{ marginTop: 10 }}>
            <div><label htmlFor="ret-fee">Restocking fee %</label>
              <input id="ret-fee" className="input" style={{ minHeight: 44 }} type="number" inputMode="decimal" onWheel={e => e.currentTarget.blur()} min={0} max={100} step="0.1" value={feePercent} onChange={e => { touch(); setFeePercent(e.target.value); }} placeholder="Settings default" /></div>
            <div><label htmlFor="ret-shipfee">Return shipping fee</label>
              <input id="ret-shipfee" className="input" style={{ minHeight: 44 }} type="number" inputMode="decimal" onWheel={e => e.currentTarget.blur()} min={0} step="0.01" value={returnShipFee} onChange={e => { touch(); setReturnShipFee(e.target.value); }} placeholder="0" /></div>
            <div><label htmlFor="ret-override">Amount override (optional)</label>
              <input id="ret-override" className="input" style={{ minHeight: 44 }} type="number" inputMode="decimal" onWheel={e => e.currentTarget.blur()} min={0} step="0.01" value={override} onChange={e => { touch(); setOverride(e.target.value); }} placeholder={String(toMajor(estimated, cur))} /></div>
            {kind !== 'exchange' && outcome === 'refund' && <div><label htmlFor="ret-credit">Store-credit part (split)</label>
              <input id="ret-credit" className="input" style={{ minHeight: 44 }} type="number" inputMode="decimal" onWheel={e => e.currentTarget.blur()} min={0} step="0.01" value={creditSplit} onChange={e => { touch(); setCreditSplit(e.target.value); }} placeholder="0" /></div>}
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
          <button data-ret-settle className="btn" style={{ minHeight: 48, marginTop: 10 }} disabled={busy}>{busy ? 'Saving…' : kind === 'exchange' ? 'Settle exchange'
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
              placeholder="e.g. JazzCash TID 123456"
              onKeyDown={e => { if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) { e.preventDefault();
                // Enter was a dead key here. One pending payout: mark
                // it paid. Several: land on the first Mark paid.
                const pending = data.refunds.filter((x: any) => x.status === 'pending');
                if (pending.length === 1) refundAction(pending[0].id, 'mark-paid');
                else document.querySelector<HTMLButtonElement>('[data-ret-markpaid]')?.focus(); } }}
              onChange={e => { setResult(r => r?.zone === 'payout' ? null : r); setPayoutNote(e.target.value); }} />
            <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>Saved with the payout when you tap Mark paid.</p>
          </div>}
          {data.refunds.map((r: any) => (
            <p key={r.id} className="row between" style={{ flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
              <span style={{ overflowWrap: 'anywhere' }}>{r.number} · {fmt(r.amountMinor)} · {plain(r.method)} · <b>{plain(r.status)}</b>
                {r.storeCreditCode ? ` · ${r.storeCreditCode}` : ''}{r.note ? ` · ${r.note}` : ''}</span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link className="btn secondary small" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }} href={`/dashboard/${encodeURIComponent(slug)}/orders/${encodeURIComponent(order.id)}/credit-note/${encodeURIComponent(r.id)}`}>Credit note</Link>
                {r.status === 'pending' && <>
                  <button type="button" data-ret-markpaid className="btn small" style={{ minHeight: 44 }} disabled={!!payoutBusy} onClick={() => refundAction(r.id, 'mark-paid')}>{payoutBusy === r.id + 'mark-paid' ? 'Saving…' : 'Mark paid'}</button>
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
          {' '}<Link style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, fontWeight: 700 }} href={`/dashboard/${encodeURIComponent(slug)}/returns`}>Open returns queue</Link>
        </p>
      )}
    </div>
  );
}
