'use client';
import CustomSelect from './custom-select';
// Dedicated collections CRUD (complete100 #033). Replaces generic Crud on the
// collections page, which showed no product count/description, had no search,
// no storefront link and no way to assign products. All writes hit the real DB
// via existing store-scoped routes: POST/PATCH/DELETE
// /api/dashboard/[slug]/collections[/id]; assignment syncs through
// PATCH /api/dashboard/[slug]/products/[id] {collectionId} (one collection per
// product in the schema; deleting a collection SetNulls its products).
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ProductImageField } from '@/components/product-image-field';
import { SeoFields } from '@/components/seo-fields';
import { EmptyState } from '@/components/empty-state';
import { PanelPagination } from '@/components/panel-pagination';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/modal-drawer';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { SaveStatus } from '@/components/save-status';
import { useUnsavedGuard } from '@/components/use-unsaved-guard';
import {
  CollectionLike, AssignableProduct, CollectionForm, emptyCollectionForm, collectionToForm,
  validateCollectionForm, collectionPayload, assignmentDiff, filterCollections,
  collectionStats, productCountOf, previewSlug,
} from '@/lib/collections';

export function CollectionsCrud({ slug, items, products }: {
  slug: string; items: CollectionLike[]; products: AssignableProduct[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [form, setForm] = useState<CollectionForm>(emptyCollectionForm());
  const [editing, setEditing] = useState<CollectionLike | null>(null);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const [rowResult, setRowResult] = useState<{id:string;ok:boolean;text:string}|null>(null);
  const [filter, setFilter] = useState({ q: '', sort: 'newest', only: 'all' });
  const [pq, setPq] = useState('');
  const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(20);
  const setFilterPage = (next: typeof filter) => { setFilter(next); setPage(1); };
  const stats = useMemo(() => collectionStats(items, products), [items, products]);
  const visible = useMemo(() => filterCollections(items, filter.q, filter.sort, filter.only), [items, filter]);
  const curPage = Math.min(page, Math.max(1, Math.ceil(visible.length / perPage)));
  const pageRows = visible.slice((curPage - 1) * perPage, curPage * perPage);
  const shownProducts = products.filter((p) => !pq.trim() || p.title.toLowerCase().includes(pq.trim().toLowerCase()));
  // Snapshot of the form as opened, so Cancel / switching rows / leaving the
  // page can warn instead of silently discarding edits (incl. bulk product
  // assignment). productIds are sorted so unchecking + rechecking a product
  // (which moves it to the end of the list) doesn't read as a change.
  const serialize = (f: CollectionForm) => JSON.stringify({ ...f, productIds: [...f.productIds].sort() });
  const snapshotRef = useRef('');
  // Collection already created in this form session: if assigning products
  // then fails part-way, retry must reuse it, not create a duplicate.
  const createdIdRef = useRef('');
  const acting = useRef(false); // first-tap lock incl. confirms
  const formRef = useRef(form); formRef.current = form;
  const dirty = show && serialize(form) !== snapshotRef.current;
  // Was beforeunload-only: sidebar/bottom-nav clicks discarded edits silently.
  useUnsavedGuard(dirty, 'collection changes');
  const [titleErr, setTitleErr] = useState('');

  async function discardOk() {
    if (!dirty) return true;
    return confirm({
      title: 'Discard unsaved changes?',
      description: editing
        ? `Your edits to “${editing.title}” have not been saved yet.`
        : 'This new collection has not been saved yet.',
      confirmLabel: 'Discard changes', danger: true,
    });
  }
  async function open(item?: CollectionLike) {
    if (acting.current) return; acting.current = true;
    try {
    if (!(await discardOk())) return;
    createdIdRef.current = '';
    const next = item ? collectionToForm(item, products) : emptyCollectionForm();
    snapshotRef.current = serialize(next);
    setForm(next);
    setEditing(item || null); setShow(true); setErr(''); setTitleErr(''); setPq('');
    } finally { acting.current = false; }
  }
  async function closeForm() {
    if (acting.current) return; acting.current = true;
    try { if (await discardOk()) setShow(false); }
    finally { acting.current = false; }
  }
  async function call(url: string, method: string, body?: any) {
    let r: Response;
    try { r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new Error(NETWORK_ERROR('That change')); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d?.ok === false) throw new Error(humanError({ status: r.status, server: typeof d?.error==='string'?d.error:undefined, action: 'That change',
      dataSafe: 'Nothing else was changed.' }));
    return d;
  }
  async function save(e: any) {
    e.preventDefault();
    if (acting.current) return;
    const sentForm = form;
    const problem = validateCollectionForm(sentForm);
    if (problem) { // Title problems under the title field, not at editor top far from Save.
      if (/^Title/.test(problem)) { setTitleErr(problem); document.getElementById('col-title')?.focus(); }
      else setErr(problem);
      return; }
    acting.current = true; setErr(''); setTitleErr('');
    setBusy('save');
    try {
      const payload = collectionPayload(sentForm);
      let id = editing?.id || createdIdRef.current; let savedSlug = editing?.slug;
      if (id) { const d = await call(`/api/dashboard/${slug}/collections/${id}`, 'PATCH', payload); savedSlug = d.data?.slug || savedSlug; }
      else { const d = await call(`/api/dashboard/${slug}/collections`, 'POST', payload); id = d.data?.id; savedSlug = d.data?.slug; createdIdRef.current = id || ''; }
      if (!id) throw new Error('The collection may be saved — refresh the page and check before adding it again, so you do not get two copies.');
      const { assign, unassign } = assignmentDiff(sentForm.productIds, products, id);
      for (const pid of assign) await call(`/api/dashboard/${slug}/products/${pid}`, 'PATCH', { collectionId: id });
      for (const pid of unassign) await call(`/api/dashboard/${slug}/products/${pid}`, 'PATCH', { collectionId: null });
      // Newer edits typed during the save keep the form open + dirty.
      const newer = serialize(formRef.current) !== serialize(sentForm);
      if (newer) { snapshotRef.current = serialize(sentForm);
        if (!editing) setEditing({ id, title: payload.title, slug: savedSlug || '' } as CollectionLike); }
      else setShow(false);
      toast.success(`“${payload.title}” ${editing ? 'updated' : 'created'} · ${sentForm.productIds.length} product(s) assigned.${newer ? ' Newer edits are not saved yet.' : ''}`,
        savedSlug ? { action: { label: 'View', href: `/s/${slug}/collections/${savedSlug}` } } : undefined);
      router.refresh();
    } catch (ex: any) {
      const m = !editing && createdIdRef.current
        ? `“${form.title}” itself is saved, but putting products in it didn't finish. Press save again to retry — it uses the same collection, no duplicate. (${ex.message})`
        : ex.message;
      setErr(m); router.refresh();
    } finally { setBusy(''); acting.current = false; }
  }
  async function duplicate(c: CollectionLike) {
    if (acting.current) return; acting.current = true;
    setBusy(`dup-${c.id}`); setRowResult(null); // row action must not clear the open form's error
    try {
      await call(`/api/dashboard/${slug}/collections`, 'POST',
        { title: `${c.title} copy`.slice(0, 120), description: c.description || '', image: c.image || '' });
      // Result in the row tapped, said once — was toast-only, far from the row.
      setRowResult({id:c.id, ok:true, text:`“${c.title}” duplicated (products stay in the original — assign them by editing the copy).`});
      router.refresh();
    } catch (ex: any) { setRowResult({id:c.id, ok:false, text:ex.message}); } finally { setBusy(''); acting.current = false; }
  }
  async function del(c: CollectionLike) {
    if (acting.current) return; acting.current = true;
    try {
    const n = productCountOf(c);
    const openDirty = show && editing?.id === c.id && dirty;
    const ok = await confirm({ title: `Delete “${c.title}”?`, danger: true, confirmLabel: 'Delete',
      description: (n ? `Its ${n} product(s) are kept and become unassigned.` : 'This collection is empty.')
        + (openDirty ? ' Your unsaved edits to it in the open form will be discarded.' : '') });
    if (!ok) return;
    setBusy(`del-${c.id}`); setRowResult(null);
    try { await call(`/api/dashboard/${slug}/collections/${c.id}`, 'DELETE');
      // Close only once it is really deleted — closing first discarded
      // the open form's edits even when the delete then failed.
      if (show && editing?.id === c.id) { setShow(false); setEditing(null); setErr(''); }
      setRowResult({id:c.id, ok:true, text:`“${c.title}” deleted.`}); router.refresh(); }
    catch (ex: any) { setRowResult({id:c.id, ok:false, text:ex.message}); } finally { setBusy(''); }
    } finally { acting.current = false; }
  }
  const toggleProduct = (id: string) => { setErr(''); setForm((f) => ({
    ...f, productIds: f.productIds.includes(id) ? f.productIds.filter((x) => x !== id) : [...f.productIds, id],
  })); };
  // Bulk assignment for the filtered list only — selections hidden by the
  // product filter are never touched, so filtering can't silently unassign.
  const shownSelected = shownProducts.filter((p) => form.productIds.includes(p.id)).length;
  const hiddenSelected = form.productIds.length - shownSelected;
  const shownWillMove = shownProducts.filter((p) =>
    !form.productIds.includes(p.id) && p.collectionId && p.collectionId !== editing?.id).length;
  const selectShown = () => setForm((f) => ({
    ...f, productIds: [...new Set([...f.productIds, ...shownProducts.map((p) => p.id)])],
  }));
  const unselectShown = () => setForm((f) => {
    const shown = new Set(shownProducts.map((p) => p.id));
    return { ...f, productIds: f.productIds.filter((id) => !shown.has(id)) };
  });

  return <div>
    <div className="row" style={{ margin: '14px 0' }}>
      {/* Plain stats only — the Show select below is the one filter door. */}
      <span className="pill" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{stats.total} collections</span>
      <span className="pill" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{stats.empty} empty</span>
      <span className="pill" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{stats.assigned} products in collections</span>
      <span className="pill" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{stats.unassigned} products in no collection</span>
    </div>

    <div className="card sv-filter-row" style={{ padding: 16, marginBottom: 16 }}>
      <input id="col-search" className="input" type="search" aria-label="Search collections by name or description" placeholder="Search collections…" value={filter.q}
        onChange={(e) => setFilterPage({ ...filter, q: e.target.value })} />
      <CustomSelect id="col-show" className="input" aria-label="Show" value={filter.only}
        onChange={(e) => setFilterPage({ ...filter, only: e.target.value })}>
        <option value="all">All collections</option><option value="with">With products</option>
        <option value="empty">Empty only</option></CustomSelect>
      <CustomSelect id="col-sort" className="input" aria-label="Sort" value={filter.sort}
        onChange={(e) => setFilterPage({ ...filter, sort: e.target.value })}>
        <option value="newest">Newest first</option><option value="title">Title A–Z</option>
        <option value="products-desc">Most products</option><option value="products-asc">Fewest products</option>
      </CustomSelect>
      {(filter.q || filter.only !== 'all' || filter.sort !== 'newest') &&
        <button type="button" className="btn secondary" style={{ minHeight: 44 }} onClick={() => setFilterPage({ q: '', sort: 'newest', only: 'all' })}>Clear filters</button>}
      <button className="btn" style={{ minHeight: 44 }} disabled={!!busy} onClick={() => open()}>Add collection</button>
    </div>
    {(filter.q || filter.only !== 'all') &&
      <p className="muted" style={{ margin: '0 0 14px' }} aria-live="polite">Showing {visible.length} of {items.length} collections</p>}

    {show && <form className="card" noValidate onSubmit={save} style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>{editing ? `Edit “${editing.title}”` : 'New collection'}</h3>
      <div className="form-grid">
        <div><label htmlFor="col-title">Title *</label>
          <input id="col-title" className="input" required autoFocus maxLength={120} value={form.title} placeholder="e.g. New Arrivals"
            aria-invalid={!!titleErr} aria-describedby={titleErr ? 'col-title-err' : undefined}
            onChange={(e) => { setForm({ ...form, title: e.target.value }); setTitleErr(''); setErr(''); }} />
          {titleErr && <p id="col-title-err" role="alert" style={{ color: '#b91c1c', fontWeight: 700, margin: '6px 0 0', fontSize: 13 }}>{titleErr}</p>}
          <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>
            Storefront link: /s/{slug}/collections/{form.slug || previewSlug(form.title)}
            {' '}(renaming the title never changes the address)</p></div>
        <div style={{ gridColumn: '1/-1' }}><ProductImageField slug={slug} value={form.image}
          onChange={(v) => setForm({ ...form, image: v })} /></div>
        <div style={{ gridColumn: '1/-1' }}><label htmlFor="col-desc">Description</label>
          <textarea id="col-desc" className="input" rows={3} maxLength={5000} value={form.description}
            onChange={(e) => { setForm({ ...form, description: e.target.value }); setErr(''); }} /></div>
        <div style={{ gridColumn: '1/-1' }}>
          <SeoFields value={form} fallbackTitle={form.title} fallbackDescription={form.description}
            urlPrefix={`/s/${slug}/collections/`}
            onChange={(v) => setForm({ ...form, ...v })} />
        </div>
        <div style={{ gridColumn: '1/-1' }}>
          <label htmlFor="col-product-filter">Products in this collection ({form.productIds.length} selected)</label>
          <input id="col-product-filter" className="input" type="search" placeholder="Filter products…" value={pq} onChange={(e) => setPq(e.target.value)} />
          {products.length > 0 && <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn secondary small" style={{ minHeight: 44 }} disabled={shownProducts.length === 0 || shownSelected === shownProducts.length}
              onClick={selectShown}>Select shown ({shownProducts.length})</button>
            <button type="button" className="btn secondary small" style={{ minHeight: 44 }} disabled={shownSelected === 0}
              onClick={unselectShown}>Unselect shown</button>
            <span className="muted" style={{ fontSize: 12 }} aria-live="polite">
              {shownSelected} of {shownProducts.length} shown selected
              {hiddenSelected > 0 ? ` · ${hiddenSelected} more selected outside this filter (kept)` : ''}
              {shownWillMove > 0 ? ` · selecting shown moves ${shownWillMove} product(s) out of other collections` : ''}
            </span>
          </div>}
          <div style={{ maxHeight: 240, overflowY: 'auto', marginTop: 8, display: 'grid', gap: 6 }}>
            {products.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No products yet — add products first, then assign them here.</p>}
            {shownProducts.map((p) => {
              const elsewhere = p.collectionId && p.collectionId !== editing?.id;
              return <label key={p.id} className="row" style={{ gap: 10, fontWeight: 400, minHeight: 44, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 20, height: 20 }}
                  checked={form.productIds.includes(p.id)} onChange={() => toggleProduct(p.id)} />
                <span>{p.title}{p.status === 'draft' ? ' (draft — hidden from shoppers)' : p.status === 'archived' ? ' (in trash)' : ''}
                  {elsewhere && <span className="muted"> — currently in “{p.collection?.title || 'another collection'}”, selecting moves it here</span>}
                </span></label>;
            })}
            {products.length > 0 && shownProducts.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No products match that filter.</p>}
          </div>
        </div>
      </div>
      {err && <div className="error" role="alert" style={{ marginTop: 18 }}>{err}</div>}
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Save collection'}</button>
        <button type="button" className="btn secondary" disabled={busy === 'save'} onClick={closeForm}>Cancel</button>
        {/* Fresh blank form must not claim green "Saved"; status lives by Save. */}
        {(editing || dirty) && <SaveStatus dirty={dirty} busy={busy === 'save'} />}
      </div>
    </form>}

    {rowResult && !pageRows.some(c => c.id === rowResult.id) &&
      <div className={rowResult.ok ? 'success' : 'error'} role={rowResult.ok ? 'status' : 'alert'} style={{ marginBottom: 14 }}>{rowResult.text}</div>}
    <div className="card" style={{ padding: 8, overflowX:'visible' }}>
      {visible.length === 0
        ? <EmptyState compact bare kind="collections" filtered={items.length > 0}  />
        : <table><thead><tr><th>Image</th><th>Title</th><th>Products</th><th>Storefront</th><th>Actions</th></tr></thead>
          <tbody>{pageRows.map((c) => <tr key={c.id}>
            <td>{c.image ? <img src={c.image} alt={`${c.title} collection`} loading="lazy" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 10 }} /> : '—'}</td>
            <td><b>{c.title}</b><br /><span className="muted" style={{ fontSize: 12 }}>{c.slug}</span>
              {c.description ? <><br /><span className="muted" style={{ fontSize: 12 }}>{c.description.slice(0, 90)}{c.description.length > 90 ? '…' : ''}</span></> : null}</td>
            <td>{productCountOf(c) === 0 ? <span className="pill">Empty</span> : productCountOf(c)}</td>
            <td><a href={`/s/${slug}/collections/${c.slug}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 6px' }} aria-label={`View ${c.title} on storefront (opens in new tab)`}>View</a></td>
            <td><div className="row">
              <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy} aria-label={`Edit ${c.title}`} onClick={() => open(c)}>Edit</button>
              <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy} aria-label={`Duplicate ${c.title}`} onClick={() => duplicate(c)}>{busy === `dup-${c.id}` ? 'Duplicating…' : 'Duplicate'}</button>
              <button className="btn danger small" style={{ minHeight: 44 }} disabled={!!busy} aria-label={`Delete ${c.title}`} onClick={() => del(c)}>{busy === `del-${c.id}` ? 'Deleting…' : 'Delete'}</button>
            </div>
            {rowResult && rowResult.id === c.id &&
              <p role={rowResult.ok ? 'status' : 'alert'} style={{ margin:'8px 0 0', fontSize:13, fontWeight:650, ...(rowResult.ok ? {} : {color:'#b91c1c'}) }}>{rowResult.text}</p>}
            </td></tr>)}</tbody></table>}
    </div>
    <PanelPagination page={curPage} perPage={perPage} total={visible.length} label="Collections pages"
      onSelect={(pg, per) => { setPerPage(per); setPage(pg); }} />
  </div>;
}
