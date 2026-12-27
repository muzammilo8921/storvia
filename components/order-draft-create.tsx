'use client';
// Draft order create (parity), on the existing Orders page. Prices are
// recomputed server-side; stock is only taken on convert (order page).
import { useMemo, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { toast } from './toast';
import { money } from '@/lib/utils';
import { PhoneInput } from './country-select';
import { useConfirm } from './modal-drawer';

export type DraftProduct = {
  id: string; title: string; price: number; stock: number;
  variants: { id: string; title: string; price: number; stock: number }[];
};
type Line = { productId: string; variantId: string; quantity: number };

export default function OrderDraftCreate({ slug, products, currency }: {
  slug: string; products: DraftProduct[]; currency: string;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', city: '', address: '',
    shipping: '0', discount: '0', note: '', tags: '' });
  const [lines, setLines] = useState<Line[]>([{ productId: '', variantId: '', quantity: 1 }]);
  const set = (k: string) => (e: any) => { setErr(''); setForm({ ...form, [k]: e.target.value }); };
  const dirty = Object.values(form).some((v) => v && v !== '0') || lines.some((l) => l.productId);
  const subtotal = lines.reduce((s, l) => { const p = products.find((x) => x.id === l.productId); const v = p?.variants.find((x) => x.id === l.variantId); return s + (p ? (v ? v.price : p.price) * l.quantity : 0); }, 0);

  const estimate = useMemo(() => {
    let sub = 0;
    for (const l of lines) {
      const p = products.find((x) => x.id === l.productId);
      if (!p) continue;
      const v = p.variants.find((x) => x.id === l.variantId);
      sub += (v ? v.price : p.price) * l.quantity;
    }
    return Math.max(0, sub - (Number(form.discount) || 0) + (Number(form.shipping) || 0));
  }, [lines, products, form.discount, form.shipping]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    const items = lines.filter((l) => l.productId)
      .map((l) => ({ productId: l.productId, variantId: l.variantId || null, quantity: l.quantity }));
    if (!items.length) { setErr('Add at least one product.'); return; }
    const noVariant = lines.find((l) => { const p = products.find((x) => x.id === l.productId); return p && p.variants.length > 1 && !l.variantId; });
    if (noVariant) { setErr('Choose a variant for every product that has variants — the price depends on it.'); return; }
    if (lines.some((l) => l.productId && l.quantity < 1)) { setErr('Every product needs a quantity of at least 1.'); return; }
    if ((Number(form.shipping) || 0) < 0 || (Number(form.discount) || 0) < 0) { setErr('Shipping and discount cannot be below zero.'); return; }
    if ((Number(form.discount) || 0) > subtotal) { setErr(`Discount is more than the products total (${money(subtotal, currency)}). Lower the discount.`); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'draft-create', ...form,
          shipping: Number(form.shipping) || 0, discount: Number(form.discount) || 0, items }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(humanError({status:r.status,server:d.error,action:'Create draft',dataSafe:'No draft was created.'})); return; }
      toast.success(`Draft ${d.data.number} created.`);
      setOpen(false);
      router.push(`/dashboard/${slug}/orders/${d.data.id}`);
    } catch { setErr('Could not reach the server. Try again.'); }
    finally { setBusy(false); }
  }

  if (!open) return <button className="btn" style={{ minHeight: 44 }} onClick={() => setOpen(true)}>Create draft order</button>;
  return (
    <form className="card" onSubmit={save} style={{ marginTop: 16, width: 'min(760px,92vw)' }}>
      <h3 style={{ marginTop: 0 }}>Draft order</h3>
      <p className="muted" style={{ fontSize: 13 }}>No stock is taken and it does not count as revenue until you convert it on the order page.</p>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="form-grid">
        <div><label htmlFor="draft-name">Customer name</label><input id="draft-name" className="input" required autoComplete="name" value={form.name} onChange={set('name')} /></div>
        <div><label htmlFor="draft-email">Email (optional)</label><input id="draft-email" className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} /></div>
        <div><label htmlFor="draft-phone">Phone</label><PhoneInput id="draft-phone" value={form.phone} onChange={(v) => setForm((f: any) => ({ ...f, phone: v }))} /></div>
        <div><label htmlFor="draft-city">City</label><input id="draft-city" className="input" autoComplete="address-level2" value={form.city} onChange={set('city')} /></div>
        <div style={{ gridColumn: '1/-1' }}><label htmlFor="draft-address">Address</label><input id="draft-address" className="input" autoComplete="street-address" value={form.address} onChange={set('address')} /></div>
      </div>
      <h4 style={{ marginBottom: 8 }}>Products</h4>
      {products.length === 0 && <p className="muted" role="status">No published products yet — publish a product first, then it can go on a draft order.</p>}
      {lines.map((l, i) => {
        const p = products.find((x) => x.id === l.productId);
        return (
          <div key={i} className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <CustomSelect className="input" style={{ flex: '1 1 220px', minWidth: 0, minHeight: 44 }} value={l.productId} aria-label="Product"
              onChange={(e: any) => setLines(lines.map((x, j) => j === i ? { ...x, productId: e.target.value, variantId: '' } : x))}>
              <option value="">Choose product…</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.title} — {money(x.price, currency)} ({x.stock} in stock)</option>)}
            </CustomSelect>
            {p && p.variants.length > 1 && (
              <CustomSelect className="input" style={{ flex: '1 1 180px', minWidth: 0, minHeight: 44 }} value={l.variantId} aria-label="Variant"
                onChange={(e: any) => setLines(lines.map((x, j) => j === i ? { ...x, variantId: e.target.value } : x))}>
                <option value="">Choose variant…</option>
                {p.variants.map((v) => <option key={v.id} value={v.id}>{v.title} — {money(v.price, currency)}</option>)}
              </CustomSelect>
            )}
            <input className="input" type="text" inputMode="numeric" style={{ width: 90, minHeight: 44 }} aria-label="Quantity"
              value={l.quantity || ''}
              onChange={(e) => { setErr(''); const q = Math.min(999, Math.floor(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)); setLines(lines.map((x, j) => j === i ? { ...x, quantity: q } : x)); }} />
            {p && l.quantity > p.stock && <span className="muted" style={{ fontSize: 12.5 }}>Only {p.stock} in stock — converting this draft may not be possible until you restock.</span>}
            {lines.length > 1 && <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
              onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
          </div>
        );
      })}
      <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
        onClick={() => setLines([...lines, { productId: '', variantId: '', quantity: 1 }])}>Add product</button>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <div><label htmlFor="draft-shipping">Shipping ({currency})</label><input id="draft-shipping" className="input" type="number" min={0} value={form.shipping} onChange={set('shipping')} /></div>
        <div><label htmlFor="draft-discount">Discount ({currency})</label><input id="draft-discount" className="input" type="number" min={0} value={form.discount} onChange={set('discount')} /></div>
        <div><label htmlFor="draft-tags">Tags (comma separated)</label><input id="draft-tags" className="input" value={form.tags} onChange={set('tags')} placeholder="wholesale, phone-order" /></div>
        <div><label htmlFor="draft-note">Note</label><input id="draft-note" className="input" value={form.note} onChange={set('note')} /></div>
      </div>
      <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
        <button className="btn" style={{ minHeight: 44 }} disabled={busy || products.length === 0}>{busy ? 'Creating…' : `Create draft · ${money(estimate, currency)}`}</button>
        <button type="button" className="btn secondary" style={{ minHeight: 44 }} disabled={busy} onClick={async () => {
          if (dirty && !(await confirm({ title: 'Throw away this draft?', danger: true,
            description: 'Nothing has been saved yet — the customer and products you typed will be lost.',
            confirmLabel: 'Throw away', cancelLabel: 'Keep editing' }))) return;
          setOpen(false);
        }}>Cancel</button>
      </div>
    </form>
  );
}
