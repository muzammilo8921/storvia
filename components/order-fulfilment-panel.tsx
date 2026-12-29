'use client';
// Fulfilment panel (parity): COD confirmation (call / WhatsApp tap-to-send +
// outcome recording), order edit before dispatch, packing slip + invoice
// print links. Server recomputes prices/totals/stock — see orders-actions.
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
import { money } from '@/lib/utils';
import { whatsappChatLink } from '@/lib/whatsapp';
import { codConfirmMessage, recomputeOrderTotals, type CodState } from '@/lib/order-fulfilment';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import type { DraftProduct } from './order-draft-create';
import { useConfirm } from './modal-drawer';

export type FulfilmentOrder = {
  id: string; number: string; status: string; paymentMethod: string;
  name: string; email: string; phone: string; address: string; city: string;
  province: string; postalCode: string; note: string;
  discount: number; shipping: number; taxRate: number; taxInclusive: boolean;
  total: number; currency: string;
  items: { id: string; productId: string | null; title: string; variant: string; price: number; quantity: number }[];
};
type Line = { itemId?: string; productId: string; variantId: string; title: string; variant: string; price: number; quantity: number };

export function OrderFulfilmentPanel({ slug, storeName, order, cod, canEdit, editBlock, products }: {
  slug: string; storeName: string; order: FulfilmentOrder; cod: CodState;
  canEdit: boolean; editBlock: string | null; products: DraftProduct[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{zone:'cod'|'edit';text:string;ok?:boolean}|null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({});
  const [channel, setChannel] = useState('phone');
  const [codNote, setCodNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: order.name, email: order.email, phone: order.phone,
    address: order.address, city: order.city, province: order.province,
    postalCode: order.postalCode, note: order.note,
    shipping: String(order.shipping), discount: String(order.discount) });
  const initialLines = (): Line[] => order.items.map((i) => ({
    itemId: i.id, productId: i.productId || '', variantId: '',
    title: i.title, variant: i.variant, price: i.price, quantity: i.quantity }));
  const [lines, setLinesState] = useState<Line[]>(initialLines);
  // Same-tick double-tap: busy is state, so a ref lock taken before any
  // confirm is the only thing that stops a second COD record / save.
  const lockRef = useRef(false);
  const latestRef = useRef({ form, lines, codNote });
  latestRef.current = { form, lines, codNote };
  // Line edits clear a stale result too, like field edits already did.
  const setLines = (next: Line[]) => { setResult(null); setLinesState(next); };
  const set = (k: string) => (e: any) => { setResult(null); setFieldErr(f=>({...f,[k]:''})); setForm(f => ({ ...f, [k]: e.target.value })); };
  const editDirty = JSON.stringify(form) !== JSON.stringify({ name: order.name, email: order.email, phone: order.phone,
    address: order.address, city: order.city, province: order.province, postalCode: order.postalCode,
    note: order.note, shipping: String(order.shipping), discount: String(order.discount) })
    || lines.some((l, i) => !order.items[i] || l.quantity !== order.items[i].quantity || !l.itemId);

  useUnsavedGuard((editing && editDirty) || !!codNote.trim(), 'order edits');
  const isCod = (order.paymentMethod || 'cod') === 'cod';
  const needsCod = isCod && ['pending', 'confirmed'].includes(order.status);
  const waLink = needsCod ? whatsappChatLink(order.phone, codConfirmMessage({
    storeName, name: order.name, number: order.number, total: order.total,
    currency: order.currency, items: order.items })) : null;

  const totals = useMemo(() => recomputeOrderTotals({
    lines: lines.filter((l) => l.quantity > 0),
    discount: Number(form.discount) || 0, shipping: Number(form.shipping) || 0,
    taxRate: order.taxRate, taxInclusive: order.taxInclusive,
  }), [lines, form.discount, form.shipping, order.taxRate, order.taxInclusive]);

  async function act(action: string, extra: Record<string, unknown>, okMsg: string, zone: 'cod'|'edit' = 'edit', preLocked = false) {
    if (!preLocked) { if (lockRef.current) return false; lockRef.current = true; }
    setBusy(action); setResult(null);
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, orderId: order.id, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) { setResult({zone, text: humanError({status: r.status, server: d.error, action: 'Order update', dataSafe: 'Nothing was changed.'})}); return false; }
      setResult({zone, text: okMsg, ok: true}); router.refresh(); return true;
    } catch { setResult({zone, text: NETWORK_ERROR('Order update') + ' Nothing was changed.'}); return false; }
    finally { setBusy(''); lockRef.current = false; }
  }

  const outcomeBtn = (outcome: string, label: string, cls = 'btn secondary small') => (
    <button key={outcome} className={cls} style={{ minHeight: 44 }} disabled={!!busy}
      onClick={async () => {
        if (lockRef.current) return; lockRef.current = true;
        const sentNote = codNote;
        if ((outcome === 'refused' || outcome === 'wrong-number') && !(await confirm({
          title: `Record “${label}”?`, danger: true,
          description: 'This marks the order as do-not-dispatch until you have spoken to the customer. The order itself is not cancelled.',
          confirmLabel: 'Record it', cancelLabel: 'Not yet',
        }))) { lockRef.current = false; return; }
        void act('cod-confirm', { outcome, channel, note: sentNote },
        outcome === 'confirmed' ? 'COD confirmed.' : `Recorded: ${label}.`, 'cod', true)
        .then((ok) => { if (ok && latestRef.current.codNote === sentNote) setCodNote(''); }); }}>
      {label}</button>
  );

  const zoneResult = (zone: 'cod'|'edit') => result?.zone === zone
    ? <div className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'} style={{ marginTop: 10 }}>{result.text}</div> : null;
  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Fulfilment</h3>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <a className="btn secondary small" style={{ minHeight: 44 }} target="_blank" rel="noreferrer"
          href={`/dashboard/${slug}/orders/${order.id}/packing-slip`}>Packing slip</a>
        <a className="btn secondary small" style={{ minHeight: 44 }} target="_blank" rel="noreferrer"
          href={`/dashboard/${slug}/orders/${order.id}/invoice`}>
          {order.status === 'draft' ? 'Draft invoice' : 'Invoice'}</a>
        {canEdit && !editBlock && !editing &&
          <button className="btn secondary small" style={{ minHeight: 44 }} onClick={() => setEditing(true)}>
            {order.status === 'draft' ? 'Edit draft' : 'Edit order'}</button>}
      </div>
      {editBlock && order.status !== 'draft' &&
        <p className="muted" style={{ fontSize: 13 }}>{editBlock}</p>}

      {isCod && (
        <div id="cod-confirmation" style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, scrollMarginTop: 90 }}>
          <b>Cash on delivery</b>{' '}
          <span className="muted" style={{ fontSize: 13 }}>
            {cod.confirmed
              ? `Confirmed${cod.lastAt ? ` · last contact ${new Date(cod.lastAt).toLocaleString()}` : ''}`
              : cod.attempts
                ? `${cod.attempts} attempt${cod.attempts === 1 ? '' : 's'} · last: ${cod.lastOutcome || '—'}${cod.lastAt ? ` ${new Date(cod.lastAt).toLocaleString()}` : ''}`
                : 'Not confirmed yet — call or WhatsApp the customer before dispatch.'}
          </span>
          {needsCod && <>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {order.phone && <a className="btn secondary small" style={{ minHeight: 44 }} href={`tel:${order.phone}`} onClick={() => setChannel('phone')}>Call {order.phone}</a>}
              {waLink
                ? <a className="btn secondary small" style={{ minHeight: 44 }} target="_blank" rel="noreferrer" href={waLink} onClick={() => setChannel('whatsapp')}>WhatsApp confirmation</a>
                : <span className="muted" style={{ fontSize: 13 }}>No usable phone for WhatsApp.</span>}
              <CustomSelect className="input" style={{ width: 'auto', minHeight: 44 }} value={channel}
                aria-label="Confirmation channel" onChange={(e: any) => setChannel(e.target.value)}>
                <option value="phone">By phone</option>
                <option value="whatsapp">By WhatsApp</option>
                <option value="other">Other</option>
              </CustomSelect>
            </div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <input className="input" style={{ flex: '1 1 200px', minHeight: 44 }} value={codNote}
                aria-label="Confirmation note" placeholder="Note (optional)"
                onChange={(e) => { setResult(r => r?.zone === 'cod' ? null : r); setCodNote(e.target.value); }} />
              {outcomeBtn('confirmed', 'Customer confirmed', 'btn small')}
              {outcomeBtn('no-answer', 'No answer')}
              {outcomeBtn('refused', 'Refused')}
              {outcomeBtn('wrong-number', 'Wrong number')}
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
              Recording an outcome does not confirm or cancel the order itself — use Next step above for that.
              “Refused / wrong number” = do not dispatch until you have spoken to the customer.</p>
            {zoneResult('cod')}
          </>}
        </div>
      )}

      {!editing && zoneResult('edit')}
      {editing && (
        <form style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, marginTop: 12 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (lines.some((l) => !l.itemId && !l.productId)) { setResult({zone:'edit',text:'Choose a product for the new line, or set its quantity to 0 to drop it.'}); return; }
            if (lines.some((l) => !l.itemId && l.productId && (() => { const p = products.find((x) => x.id === l.productId); return p && p.variants.length > 1 && !l.variantId; })())) { setResult({zone:'edit',text:'Choose a variant for the new product — the price depends on it.'}); return; }
            if (!lines.some((l) => l.quantity > 0)) { setResult({zone:'edit',text:'An order needs at least one item. Set a quantity above 0, or cancel the order instead.'}); return; }
            const neg = (['shipping','discount'] as const).filter(k => (Number(form[k]) || 0) < 0);
            if (neg.length) { setFieldErr(Object.fromEntries(neg.map(k => [k, 'Cannot be below zero.']))); document.getElementById('ful-'+neg[0])?.focus(); return; }
            const items = lines.map((l) => l.itemId
              ? { itemId: l.itemId, quantity: l.quantity }
              : { productId: l.productId, variantId: l.variantId || null, quantity: l.quantity });
            const sentSnap = JSON.stringify({ form, lines });
            if (await act('order-edit', { ...form,
              shipping: Number(form.shipping) || 0, discount: Number(form.discount) || 0, items },
              'Order updated.')) {
              // Typing during the save must not be closed over / eaten.
              if (JSON.stringify({ form: latestRef.current.form, lines: latestRef.current.lines }) === sentSnap) setEditing(false);
              else setResult({ zone: 'edit', ok: true, text: 'Order updated. Newer edits are not saved yet.' });
            }
          }}>
          <b>{order.status === 'draft' ? 'Edit draft order' : 'Edit order'}</b>
          <p className="muted" style={{ fontSize: 13 }}>
            {order.status === 'draft'
              ? 'Draft: no stock is taken until you convert it.'
              : 'Stock adjusts by the quantity change; totals and tax recompute from the rate on this order.'}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(180px,100%),1fr))', gap: 8 }}>
            {([['name', 'Customer name'], ['email', 'Email'], ['phone', 'Phone'],
               ['address', 'Address'], ['city', 'City'], ['province', 'Province'],
               ['postalCode', 'Postal code'], ['note', 'Order note']] as const).map(([k, label]) => (
              <label key={k} style={{ fontSize: 13 }}>{label}
                <input className="input" style={{ minHeight: 44 }} value={form[k]} onChange={set(k)} /></label>
            ))}
            {([['shipping', `Shipping (${order.currency})`], ['discount', `Manual discount (${order.currency})`]] as const).map(([k, label]) => (
              <label key={k} style={{ fontSize: 13 }}>{label}
                <input id={'ful-'+k} className="input" type="number" step="any" style={{ minHeight: 44 }} value={form[k]} onChange={set(k)}
                  aria-invalid={!!fieldErr[k]} aria-describedby={fieldErr[k] ? 'ful-'+k+'-err' : undefined} />
                {fieldErr[k] && <span id={'ful-'+k+'-err'} role="alert" style={{ display: 'block', marginTop: 6, color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr[k]}</span>}
              </label>
            ))}
          </div>
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {lines.map((l, idx) => (
              <div key={idx} className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {l.itemId
                  ? <span style={{ flex: '1 1 200px' }}>{l.title}{l.variant ? ` (${l.variant})` : ''}
                      <span className="muted"> · {money(l.price, order.currency)}</span></span>
                  : <>
                      <CustomSelect className="input" style={{ flex: '1 1 200px' }} value={l.productId}
                        aria-label="Product"
                        onChange={(e: any) => {
                          const p = products.find((x) => x.id === e.target.value);
                          const next = [...lines];
                          next[idx] = { ...l, productId: e.target.value, variantId: '',
                            title: p?.title || '', variant: '', price: p?.price || 0 };
                          setLines(next);
                        }}>
                        <option value="">Choose product…</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                      </CustomSelect>
                      {(() => {
                        const p = products.find((x) => x.id === l.productId);
                        return p && p.variants.length > 1 ? (
                          <CustomSelect className="input" style={{ width: 'auto' }} value={l.variantId}
                            aria-label="Variant"
                            onChange={(e: any) => {
                              const v = p.variants.find((x) => x.id === e.target.value);
                              const next = [...lines];
                              next[idx] = { ...l, variantId: e.target.value,
                                variant: v?.title || '', price: v?.price ?? p.price };
                              setLines(next);
                            }}>
                            <option value="">Variant…</option>
                            {p.variants.map((v) => <option key={v.id} value={v.id}>{v.title} · {money(v.price, order.currency)}</option>)}
                          </CustomSelect>) : null;
                      })()}
                    </>}
                <label style={{ fontSize: 13 }}>Qty
                  <input className="input" type="number" min="0" max="999" style={{ width: 80, minHeight: 44 }}
                    value={l.quantity || ''} aria-label={`Quantity ${l.title || 'new product'}`}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...l, quantity: Math.max(0, Math.min(999, Math.floor(Number(e.target.value) || 0))) };
                      setLines(next);
                    }} /></label>
                <span className="muted" style={{ fontSize: 13 }}>0 removes</span>
              </div>
            ))}
          </div>
          <button type="button" className="btn secondary small" style={{ marginTop: 8, minHeight: 44 }}
            onClick={() => setLines([...lines, { productId: '', variantId: '', title: '', variant: '', price: 0, quantity: 1 }])}>
            Add product</button>
          <p style={{ marginTop: 12 }}>
            Subtotal {money(totals.subtotal, order.currency)} · Discount -{money(totals.discount, order.currency)}
            {' '}· Shipping {money(totals.shipping, order.currency)} · Tax {money(totals.tax, order.currency)}
            {' '}· <b>New total {money(totals.total, order.currency)}</b>
            <span className="muted"> (was {money(order.total, order.currency)})</span></p>
          {zoneResult('edit')}
          <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn small" style={{ minHeight: 44 }} disabled={!!busy} type="submit">
              {busy === 'order-edit' ? 'Saving…' : 'Save changes'}</button>
            <button className="btn secondary small" style={{ minHeight: 44 }} type="button" disabled={!!busy} onClick={async () => {
              if (lockRef.current) return; lockRef.current = true;
              try {
              if (editDirty && !(await confirm({ title: 'Throw away these edits?', danger: true,
                description: 'Nothing has been saved yet — your changes to this order will be lost.',
                confirmLabel: 'Throw away', cancelLabel: 'Keep editing' }))) return;
              // "Throw away" must mean it: reset, or the discarded edits
              // reappeared on the next Edit with an Unsaved badge.
              setForm({ name: order.name, email: order.email, phone: order.phone,
                address: order.address, city: order.city, province: order.province,
                postalCode: order.postalCode, note: order.note,
                shipping: String(order.shipping), discount: String(order.discount) });
              setLinesState(initialLines()); setFieldErr({}); setEditing(false);
              } finally { lockRef.current = false; }
            }}>Cancel</button>
            {editDirty && <SaveStatus dirty busy={busy === 'order-edit'} />}
          </div>
        </form>
      )}
    </div>
  );
}
