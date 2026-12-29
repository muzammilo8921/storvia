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
import { ProductOptionsMediaEditor } from '@/components/product-options-media-editor';
import './products-page.css'; // r1-023 light white-glass products polish
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from '@/components/modal-drawer';
import { toast } from '@/components/toast';
import { PanelPagination } from '@/components/panel-pagination';
import {
  ProductLike, ProductForm, emptyProductForm, productToForm, validateProductForm,
  productPayload, productStats, filterProducts, formatVariants, LOW_STOCK, publishChecklist,
} from '@/lib/products';
import { sanitizeHtml } from '@/lib/sanitize';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { SaveStatus } from './save-status';
import { useUnsavedGuard } from './use-unsaved-guard';
const STATUS_WORD: Record<string,string> = { active:'Published', draft:'Draft (hidden)', archived:'Trash' };
const VIS_WORD: Record<string,string> = { visible:'Visible', unlisted:'Link only', hidden:'Hidden' };

import { money as moneyFmt } from '@/lib/utils';
import { currencySymbol } from '@/lib/countries';

type Collection = { id: string; title: string };

export function ProductsCrud({ slug, items, collections, currency = 'Rs' }: { slug: string; items: ProductLike[]; collections: Collection[]; currency?: string }) {
  const money = (n: number) => moneyFmt(n, currency);
  const cur = currencySymbol(currency);
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [form, setForm] = useState<ProductForm>(emptyProductForm());
  const [editing, setEditing] = useState<ProductLike | null>(null);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilterState] = useState({ q: '', status: 'all', collectionId: 'all', stock: 'all', sort: 'newest' });
  const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(20);
  const setFilter = (f: typeof filter) => { setFilterState(f); setPage(1); setMsg(''); };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTag, setBulkTag] = useState(''); const [bulkCollection, setBulkCollection] = useState('');
  const [bulkPricePct, setBulkPricePct] = useState('');
  const [autosaved, setAutosaved] = useState('');
  const draftKey = `storvia-product-draft-${slug}`;
  const stats = useMemo(() => productStats(items), [items]);
  const visible = useMemo(() => filterProducts(items, filter), [items, filter]);
  const pages = Math.max(1, Math.ceil(visible.length / perPage));
  const curPage = Math.min(page, pages);
  const pageRows = visible.slice((curPage - 1) * perPage, curPage * perPage);
  const set = (k: keyof ProductForm, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const formRef = useRef<HTMLFormElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  // Snapshot of the form as opened, so Cancel / switching rows can warn
  // instead of silently discarding typed edits.
  const snapshotRef = useRef('');
  // Product row already created in this form session: if the digital-file
  // step then fails, retry must PATCH it, not POST a duplicate product.
  const createdIdRef = useRef('');
  // Same-tick double-tap: `busy` is state, so Duplicate / Save / bulk
  // each fired twice and confirm dialogs queued a second copy.
  const actLock = useRef(false);
  const confirmLock = useRef(false);
  const undoLock = useRef(false);
  const formStateRef = useRef(form); formStateRef.current = form;
  const ask = async (opts: any) => { if (confirmLock.current) return false;
    confirmLock.current = true;
    try { return await confirmDialog(opts); } finally { confirmLock.current = false; } };
  const dirty = show && JSON.stringify(form) !== snapshotRef.current;
  // Sidebar/bottom-nav leave used to discard edits silently (only in-page
  // Cancel/switch asked; existing-product edits are not autosaved).
  // Ticked bulk selection / typed bulk values also vanished silently on leave.
  useUnsavedGuard(dirty || selected.size > 0 || !!bulkTag.trim() || !!bulkPricePct.trim(), 'product changes');
  const [titleErr, setTitleErr] = useState('');
  // Draft autosave: a half-typed NEW product survives reload / session drop.
  useEffect(() => {
    if (!show || editing || !dirty) return;
    const t = setTimeout(() => { try { localStorage.setItem(draftKey, JSON.stringify(form)); setAutosaved(new Date().toLocaleTimeString()); } catch {} }, 600);
    return () => clearTimeout(t);
  }, [form, show, editing, dirty, draftKey]);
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
    return ask({
      title: 'Discard unsaved changes?',
      description: editing
        ? `Your edits to “${editing.title}” have not been saved yet and are not autosaved.`
        : autosaved
          ? 'This new product is autosaved on this device — reopening Add product restores it. Discard only closes the form.'
          : 'This new product has not been saved yet.',
      confirmLabel: 'Discard changes', danger: true,
    });
  }
  async function open(item?: ProductLike) {
    if (busy === 'save') return; // a save finishing would close the new form
    if (!(await discardOk())) return;
    let next = item ? productToForm(item) : emptyProductForm();
    if (!item) { try { const raw = localStorage.getItem(draftKey); const d = raw && JSON.parse(raw);
      if (d && (d.title || d.price)) { next = { ...emptyProductForm(), ...d, status: 'draft' }; setAutosaved('restored'); } } catch {} }
    createdIdRef.current = '';
    snapshotRef.current = JSON.stringify(next);
    setForm(next);
    setEditing(item || null); setShow(true); setErr(''); setTitleErr(''); setMsg('');
  }
  async function closeForm() {
    if (busy === 'save') return;
    if (await discardOk()) setShow(false);
  }
  async function call(url: string, method: string, body?: any) {
    let r: Response;
    try { r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new Error(NETWORK_ERROR('That change')); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw new Error(humanError({ status: r.status, server: d.error, action: 'That change',
      dataSafe: 'Nothing else was changed.' }));
    return d;
  }
  async function save(e: any) {
    e.preventDefault();
    if (actLock.current) return;
    setErr(''); setTitleErr('');
    const problem = validateProductForm(form);
    if (problem) { // Title problems belong under the title field, not at form top far from Save.
      if (/^Title/.test(problem)) { setTitleErr(problem); titleRef.current?.focus(); titleRef.current?.scrollIntoView({block:'center'}); }
      else setErr(problem);
      return; }
    if (form.status === 'active') {
      const missing = publishChecklist(form).filter((c) => !c.ok);
      if (missing.length && !(await ask({
        title: 'Publish with gaps?',
        description: missing.map((c) => `• ${c.label}`).join('\n') + '\nShoppers will see this product as-is.',
        confirmLabel: 'Publish anyway' }))) return;
    }
    actLock.current = true; setBusy('save');
    const sentForm = form;
    try {
      const payload = productPayload(sentForm);
      let productId = editing?.id || createdIdRef.current;
      if (productId) await call(`/api/dashboard/${slug}/products/${productId}`, 'PATCH', payload);
      else { const created = await call(`/api/dashboard/${slug}/products`, 'POST', payload);
        productId = created?.data?.id || created?.id || ''; createdIdRef.current = productId; }
      // Digital download file (C12): private endpoint, never on the product.
      if (productId && (sentForm.digitalUrl.trim() || editing?.digitalFile))
        await call(`/api/dashboard/${slug}/digital-files`, 'POST', sentForm.digitalUrl.trim()
          ? { action: 'set', productId, name: sentForm.digitalName.trim(), url: sentForm.digitalUrl.trim(),
              downloadLimit: Number(sentForm.digitalLimit), expiryDays: Number(sentForm.digitalExpiry) }
          : { action: 'delete', productId });
      const done = editing ? `“${payload.title}” updated.` : `“${payload.title}” added.`;
      // Edits typed during the save were closed over as if saved.
      if (JSON.stringify(formStateRef.current) !== JSON.stringify(sentForm)) {
        snapshotRef.current = JSON.stringify(sentForm);
        setMsg(done + ' Newer edits are not saved yet.');
      } else {
        if (!editing) { try { localStorage.removeItem(draftKey); } catch {} setAutosaved(''); }
        setShow(false); setMsg(done);
      }
      router.refresh();
    } catch (ex: any) {
      // Partial save truth: product row may already exist (digital step failed).
      const m = !editing && createdIdRef.current
        ? `“${form.title}” itself is saved, but the download link didn't save. Press save again to retry the link — it updates the same product, no duplicate. (${ex.message})`
        : ex.message;
      setErr(m); // shown above the Save row — no duplicate toast saying the same.
    } finally { actLock.current = false; setBusy(''); }
  }
  async function act(key: string, fn: () => Promise<void>, done: string,
      undo?: { label: string; run: () => Promise<void> }) {
    if (actLock.current) return;
    actLock.current = true;
    setBusy(key); setErr(''); setMsg('');
    // Said once: row/bulk actions happen far below the top banner, so the
    // result is the toast (Undo rides in it) — not banner + toast, same words.
    try { await fn();
      toast.success(done, undo ? { duration: 8000, action: { label: undo.label,
        onClick: () => { if (undoLock.current) return; undoLock.current = true;
          undo.run().catch((e: any) => toast.error(e.message))
            .finally(() => { undoLock.current = false; }); } } } : undefined);
      router.refresh(); }
    catch (ex: any) { toast.error(ex.message); }
    finally { actLock.current = false; setBusy(''); }
  }
  const duplicate = (p: ProductLike) => act(`dup-${p.id}`, async () => {
    const f = productToForm(p);
    await call(`/api/dashboard/${slug}/products`, 'POST', productPayload({
      ...f, title: `${p.title} copy`.slice(0, 200), status: 'draft', slug: '', publishAt: '',
      sku: p.sku ? `${p.sku}-COPY` : '',
      variants: formatVariants((p.variants || []).map((v) => ({ ...v, sku: v.sku ? `${v.sku}-COPY` : '', barcode: '' }))),
    }));
  }, `“${p.title}” duplicated as a draft.`);
  const setStatus = async (p: ProductLike, status: string, done: string) => {
    const prev = p.status;
    await act(`tog-${p.id}`, async () => {
      await call(`/api/dashboard/${slug}/products/${p.id}`, 'PATCH', { status });
    }, done, { label: `Undo — back to ${STATUS_WORD[prev] || prev}`, run: async () => {
      await call(`/api/dashboard/${slug}/products/${p.id}`, 'PATCH', { status: prev }); router.refresh(); } });
  };
  const toggle = async (p: ProductLike) => {
    if (p.status !== 'active' && (!(p.price > 0) || !p.image) && !(await ask({
      title: `Publish “${p.title}”?`,
      description: [!(p.price > 0) ? '• Price is 0 — shoppers can order it free.' : '', !p.image ? '• No photo yet.' : ''].filter(Boolean).join('\n'),
      confirmLabel: 'Publish anyway' }))) return;
    setStatus(p, p.status === 'active' ? 'draft' : 'active',
      p.status === 'active' ? `“${p.title}” paused — hidden from shoppers, orders kept.` : `“${p.title}” published — shoppers can buy it now.`);
  };
  const archive = (p: ProductLike) => setStatus(p, p.status === 'archived' ? 'draft' : 'archived',
    p.status === 'archived' ? `“${p.title}” restored from trash as a draft.` : `“${p.title}” moved to trash (archived, hidden everywhere).`);
  // Rich description toolbar: wrap the textarea selection, no editor dependency.
  const descRef = useRef<HTMLTextAreaElement | null>(null);
  const wrapDesc = (before: string, after: string, placeholder = 'text') => {
    const el = descRef.current; const v = form.descriptionHtml;
    const a = el?.selectionStart ?? v.length, b = el?.selectionEnd ?? v.length;
    const sel = v.slice(a, b) || placeholder;
    set('descriptionHtml', v.slice(0, a) + before + sel + after + v.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + before.length, a + before.length + sel.length); });
  };
  const vendors = useMemo(() => [...new Set(items.map((i) => i.vendor).filter(Boolean))], [items]);
  const types = useMemo(() => [...new Set(items.map((i) => i.productType).filter(Boolean))], [items]);
  async function bulk(action: string, value = '') {
    const ids = [...selected]; if (!ids.length) return;
    if (action === 'price-percent' && !(await ask({
      title: `Change prices by ${value}% on ${ids.length} product${ids.length > 1 ? 's' : ''}?`,
      description: 'Product, variant and compare-at prices all move by this percent. This cannot be undone automatically.',
      confirmLabel: 'Change prices' }))) return;
    if (['active','draft','archived'].includes(action) && !(await ask({
      title: `${action === 'active' ? 'Publish' : action === 'draft' ? 'Pause' : 'Move to trash'} ${ids.length} product${ids.length > 1 ? 's' : ''}?`,
      description: action === 'active' ? 'All selected products go live for shoppers at once.' : 'Selected products hide from shoppers. Past orders stay.',
      confirmLabel: 'Yes, do it' }))) return;
    if (action === 'set-collection' && !value && !(await ask({
      title: `Remove ${ids.length} product${ids.length > 1 ? 's' : ''} from their collection?`,
      description: 'They stay in your store, just not in any collection.',
      confirmLabel: 'Remove from collection' }))) return;
    if (action === 'delete' && !(await ask({
      title: `Delete ${ids.length} product${ids.length > 1 ? 's' : ''}?`,
      description: 'Variants and reviews are removed too. Past orders keep their line items. This cannot be undone.',
      confirmLabel: 'Delete products', danger: true }))) return;
    const sentTag = bulkTag, sentPct = bulkPricePct;
    await act('bulk', async () => {
      const d = await call(`/api/dashboard/${slug}/products-bulk`, 'POST', { ids, action, value });
      // Rows ticked / values typed during the bulk run were wiped too.
      setSelected(cur => new Set([...cur].filter(id => !ids.includes(id))));
      setBulkTag(cur => cur === sentTag ? '' : cur);
      setBulkPricePct(cur => cur === sentPct ? '' : cur);
      if (action === 'delete' && editing && ids.includes(editing.id)) { setShow(false); setEditing(null); }
      if (typeof d.count !== 'number') throw new Error('Bulk change could not be confirmed — check the products before retrying.' +
        (action === 'price-percent' ? ' Retrying would adjust prices again.' : ''));
      if (d.count !== ids.length) throw new Error(`Only ${d.count} of ${ids.length} products were updated.` +
        (action === 'price-percent' ? ' Check prices before retrying — retrying would adjust the updated ones again.' : ''));
    }, `${ids.length} product${ids.length > 1 ? 's' : ''} updated.`);
  }
  const togglePick = (k: 'upsellIds' | 'crossSellIds', id: string) =>
    set(k, form[k].includes(id) ? form[k].filter((x) => x !== id) : [...form[k], id].slice(0, 12));
  const del = async (p: ProductLike) => {
    if (confirmLock.current || actLock.current) return;
    setBusy(`del-${p.id}`);
    const ok = await ask({
      title: `Delete “${p.title}”?`,
      description: 'Its variants and reviews are removed too. Past orders keep their line items. This cannot be undone.',
      confirmLabel: 'Delete product', danger: true,
    });
    if (!ok) { setBusy(''); return; }
    act(`del-${p.id}`, async () => { await call(`/api/dashboard/${slug}/products/${p.id}`, 'DELETE'); if (editing?.id === p.id) { setShow(false); setEditing(null); } }, `“${p.title}” deleted.`);
  };

  const filtered = filter.q || filter.status!=='all' || filter.collectionId!=='all' || filter.stock!=='all';
  return <div className="sv-products">
    <div className="row sv-stats" style={{ margin: '14px 0', flexWrap:'wrap', overflowX:'visible', width: '100%', paddingBottom: 2 }}>
      {([
        [`${stats.total} products`, filter.status === 'all' && filter.stock === 'all', () => setFilter({ ...filter, status: 'all', stock: 'all' })],
        [`${stats.active} published`, filter.status === 'active', () => setFilter({ ...filter, status: 'active', stock: 'all' })],
        [`${stats.draft} draft`, filter.status === 'draft', () => setFilter({ ...filter, status: 'draft', stock: 'all' })],
        [`${stats.archived} trash`, filter.status === 'archived', () => setFilter({ ...filter, status: 'archived', stock: 'all' })],
        [`${stats.lowStock} low stock`, filter.stock === 'low' && filter.status === 'active', () => setFilter({ ...filter, stock: 'low', status: 'active' })],
        [`${stats.outOfStock} out of stock`, filter.stock === 'out' && filter.status === 'active', () => setFilter({ ...filter, stock: 'out', status: 'active' })],
      ] as [string, boolean, () => void][]).map(([s, on, go]) =>
        <button key={s} type="button" className="pill" aria-pressed={on} onClick={go}
          style={{ minHeight: 44, cursor: 'pointer', font: 'inherit', ...(on ? { outline: '2px solid #84cc16', fontWeight: 800 } : {}) }}>{s}</button>)}
      <span className="pill" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Inventory value {money(stats.inventoryValue)}</span>
    </div>
    {/* Save-form result only; row/bulk results are the toast, said once. */}
    {msg && <div className="success" role="status" aria-live="polite">{msg}</div>}

    <div className="card sv-filter-row" style={{ padding: 16, marginBottom: 16, width: '100%' }}>
        <input className="input" placeholder="Search title, SKU or barcode…" aria-label="Search products" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        <CustomSelect className="input" aria-label="Collection" value={filter.collectionId} onChange={(e) => setFilter({ ...filter, collectionId: e.target.value })}>
          <option value="all">All collections</option><option value="none">No collection</option>
          {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</CustomSelect>
        <CustomSelect className="input" aria-label="Sort" value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value })}>
          <option value="newest">Newest first</option><option value="title">Title A–Z</option>
          <option value="price-asc">Price low → high</option><option value="price-desc">Price high → low</option>
          <option value="stock-asc">Stock low → high</option><option value="stock-desc">Stock high → low</option></CustomSelect>
        {filtered && <span className="muted" role="status">{visible.length} matching</span>}
        {filtered && <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => setFilter({ q:'', status:'all', collectionId:'all', stock:'all', sort:filter.sort })}>Clear filters</button>}
        <button className="btn" style={{minHeight:44}} onClick={() => open()}>Add product</button>
    </div>

    {selected.size > 0 && <div className="card row" style={{ padding: 12, marginBottom: 16, flexWrap:'wrap', overflowX:'visible', width: '100%', gap: 8 }} role="region" aria-label="Bulk actions">
      <b>{selected.size} selected</b><span className="muted">of {visible.length} shown · {items.length} total{[...selected].some(id=>!visible.some(x=>x.id===id))?` · includes ${[...selected].filter(id=>!visible.some(x=>x.id===id)).length} not shown`:''}</span>
      {selected.size < visible.length && <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => setSelected((s) => new Set([...s, ...visible.map((x) => x.id)]))}>Select all {visible.length} shown</button>}
      {[['active','Publish'],['draft','Pause'],['archived','Trash'],['feature','Feature'],['unfeature','Unfeature']].map(([a,l]) =>
        <button key={a} type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => bulk(a)}>{l}</button>)}
      <input className="input" style={{ width: 160 }} placeholder="Add tags, comma…" value={bulkTag} onChange={(e) => setBulkTag(e.target.value)} aria-label="Tags to add" />
      <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy || !bulkTag.trim()} onClick={() => bulk('add-tags', bulkTag)}>Add tags</button>
      <CustomSelect className="input" style={{ width: 180 }} value={bulkCollection} onChange={(e) => setBulkCollection(e.target.value)} aria-label="Move to collection">
        <option value="">No collection</option>{collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</CustomSelect>
      <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => bulk('set-collection', bulkCollection)}>{bulkCollection ? 'Move' : 'Remove from collection'}</button>
      <input className="input" style={{ width: 130 }} type="number" step="any" placeholder="Price % ±" value={bulkPricePct}
        onChange={(e) => setBulkPricePct(e.target.value)} aria-label="Bulk price change percent" />
      <button type="button" className="btn secondary small" style={{minHeight:44}}
        disabled={!!busy || bulkPricePct.trim() === '' || !Number.isFinite(Number(bulkPricePct)) || Number(bulkPricePct) === 0}
        onClick={() => bulk('price-percent', bulkPricePct)}>Adjust prices</button>
      <button type="button" className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => bulk('delete')}>Delete</button>
      <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => setSelected(new Set())}>Clear</button>
    </div>}

    {show && <form ref={formRef} className="card" noValidate onSubmit={save} style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>{editing ? `Edit “${editing.title}”` : 'New product'}</h3>
      {!editing && <p className="muted" style={{ fontSize: 13 }}>New products start as <b>Draft (hidden)</b>. Publish only when ready.
        {autosaved && <> Draft autosaved {autosaved === 'restored' ? '— restored from last time.' : `at ${autosaved}.`}
          <button type="button" className="btn secondary small" style={{ marginLeft: 8, minHeight: 44 }} onClick={() => { try { localStorage.removeItem(draftKey); } catch {} setAutosaved(''); const n = emptyProductForm(); snapshotRef.current = JSON.stringify(n); setForm(n); }}>Discard autosave</button></>}</p>}
      <div className="card" style={{ padding: 12, marginBottom: 14 }} aria-label="Publish checklist">
        <b>Publish checklist</b> <span className="muted">— {publishChecklist(form).filter((c) => c.ok).length}/{publishChecklist(form).length} ready</span>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8, overflowX: 'visible' }}>
          {publishChecklist(form).map((c) => <span key={c.key} className="pill"
            style={c.ok ? { background: '#dcfce7', color: '#166534' } : c.critical ? { background: '#fee2e2', color: '#b91c1c' } : { background: '#fef3c7', color: '#92400e' }}>
            {c.ok ? '✓ ' : '⚠ '}{c.label}</span>)}
        </div>
        <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Save = keep changes · Publish = shoppers can buy · Pause = hide, keep orders · Customize = theme look (Theme page), not product data.</p>
      </div>
      <div className="form-grid">
        <div><label htmlFor="prod-title">Title *</label><input id="prod-title" ref={titleRef} className="input" required maxLength={200} value={form.title} aria-invalid={!!titleErr} aria-describedby={titleErr?'prod-title-err':undefined} onChange={(e) => { set('title', e.target.value); setTitleErr(''); }} placeholder="e.g. Classic Cotton Hoodie" />
          {titleErr && <p id="prod-title-err" role="alert" style={{color:'#b91c1c',fontWeight:700,margin:'6px 0 0',fontSize:13}}>{titleErr}</p>}</div>
        <div><label>Collection</label><CustomSelect className="input" value={form.collectionId} onChange={(e) => set('collectionId', e.target.value)}>
          <option value="">No collection</option>{collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</CustomSelect>
          {collections.length === 0 && <p className="muted" style={{ fontSize: 12 }}>No collections yet — create one under Collections first.</p>}</div>
        <div><label htmlFor="prod-price">Price ({cur}) *</label><input id="prod-price" className="input" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => set('price', e.target.value)} />
          {form.price !== '' && Number(form.price) === 0 && <p role="alert" style={{ color: '#b91c1c', fontSize: 12, fontWeight: 700 }}>⚠ Price 0 — if published, shoppers order this free.</p>}</div>
        <div><label>Compare-at price ({cur}, optional)</label><input className="input" type="number" min="0" step="0.01" value={form.compareAt} onChange={(e) => set('compareAt', e.target.value)} placeholder="Higher original price" /></div>
        <div><label htmlFor="prod-stock">Stock *</label><input id="prod-stock" className="input" type="number" min="0" step="1" required value={form.stock} onChange={(e) => set('stock', e.target.value)} />
          {editing && Number(form.stock) !== editing.stock && <p className="muted" style={{ fontSize: 12 }}>{editing.stock} → {form.stock || 0} ({Number(form.stock) - editing.stock > 0 ? '+' : ''}{Number(form.stock) - editing.stock})</p>}</div>
        <div><label htmlFor="prod-sku">SKU (your own code, optional)</label><input id="prod-sku" className="input" value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="e.g. HOODIE-BLK-M" /></div>
        <div><label>Status</label><CustomSelect className="input" value={form.status} onChange={(e) => set('status', e.target.value)}>
          <option value="active">Published (shoppers can buy)</option><option value="draft">Draft / Paused (hidden)</option><option value="archived">Trash / Archived (hidden)</option></CustomSelect></div>
        <div><label>Visibility</label><CustomSelect className="input" value={form.visibility} onChange={(e) => set('visibility', e.target.value)}>
          <option value="visible">Visible (shop + search)</option><option value="unlisted">Unlisted (link only)</option><option value="hidden">Hidden</option></CustomSelect></div>
        <div><label>Publish at (optional)</label><input className="input" type="datetime-local" value={form.publishAt} onChange={(e) => set('publishAt', e.target.value)} /></div>
        <div><label>Product link name</label><input className="input" value={form.slug} onChange={(e) => set('slug', e.target.value)} placeholder="auto from title" />
          {editing?.slug && form.slug !== editing.slug && <p className="muted" style={{ fontSize: 12 }}>Old URL will redirect to the new one.</p>}</div>
        <div><label>Vendor / brand</label><input className="input" list="sv-vendors" value={form.vendor} onChange={(e) => set('vendor', e.target.value)} />
          <datalist id="sv-vendors">{vendors.map((v) => <option key={v} value={v} />)}</datalist></div>
        <div><label>Product type</label><input className="input" list="sv-types" value={form.productType} onChange={(e) => set('productType', e.target.value)} />
          <datalist id="sv-types">{types.map((v) => <option key={v} value={v} />)}</datalist></div>
        <div><label>Tags (comma separated)</label><input className="input" value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="summer, sale, cotton" /></div>
        {[['featured','Featured'],['finalSale','Final sale (no returns)'],['reviewsEnabled','Reviews on this product'],['requiresShipping','Requires shipping']].map(([k,l]) =>
          <div key={k}><label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
            <input type="checkbox" checked={(form as any)[k]} onChange={(e) => set(k as keyof ProductForm, e.target.checked)} style={{ width: 20, height: 20 }} />{l}</label></div>)}
        <div><label>Weight (kg, for per-kg shipping)</label><input className="input" type="number" min="0" max="1000" step="0.01" value={form.weightKg} onChange={(e) => set('weightKg', e.target.value)} placeholder="0.5" /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Digital download link (https, optional — buyers get it in My account → Downloads; leave empty for physical products)</label>
          <input className="input" type="url" placeholder="https://your-storage.example/file.pdf" value={form.digitalUrl} onChange={(e) => set('digitalUrl', e.target.value)} /></div>
        <div><label>Download file name (optional)</label><input className="input" maxLength={200} value={form.digitalName} onChange={(e) => set('digitalName', e.target.value)} placeholder="e.g. Ebook PDF" /></div>
        <div><label>Downloads per order (0 = unlimited)</label><input className="input" type="number" min="0" max="1000" step="1" value={form.digitalLimit} onChange={(e) => set('digitalLimit', e.target.value)} /></div>
        <div><label>Download expires after days (0 = never)</label><input className="input" type="number" min="0" max="3650" step="1" value={form.digitalExpiry} onChange={(e) => set('digitalExpiry', e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Short description (shown on cards + product page)</label>
          <input className="input" maxLength={300} value={form.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><ProductImageField slug={slug} value={form.image} onChange={(v) => set('image', v)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label>Description</label>
          <div className="row" style={{ gap: 6, marginBottom: 6 }}>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<strong>', '</strong>')}><b>B</b></button>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<em>', '</em>')}><i>I</i></button>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<h3>', '</h3>', 'Heading')}>Heading</button>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<ul>\n<li>', '</li>\n</ul>', 'Item')}>List</button>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<a href="https://">', '</a>', 'link text')}>Link</button>
            <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={() => wrapDesc('<p>', '</p>', 'Paragraph')}>Paragraph</button>
          </div>
          <textarea ref={descRef} className="input" rows={5} value={form.descriptionHtml} onChange={(e) => set('descriptionHtml', e.target.value)} placeholder="Write the product description…" />
          {form.descriptionHtml.trim() && <><p className="muted" style={{fontSize:12,margin:'8px 0 0'}}>Preview — how shoppers see it</p><div className="card" style={{ padding: 12, marginTop: 8, lineHeight: 1.6 }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(form.descriptionHtml) }} /></>}</div>
        <div><label>SEO title</label><input className="input" maxLength={120} value={form.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} placeholder="Defaults to product title" /></div>
        <div><label>SEO description</label><input className="input" maxLength={300} value={form.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} placeholder="Defaults to description" /></div>
        {(['upsellIds','crossSellIds'] as const).map((k) => <div key={k}>
          <label>{k === 'upsellIds' ? 'Upsells (upgrade picks)' : 'Cross-sells (pairs well with)'}</label>
          <div style={{ maxHeight: 132, overflowY: 'auto', display: 'grid', gap: 4 }}>
            {items.filter((x) => x.id !== editing?.id).length === 0
              ? <span className="muted" style={{ fontSize: 12 }}>Add another product first.</span>
              : items.filter((x) => x.id !== editing?.id).map((x) => <label key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400, minHeight: 44, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form[k].includes(x.id)} onChange={() => togglePick(k, x.id)} />{x.title}
                  <span className="muted" style={{ fontSize: 12 }}>{STATUS_WORD[x.status] || x.status}</span></label>)}
          </div></div>)}
        <div style={{ gridColumn: '1/-1' }}><label>Variants (Title | Price | Stock | SKU | Weight kg | Compare-at | Image URL | Flags: notrack, backorder, default, inactive, noship | Barcode — one per line, leave empty for a single default variant)</label>
          <textarea className="input" rows={4} value={form.variants} onChange={(e) => set('variants', e.target.value)} placeholder={'Small | 1499 | 20 | SKU-S\nLarge | 1699 | 12 | SKU-L'} /></div>
        <div style={{ gridColumn: '1/-1' }}>
          <ProductOptionsMediaEditor slug={slug} options={form.options} media={form.media}
            variantsText={form.variants} price={form.price} stock={form.stock}
            onOptions={(v) => set('options', v)} onMedia={(v) => set('media', v)}
            onVariants={(v) => set('variants', v)} onFeaturedImage={(v) => set('image', v)} />
        </div>
      </div>
      {err && <div className="error" role="alert" style={{ marginTop: 18 }}>{err}</div>}
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : form.status === 'active' ? (editing?.status === 'active' ? 'Save changes (stays published)' : 'Publish product') : editing ? 'Save changes' : 'Save draft'}</button>
        <button type="button" className="btn secondary" disabled={busy === 'save'} onClick={closeForm}>Cancel</button>
        {/* Fresh blank form must not claim green "Saved" before anything is saved. */}
        {(editing || dirty) && <SaveStatus busy={busy === 'save'} dirty={dirty} />}
      </div>
    </form>}

    <div className="card sv-table-wrap" style={{ padding: 8 }}>
      {visible.length === 0 ? <EmptyState compact bare kind="products" filtered={items.length > 0}  /> :
      <table><thead><tr><th><label style={{display:'inline-flex',alignItems:'center',minWidth:44,minHeight:44,cursor:'pointer'}}><input type="checkbox" style={{width:22,height:22}} aria-label="Select all shown products"
          checked={pageRows.length > 0 && pageRows.every((p) => selected.has(p.id))}
          onChange={(e) => setSelected((s) => { const n = new Set(s);
            pageRows.forEach((p) => e.target.checked ? n.add(p.id) : n.delete(p.id)); return n; })} /></label></th><th>Image</th><th>Title</th><th>Collection</th><th>Price</th><th>Stock</th><th>Variants</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{pageRows.map((p, i) => <tr key={p.id} style={{ ['--sv-i' as any]: i }}>
          <td><input type="checkbox" style={{ width: 22, height: 22 }} aria-label={`Select ${p.title}`} checked={selected.has(p.id)}
            onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} /></td>
          <td>{p.image ? <img src={p.image} alt="" loading="lazy" decoding="async" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 10 }} /> : '—'}</td>
          <td><b>{p.title}</b>{p.featured ? ' ★' : ''}<br /><span className="muted" style={{ fontSize: 12 }}>{p.sku || p.slug || ''}</span></td>
          <td>{p.collection?.title || '—'}</td>
          <td>{money(p.price)}{p.compareAt ? <><br /><s className="muted">{money(p.compareAt)}</s></> : null}
            {p.status === 'active' && !(p.price > 0) && <><br /><span className="pill" style={{ background: '#fee2e2', color: '#b91c1c' }}>⚠ Rs 0 live</span></>}</td>
          {/* Stock alarms only on published products — the low/out pills
              above count active only, so draft/trash rows showing "low"
              contradicted the pill count a tap then filtered to. */}
          <td>{p.status !== 'active' ? p.stock
            : p.stock <= 0 ? <span className="pill" style={{ background: '#fee2e2', color: '#b91c1c' }}>Out of stock</span>
            : p.stock <= LOW_STOCK ? <span className="pill" style={{ background: '#fef3c7', color: '#92400e' }}>{p.stock} low</span> : p.stock}</td>
          <td>{p.variants?.length || 0}</td>
          <td><span className="pill" data-status={p.status}>{STATUS_WORD[p.status] || p.status}</span>
            {p.visibility && p.visibility !== 'visible' && <><br /><span className="muted" style={{ fontSize: 12 }}>{VIS_WORD[p.visibility] || p.visibility}</span></>}
            {p.publishAt && new Date(p.publishAt) > new Date() && <><br /><span className="muted" style={{ fontSize: 12 }}>publishes {new Date(p.publishAt).toLocaleString()}</span></>}</td>
          <td><div className="row">
            <button className="btn secondary small" style={{minHeight:44}} onClick={() => open(p)}>Edit</button>
            {p.status !== 'archived' && <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => toggle(p)}>{p.status === 'active' ? 'Pause' : 'Publish'}</button>}
            <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => archive(p)}>{p.status === 'archived' ? 'Restore' : 'Trash'}</button>
            <button className="btn secondary small" style={{minHeight:44}} disabled={!!busy} onClick={() => duplicate(p)}>Duplicate</button>
            {p.status === 'archived' && <button className="btn danger small" style={{minHeight:44}} disabled={!!busy} onClick={() => del(p)}>Delete forever</button>}
          </div></td></tr>)}</tbody></table>}
    </div>
    <PanelPagination page={curPage} perPage={perPage} total={visible.length} label="Products pages"
      onSelect={(p, per) => { setPerPage(per); setPage(p); }} />
  </div>;
}
