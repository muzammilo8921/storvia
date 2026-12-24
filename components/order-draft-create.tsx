'use client';
// Draft order create (parity), on the existing Orders page. Prices are
// recomputed server-side; stock is only taken on convert (order page).
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { toast } from './toast';
import { money } from '@/lib/utils';
import { PhoneInput } from './country-select';

export type DraftProduct = {
  id: string; title: string; price: number; stock: number;
  variants: { id: string; title: string; price: number; stock: number }[];
};
type Line = { productId: string; variantId: string; quantity: number };

export default function OrderDraftCreate({ slug, products, currency }: {
  slug: string; products: DraftProduct[]; currency: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', city: '', address: '',
    shipping: '0', discount: '0', note: '', tags: '' });
  const [lines, setLines] = useState<Line[]>([{ productId: '', variantId: '', quantity: 1 }]);
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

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
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'draft-create', ...form,
          shipping: Number(form.shipping) || 0, discount: Number(form.discount) || 0, items }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Could not create draft.'); return; }
      toast.success(`Draft ${d.data.number} created.`);
      setOpen(false);
      router.push(`/dashboard/${slug}/orders/${d.data.id}`);
    } catch { setErr('Could not reach the server. Try again.'); }
    finally { setBusy(false); }
  }

  if (!open) return <button className="btn" onClick={() => setOpen(true)}>Create draft order</button>;
  return (
    <form className="card" onSubmit={save} style={{ marginTop: 16, width: 'min(760px,92vw)' }}>
      <h3 style={{ marginTop: 0 }}>Draft order</h3>
      <p className="muted" style={{ fontSize: 13 }}>No stock is taken and it does not count as revenue until you convert it on the order page.</p>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="form-grid">
        <div><label>Customer name</label><input className="input" required value={form.name} onChange={set('name')} /></div>
        <div><label>Email (optional)</label><input className="input" type="email" value={form.email} onChange={set('email')} /></div>
        <div><label>Phone</label><PhoneInput value={form.phone} onChange={(v) => setForm((f: any) => ({ ...f, phone: v }))} /></div>
        <div><label>City</label><input className="input" value={form.city} onChange={set('city')} /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Address</label><input className="input" value={form.address} onChange={set('address')} /></div>
      </div>
      <h4 style={{ marginBottom: 8 }}>Products</h4>
      {lines.map((l, i) => {
        const p = products.find((x) => x.id === l.productId);
        return (
          <div key={i} className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <CustomSelect className="input" style={{ width: 260 }} value={l.productId} aria-label="Product"
              onChange={(e: any) => setLines(lines.map((x, j) => j === i ? { ...x, productId: e.target.value, variantId: '' } : x))}>
              <option value="">Choose product…</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.title} — {money(x.price, currency)} ({x.stock} in stock)</option>)}
            </CustomSelect>
            {p && p.variants.length > 1 && (
              <CustomSelect className="input" style={{ width: 200 }} value={l.variantId} aria-label="Variant"
                onChange={(e: any) => setLines(lines.map((x, j) => j === i ? { ...x, variantId: e.target.value } : x))}>
                <option value="">Choose variant…</option>
                {p.variants.map((v) => <option key={v.id} value={v.id}>{v.title} — {money(v.price, currency)}</option>)}
              </CustomSelect>
            )}
            <input className="input" type="number" min={1} max={999} style={{ width: 90 }} aria-label="Quantity"
              value={l.quantity}
              onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))} />
            {lines.length > 1 && <button type="button" className="btn secondary small"
              onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
          </div>
        );
      })}
      <button type="button" className="btn secondary small"
        onClick={() => setLines([...lines, { productId: '', variantId: '', quantity: 1 }])}>Add product</button>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <div><label>Shipping ({currency})</label><input className="input" type="number" min={0} value={form.shipping} onChange={set('shipping')} /></div>
        <div><label>Discount ({currency})</label><input className="input" type="number" min={0} value={form.discount} onChange={set('discount')} /></div>
        <div><label>Tags (comma separated)</label><input className="input" value={form.tags} onChange={set('tags')} placeholder="wholesale, phone-order" /></div>
        <div><label>Note</label><input className="input" value={form.note} onChange={set('note')} /></div>
      </div>
      <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : `Create draft · ${money(estimate, currency)}`}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
