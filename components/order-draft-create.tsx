'use client';
// Draft order create (parity), on the existing Orders page. Prices are
// recomputed server-side; stock is only taken on convert (order page).
import { useMemo, useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { toast } from './toast';
import { money } from '@/lib/utils';
import { PhoneInput } from './country-select';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
import { blockEnterSubmit } from '@/lib/shopper-enter'; // dec30-next109 Enter city/name par draft bana deta tha

export type DraftProduct = {
  id: string; title: string; price: number; stock: number;
  variants: { id: string; title: string; price: number; stock: number }[];
};
type Line = { productId: string; variantId: string; quantity: number; qtyText?: string };

export default function OrderDraftCreate({ slug, products: rawProducts, currency }: {
  slug: string; products: DraftProduct[]; currency: string;
}) {
  // Corrupt rows (null, object title, text price/stock, variants not a
  // list) crashed the Orders page when the form opened (next71).
  const fin = (v: any) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
  // Same product/variant id twice listed a ghost twin in the picker
  // with its own price (next89) — first per id wins.
  const seenP = new Set<string>();
  const products: DraftProduct[] = (Array.isArray(rawProducts) ? rawProducts : [])
    .filter((x: any) => x && typeof x === 'object' && typeof x.id === 'string' && x.id && typeof x.title === 'string' && x.title && !seenP.has(x.id) && !!seenP.add(x.id))
    .map((x: any) => { const seenV = new Set<string>();
      return { id: x.id, title: x.title, price: fin(x.price), stock: Math.floor(fin(x.stock)),
      variants: (Array.isArray(x.variants) ? x.variants : [])
        .filter((v: any) => v && typeof v === 'object' && typeof v.id === 'string' && v.id && typeof v.title === 'string' && !seenV.has(v.id) && !!seenV.add(v.id))
        .map((v: any) => ({ id: v.id, title: v.title, price: fin(v.price), stock: Math.floor(fin(v.stock)) })) }; });
  const router = useRouter();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(''); // server error, above Create row
  const [msg, setMsg] = useState('');
  const lockRef = useRef(false);
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({});
  const fe = (k: string) => fieldErr[k]
    ? <p id={`draft-${k}-err`} role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650}}>{fieldErr[k]}</p> : null;
  const [form, setForm] = useState({ name: '', email: '', phone: '', city: '', address: '',
    shipping: '0', discount: '0', note: '', tags: '' });
  const [lines, setLines] = useState<Line[]>([{ productId: '', variantId: '', quantity: 1 }]);
  const set = (k: string) => (e: any) => { setErr(''); setMsg(''); setFieldErr(f => ({ ...f, [k]: '' })); setForm(f => ({ ...f, [k]: e.target.value })); };
  const latestRef = useRef({ form, lines }); latestRef.current = { form, lines };
  const dirty = Object.values(form).some((v) => v && v !== '0') || lines.some((l) => l.productId || l.quantity !== 1) || lines.length > 1;
  useUnsavedGuard(open && dirty, 'draft order changes');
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
    e.preventDefault(); if (lockRef.current) return;
    const items = lines.filter((l) => l.productId)
      .map((l) => ({ productId: l.productId, variantId: l.variantId || null, quantity: l.quantity }));
    // Field/section-near errors: one banner at the form top left the
    // seller hunting which of name/email/products/discount was wrong,
    // and browser bubbles pre-empted name/email (form is noValidate).
    const bad: Record<string,string> = {};
    if (!form.name.trim()) bad.name = 'Customer name is required.';
    if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()))
      bad.email = 'That email looks incomplete — check it, or clear it.';
    if (!items.length) bad.items = 'Add at least one product.';
    const noVariant = lines.find((l) => { const p = products.find((x) => x.id === l.productId); return p && p.variants.length > 1 && !l.variantId; });
    if (noVariant) bad.items = 'Choose a variant for every product that has variants — the price depends on it.';
    if (lines.some((l) => l.productId && l.quantity < 1)) bad.items = 'Every product needs a quantity of at least 1.';
    if ((Number(form.shipping) || 0) < 0) bad.shipping = 'Shipping cannot be below zero.';
    if ((Number(form.discount) || 0) < 0) bad.discount = 'Discount cannot be below zero.';
    if ((Number(form.discount) || 0) > subtotal)
      bad.discount = `Discount is more than the products total (${money(subtotal, currency)}). Lower the discount.`;
    setFieldErr(bad);
    if (Object.keys(bad).length) {
      const first = bad.name ? 'draft-name' : bad.email ? 'draft-email'
        : bad.shipping ? 'draft-shipping' : bad.discount ? 'draft-discount' : null;
      if (first) document.getElementById(first)?.focus();
      else document.getElementById('draft-items-err')?.scrollIntoView({ block: 'center' });
      return;
    }
    lockRef.current = true; const sentSnap = JSON.stringify({ form, lines });
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'draft-create', ...form,
          shipping: Number(form.shipping) || 0, discount: Number(form.discount) || 0, items }),
      });
      const d = await r.json().catch(() => ({}));
      // ok:'false' + a data echo toasted "created" and navigated to a
      // ghost draft; object number printed [object Object] (next71).
      if (!r.ok || d?.ok !== true || typeof d?.data?.id !== 'string' || !d.data.id) {
        setErr(r.ok ? 'Draft creation could not be confirmed — check the orders list before creating again, so you do not get two drafts. Your typing is kept.'
          : humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Create draft',dataSafe:'No draft was created.'})); return; }
      const num = typeof d.data.number === 'string' || typeof d.data.number === 'number' ? d.data.number : '';
      toast.success(`Draft ${num} created.`);
      // Edits typed during the create belong to a next draft — do not
      // navigate away and eat them.
      if (JSON.stringify({ form: latestRef.current.form, lines: latestRef.current.lines }) !== sentSnap) {
        setMsg(`Draft ${num} created. Newer edits are not saved yet — Create again makes another draft.`);
        return;
      }
      setOpen(false);
      router.push(`/dashboard/${slug}/orders/${d.data.id}`);
    } catch { setErr('Could not reach the server. Try again.'); }
    finally { setBusy(false); lockRef.current = false; }
  }

  if (!open) return <button className="btn" style={{ minHeight: 44 }} onClick={() => setOpen(true)}>Create draft order</button>;
  return (
    <form className="card" onSubmit={save} onKeyDown={blockEnterSubmit} noValidate style={{ marginTop: 16, width: 'min(760px,92vw)' }}>
      <h3 style={{ marginTop: 0 }}>Draft order</h3>
      <p className="muted" style={{ fontSize: 13 }}>No stock is taken and it does not count as revenue until you convert it on the order page.</p>
      <div className="form-grid">
        <div><label htmlFor="draft-name">Customer name</label><input id="draft-name" className="input" autoComplete="off" value={form.name} onChange={set('name')}
          aria-invalid={!!fieldErr.name} aria-describedby={fieldErr.name ? 'draft-name-err' : undefined} />{fe('name')}</div>
        <div><label htmlFor="draft-email">Email (optional)</label><input id="draft-email" className="input" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={form.email} onChange={set('email')}
          aria-invalid={!!fieldErr.email} aria-describedby={fieldErr.email ? 'draft-email-err' : undefined} />{fe('email')}</div>
        <div><label htmlFor="draft-phone">Phone</label><PhoneInput autoComplete="off" id="draft-phone" value={form.phone} onChange={(v) => setForm((f: any) => ({ ...f, phone: v }))} /></div>
        <div><label htmlFor="draft-city">City</label><input id="draft-city" className="input" autoComplete="off" value={form.city} onChange={set('city')} /></div>
        <div style={{ gridColumn: '1/-1' }}><label htmlFor="draft-address">Address</label><input id="draft-address" className="input" autoComplete="off" value={form.address} onChange={set('address')} /></div>
      </div>
      <h4 style={{ marginBottom: 8 }}>Products</h4>{fe('items')}
      {products.length === 0 && <p className="muted" role="status">No published products yet — publish a product first, then it can go on a draft order.</p>}
      {lines.map((l, i) => {
        const p = products.find((x) => x.id === l.productId);
        return (
          <div key={i} className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <CustomSelect className="input" style={{ flex: '1 1 220px', minWidth: 0, minHeight: 44 }} value={l.productId} aria-label="Product"
              onChange={(e: any) => { setFieldErr(f => ({ ...f, items: '' })); setLines(ls => ls.map((x, j) => j === i ? { ...x, productId: e.target.value, variantId: '' } : x)); }}>
              <option value="">Choose product…</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.title} — {money(x.price, currency)} ({x.stock} in stock)</option>)}
            </CustomSelect>
            {p && p.variants.length > 1 && (
              <CustomSelect className="input" style={{ flex: '1 1 180px', minWidth: 0, minHeight: 44 }} value={l.variantId} aria-label="Variant"
                onChange={(e: any) => setLines(ls => ls.map((x, j) => j === i ? { ...x, variantId: e.target.value } : x))}>
                <option value="">Choose variant…</option>
                {p.variants.map((v) => <option key={v.id} value={v.id}>{v.title} — {money(v.price, currency)}</option>)}
              </CustomSelect>
            )}
            <input className="input" type="text" inputMode="numeric" style={{ width: 90, minHeight: 44 }} aria-label="Quantity"
              value={l.qtyText ?? (l.quantity || '')}
              aria-invalid={l.qtyText !== undefined && l.qtyText !== '' && !/^\d+$/.test(l.qtyText.trim())}
              onChange={(e) => { setErr('');
                // Stripping non-digits turned typed 1.5 into 15 (next89):
                // keep the raw text, commit only whole numbers.
                const raw = e.target.value;
                const q = /^\d+$/.test(raw.trim()) ? Math.min(999, Number(raw.trim())) : 0;
                setLines(ls => ls.map((x, j) => j === i ? { ...x, quantity: q, qtyText: raw } : x)); }}
              onBlur={() => setLines(ls => ls.map((x, j) => j === i ? { ...x, qtyText: undefined } : x))} />
            {l.qtyText !== undefined && l.qtyText !== '' && !/^\d+$/.test(l.qtyText.trim()) &&
              <span role="alert" style={{ color: '#b91c1c', fontWeight: 650, fontSize: 12.5 }}>Whole numbers only.</span>}
            {p && l.quantity > p.stock && <span className="muted" style={{ fontSize: 12.5 }}>Only {p.stock} in stock — converting this draft may not be possible until you restock.</span>}
            {lines.length > 1 && <button type="button" className="btn secondary small" style={{ minHeight: 44 }}
              onClick={() => { setLines(ls => ls.filter((_, j) => j !== i));
                setTimeout(() => document.querySelector<HTMLButtonElement>('[data-draft-add]')?.focus(), 60); }}>Remove</button>}
          </div>
        );
      })}
      <button type="button" data-draft-add className="btn secondary small" style={{ minHeight: 44 }}
        onClick={() => { setLines(ls => [...ls, { productId: '', variantId: '', quantity: 1 }]);
          setTimeout(() => { const qs = document.querySelectorAll<HTMLInputElement>('input[aria-label="Quantity"]');
            qs[qs.length - 1]?.focus(); }, 60); }}>Add product</button>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <div><label htmlFor="draft-shipping">Shipping ({currency})</label><input id="draft-shipping" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} value={form.shipping} onChange={set('shipping')}
          aria-invalid={!!fieldErr.shipping} aria-describedby={fieldErr.shipping ? 'draft-shipping-err' : undefined} />{fe('shipping')}</div>
        <div><label htmlFor="draft-discount">Discount ({currency})</label><input id="draft-discount" className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} value={form.discount} onChange={set('discount')}
          aria-invalid={!!fieldErr.discount} aria-describedby={fieldErr.discount ? 'draft-discount-err' : undefined} />{fe('discount')}</div>
        <div><label htmlFor="draft-tags">Tags (comma separated)</label><input id="draft-tags" className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={form.tags} onChange={set('tags')} placeholder="wholesale, phone-order" /></div>
        <div><label htmlFor="draft-note">Note</label><input id="draft-note" className="input" value={form.note} onChange={set('note')} /></div>
      </div>
      {msg && <div className="success" role="status" style={{ marginTop: 14 }}>{msg}</div>}
      {err && <div className="error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {dirty && <SaveStatus dirty busy={busy} dirtyLabel="Unsaved draft" />}
        <button className="btn" style={{ minHeight: 44 }} disabled={busy || products.length === 0}>{busy ? 'Creating…' : `Create draft · ${money(estimate, currency)}`}</button>
        <button type="button" className="btn secondary" style={{ minHeight: 44 }} disabled={busy} onClick={async () => {
          if (lockRef.current) return; lockRef.current = true;
          try {
          if (dirty && !(await confirm({ title: 'Throw away this draft?', danger: true,
            description: 'Nothing has been saved yet — the customer and products you typed will be lost.',
            confirmLabel: 'Throw away', cancelLabel: 'Keep editing' }))) return;
          // Reset on throw-away, or reopening resurrected the draft.
          setForm({ name: '', email: '', phone: '', city: '', address: '',
            shipping: '0', discount: '0', note: '', tags: '' });
          setLines([{ productId: '', variantId: '', quantity: 1 }]);
          setErr(''); setMsg(''); setFieldErr({}); setOpen(false);
          } finally { lockRef.current = false; }
        }}>Cancel</button>
      </div>
    </form>
  );
}
