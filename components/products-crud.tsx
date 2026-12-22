'use client';
import CustomSelect from './custom-select';
// Dedicated products CRUD (complete100 #029). Replaces the generic Crud on the
// products page: the generic form could not assign a collection (no
// value/label selects), had no search/filter/sort, no validation, no duplicate
// or quick status toggle. All writes go to the real DB via the existing
// /api/dashboard/[slug]/products[/id] routes (plan-limit + store-scope enforced server-side).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ProductImageField } from '@/components/product-image-field';
import './products-page.css'; // r1-023 light white-glass products polish
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from '@/components/modal-drawer';
import { toast } from '@/components/toast';
import {
  ProductLike, ProductForm, emptyProductForm, productToForm, validateProductForm,
  productPayload, productStats, filterProducts, formatVariants, LOW_STOCK,
} from '@/lib/products';

type Collection = { id: string; title: string };
const money = (n: number) => `Rs ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export function ProductsCrud({ slug, items, collections }: { slug: string; items: ProductLike[]; collections: Collection[] }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [form, setForm] = useState<ProductForm>(emptyProductForm());
  const [editing, setEditing] = useState<ProductLike | null>(null);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState({ q: '', status: 'all', collectionId: 'all', stock: 'all', sort: 'newest' });
  const stats = useMemo(() => productStats(items), [items]);
  const visible = useMemo(() => filterProducts(items, filter), [items, filter]);
  const set = (k: keyof ProductForm, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const formRef = useRef<HTMLFormElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  // Snapshot of the form as opened, so Cancel / switching rows can warn
  // instead of silently discarding typed edits.
  const snapshotRef = useRef('');
  const dirty = show && JSON.stringify(form) !== snapshotRef.current;
  // The form renders above the table, so Edit/Add clicked from a lower row
  // opened it off-screen and looked like nothing happened. Bring it into
  // view and put the cursor in Title (instant jump if reduced motion).
  useEffect(() => {
    if (!show) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    formRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    titleRef.current?.focus({ preventScroll: true });
  }, [show, editing?.id]);

  async function discardOk() {
    if (!dirty) return true;
    return confirmDialog({
      title: 'Discard unsaved changes?',
      description: editing
        ? `Your edits to “${editing.title}” have not been saved yet.`
        : 'This new product has not been saved yet.',
      confirmLabel: 'Discard changes', danger: true,
    });
  }
  async function open(item?: ProductLike) {
    if (busy === 'save') return; // a save finishing would close the new form
    if (!(await discardOk())) return;
    const next = item ? productToForm(item) : emptyProductForm();
    snapshotRef.current = JSON.stringify(next);
    setForm(next);
    setEditing(item || null); setShow(true); setErr(''); setMsg('');
  }
  async function closeForm() {
    if (busy === 'save') return;
    if (await discardOk()) setShow(false);
  }
  async function call(url: string, method: string, body?: any) {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
    return d;
  }
  async function save(e: any) {
    e.preventDefault(); setErr('');
    const problem = validateProductForm(form);
    if (problem) { setErr(problem); return; }
    setBusy('save');
    try {
      const payload = productPayload(form);
      if (editing) await call(`/api/dashboard/${slug}/products/${editing.id}`, 'PATCH', payload);
      else await call(`/api/dashboard/${slug}/products`, 'POST', payload);
      const done = editing ? `“${payload.title}” updated.` : `“${payload.title}” added.`;
      setShow(false); setMsg(done); toast.success(done);
      router.refresh();
    } catch (ex: any) { setErr(ex.message); toast.error(ex.message); } finally { setBusy(''); }
  }
  async function act(key: string, fn: () => Promise<void>, done: string) {
    setBusy(key); setErr(''); setMsg('');
    // Toast as well as the inline message: row actions happen far below the
    // inline banner, so without it success/failure was off-screen.
    try { await fn(); setMsg(done); toast.success(done); router.refresh(); }
    catch (ex: any) { setErr(ex.message); toast.error(ex.message); } finally { setBusy(''); }
  }
  const duplicate = (p: ProductLike) => act(`dup-${p.id}`, async () => {
    const f = productToForm(p);
    await call(`/api/dashboard/${slug}/products`, 'POST', productPayload({
      ...f, title: `${p.title} copy`.slice(0, 200), status: 'draft',
      sku: p.sku ? `${p.sku}-COPY` : '', variants: formatVariants(p.variants),
    }));
  }, `“${p.title}” duplicated as a draft.`);
  const toggle = (p: ProductLike) => act(`tog-${p.id}`, async () => {
    await call(`/api/dashboard/${slug}/products/${p.id}`, 'PATCH', { status: p.status === 'active' ? 'draft' : 'active' });
  }, `“${p.title}” is now ${p.status === 'active' ? 'a draft (hidden from storefront)' : 'active'}.`);
  const del = async (p: ProductLike) => {
    // Glass confirm (ModalProvider in app/layout.tsx) instead of native
    // window.confirm; busy locks row buttons so a double-click can't queue
    // a second dialog behind the first.
    setBusy(`del-${p.id}`);
    const ok = await confirmDialog({
      title: `Delete “${p.title}”?`,
      description: 'Its variants and reviews are removed too. Past orders keep their line items. This cannot be undone.',
      confirmLabel: 'Delete product', danger: true,
    });
    if (!ok) { setBusy(''); return; }
    act(`del-${p.id}`, async () => { await call(`/api/dashboard/${slug}/products/${p.id}`, 'DELETE'); }, `“${p.title}” deleted.`);
  };

  const filtered = filter.q || filter.status!=='all' || filter.collectionId!=='all' || filter.stock!=='all';
  return <div className="sv-products">
    <div className="row sv-stats" style={{ margin: '14px 0' }}>
      {[`${stats.total} products`, `${stats.active} active`, `${stats.draft} draft`, `${stats.featured} featured`,
        `${stats.lowStock} low stock (≤${LOW_STOCK})`, `${stats.outOfStock} out of stock`,
        `Inventory value ${money(stats.inventoryValue)}`].map((s) => <span key={s} className="pill">{s}</span>)}
    </div>
    {msg && <div className="success" role="status" aria-live="polite">{msg}</div>}
    {err && !show && <div className="error">{err}</div>}

    <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      <div className="form-grid">
        <div><label>Search title / SKU / slug / collection</label>
          <input className="input" placeholder="Search products…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} /></div>
        <div><label>Status</label><CustomSelect className="input" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="draft">Draft</option></CustomSelect></div>
        <div><label>Collection</label><CustomSelect className="input" value={filter.collectionId} onChange={(e) => setFilter({ ...filter, collectionId: e.target.value })}>
          <option value="all">All collections</option><option value="none">No collection</option>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</CustomSelect></div>
        <div><label>Stock</label><CustomSelect className="input" value={filter.stock} onChange={(e) => setFilter({ ...filter, stock: e.target.value })}>
          <option value="all">Any stock</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></CustomSelect></div>
        <div><label>Sort</label><CustomSelect className="input" value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value })}>
          <option value="newest">Newest first</option><option value="title">Title A–Z</option>
          <option value="price-asc">Price low → high</option><option value="price-desc">Price high → low</option>
          <option value="stock-asc">Stock low → high</option><option value="stock-desc">Stock high → low</option></CustomSelect></div>
      </div>
    </div>

    <div className="row between" style={{ margin: '18px 0' }}>
      <span className="muted">Showing {visible.length} of {items.length}{filtered ? <> · <button type="button" className="btn secondary small" onClick={() => setFilter({ q:'', status:'all', collectionId:'all', stock:'all', sort:filter.sort })}>Clear filters</button></> : null}</span>
      <button className="btn" onClick={() => open()}>Add product</button>
    </div>

    {show && <form ref={formRef} className="card" onSubmit={save} style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>{editing ? `Edit “${editing.title}”` : 'New product'}
        {dirty && <span className="pill" style={{ marginLeft: 10, background: '#fef3c7', color: '#92400e', verticalAlign: 'middle' }}>Unsaved changes</span>}</h3>
      {err && <div className="error">{err}</div>}
      <div className="form-grid">
        <div><label>Title *</label><input ref={titleRef} className="input" required maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Classic Cotton Hoodie" /></div>
        <div><label>Collection</label><CustomSelect className="input" value={form.collectionId} onChange={(e) => set('collectionId', e.target.value)}>
          <option value="">No collection</option>{collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</CustomSelect>
          {collections.length === 0 && <p className="muted" style={{ fontSize: 12 }}>No collections yet — create one under Collections first.</p>}</div>
        <div><label>Price (Rs) *</label><input className="input" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => set('price', e.target.value)} /></div>
        <div><label>Compare-at price (Rs, optional)</label><input className="input" type="number" min="0" step="0.01" value={form.compareAt} onChange={(e) => set('compareAt', e.target.value)} placeholder="Higher original price" /></div>
        <div><label>Stock *</label><input className="input" type="number" min="0" step="1" required value={form.stock} onChange={(e) => set('stock', e.target.value)} /></div>
        <div><label>SKU</label><input className="input" value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="e.g. HOODIE-BLK-M" /></div>
        <div><label>Status</label><CustomSelect className="input" value={form.status} onChange={(e) => set('status', e.target.value)}>
          <option value="active">Active (visible in store)</option><option value="draft">Draft (hidden)</option></CustomSelect></div>
        <div><label>Featured</label><input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} style={{ width: 20, height: 20 }} /></div>
        <div style={{ gridColumn: '1/-1' }}><ProductImageField slug={slug} value={form.image} onChange={(v) => set('image', v)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Description</label><textarea className="input" rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Variants (Title | Price | Stock | SKU, one per line — leave empty for a single default variant)</label>
          <textarea className="input" rows={4} value={form.variants} onChange={(e) => set('variants', e.target.value)} placeholder={'Small | 1499 | 20 | SKU-S\nLarge | 1699 | 12 | SKU-L'} /></div>
      </div>
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Add product'}</button>
        <button type="button" className="btn secondary" disabled={busy === 'save'} onClick={closeForm}>Cancel</button>
      </div>
    </form>}

    <div className="card sv-table-wrap" style={{ padding: 8 }}>
      {visible.length === 0 ? <EmptyState compact bare kind="products" filtered={items.length > 0} action={items.length ? undefined : { label: 'Add product', onClick: () => open() }} /> :
      <table><thead><tr><th>Image</th><th>Title</th><th>Collection</th><th>Price</th><th>Stock</th><th>Variants</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{visible.map((p, i) => <tr key={p.id} style={{ ['--sv-i' as any]: i }}>
          <td>{p.image ? <img src={p.image} alt="" loading="lazy" decoding="async" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 10 }} /> : '—'}</td>
          <td><b>{p.title}</b>{p.featured ? ' ★' : ''}<br /><span className="muted" style={{ fontSize: 12 }}>{p.sku || p.slug || ''}</span></td>
          <td>{p.collection?.title || '—'}</td>
          <td>{money(p.price)}{p.compareAt ? <><br /><s className="muted">{money(p.compareAt)}</s></> : null}</td>
          <td>{p.stock <= 0 ? <span className="pill" style={{ background: '#fee2e2', color: '#b91c1c' }}>Out of stock</span>
            : p.stock <= LOW_STOCK ? <span className="pill" style={{ background: '#fef3c7', color: '#92400e' }}>{p.stock} low</span> : p.stock}</td>
          <td>{p.variants?.length || 0}</td>
          <td><span className="pill" data-status={p.status}>{p.status}</span></td>
          <td><div className="row">
            <button className="btn secondary small" onClick={() => open(p)}>Edit</button>
            <button className="btn secondary small" disabled={!!busy} onClick={() => toggle(p)}>{p.status === 'active' ? 'Draft' : 'Activate'}</button>
            <button className="btn secondary small" disabled={!!busy} onClick={() => duplicate(p)}>Duplicate</button>
            <button className="btn danger small" disabled={!!busy} onClick={() => del(p)}>Delete</button>
          </div></td></tr>)}</tbody></table>}
    </div>
  </div>;
}
