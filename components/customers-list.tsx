'use client';
import CustomSelect from './custom-select';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { CustomerSegmentsBar, type SavedSegment } from './customer-segments-ui';
import { evaluateSegment } from '@/lib/customer-segments';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { money } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import styles from './customers-list.module.css';
import { PanelPagination } from '@/components/panel-pagination';
import { SaveStatus } from './save-status';
import { useUnsavedGuard } from './use-unsaved-guard';
import {
  CustomerRow, CustomerSegment, CustomerSort, SEGMENT_LABELS, CUSTOMERS_PAGE_SIZE,
  customerSegment, filterCustomers, sortCustomers, customersCsv, initials,
} from '@/lib/customers-list';

const SEGMENTS: CustomerSegment[] = ['all', 'new', 'repeat', 'vip', 'at-risk', 'no-orders'];
const SORTS: { key: CustomerSort; label: string }[] = [
  { key: 'recent', label: 'Newest first' }, { key: 'spent', label: 'Highest spend' },
  { key: 'orders', label: 'Most orders' }, { key: 'last-order', label: 'Last order' },
  { key: 'points', label: 'Loyalty points' }, { key: 'name', label: 'Name A-Z' },
];
const FIELDS = [
  { key: 'name', label: 'Name' }, { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Phone' }, { key: 'address', label: 'Address' }, { key: 'city', label: 'City' },
] as const;
const B44={minHeight:44} as const;
const plainStatus=(s:string)=>String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : '—');

export default function CustomersList({ slug, rows, currency, canExport = false, segments = [] }: { slug: string; rows: CustomerRow[]; currency: string; canExport?: boolean; segments?: SavedSegment[] }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [perPage, setPerPage] = useState(CUSTOMERS_PAGE_SIZE);
  const [q, setQ] = useState(''); const [segment, setSegment] = useState<CustomerSegment>('all');
  const [sort, setSort] = useState<CustomerSort>('recent'); const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CustomerRow | null>(null); const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [err, setErrState] = useState<{zone:'form'|'bulk'|'list';msg:string}>({zone:'list',msg:''});
  const setErr=(msg:string,zone:'form'|'bulk'|'list'='list')=>setErrState({zone,msg});
  const [busy, setBusy] = useState(false);
  // busy is set only after confirm dialogs (delete/block): a
  // double-tap queued two dialogs and confirming both ran twice.
  const actingRef = useRef(false);
  const formCurRef = useRef(''); formCurRef.current = JSON.stringify(form);
  const triggerRef = useRef<HTMLElement | null>(null); // focus returns here on form close
  const [savedId, setSavedId] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTag, setBulkTag] = useState('');
  const allTags = useMemo(() => [...new Set(rows.flatMap((r) => r.tags || []))].sort(), [rows]);
  const activeSaved = segments.find((x) => x.id === savedId) || null;

  const counts = useMemo(() => {
    const c: Record<CustomerSegment, number> = { all: rows.length, new: 0, repeat: 0, vip: 0, 'at-risk': 0, 'no-orders': 0 };
    for (const r of rows) c[customerSegment(r)]++;
    return c;
  }, [rows]);
  const visible = useMemo(() => {
    let out = filterCustomers(rows, q, segment);
    if (activeSaved) out = out.filter((r) => evaluateSegment(activeSaved.def, r as any));
    if (tagFilter) out = out.filter((r) => (r.tags || []).some((t) => t.toLowerCase() === tagFilter.toLowerCase()));
    return sortCustomers(out, sort);
  }, [rows, q, segment, sort, activeSaved, tagFilter]);
  const pages = Math.max(1, Math.ceil(visible.length / perPage));
  const cur = Math.min(page, pages);
  const pageRows = visible.slice((cur - 1) * perPage, cur * perPage);
  const totalSpent = rows.reduce((s, r) => s + r.totalSpent, 0);
  const buyers = rows.filter((r) => r.ordersCount > 0).length;

  const [formSnap, setFormSnap] = useState('');
  const formDirty = showForm && JSON.stringify(form) !== formSnap;
  // Sidebar/bottom-nav leave used to discard the typed customer form and
  // a half-typed bulk tag silently (only in-page Cancel/switch asked).
  useUnsavedGuard(formDirty||!!bulkTag.trim(),'customer changes');
  const discardFormOk = async () => !formDirty || confirmDialog({
    title: 'Discard unsaved customer changes?', danger: true,
    description: 'What you typed in the customer form has not been saved.',
    confirmLabel: 'Discard', cancelLabel: 'Keep editing' });
  async function openForm(c?: CustomerRow, ev?: any) {
    if (actingRef.current) return; // a save finishing would close this new form
    if (ev?.currentTarget) triggerRef.current = ev.currentTarget;
    if (!(await discardFormOk())) return;
    const next = Object.fromEntries(FIELDS.map((f) => [f.key, c ? String(c[f.key] ?? '') : '']));
    setForm(next); setFormSnap(JSON.stringify(next));
    setEditing(c || null); setShowForm(true); setErr('');
    // Form sits above the table: Edit on a low row looked like a no-op.
    requestAnimationFrame(()=>document.getElementById('cust-form')
     ?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  async function closeForm() { if (actingRef.current) return;
    if (await discardFormOk()) { setShowForm(false); setEditing(null); triggerRef.current?.focus?.(); } }
  // Adding with an email that already exists silently overwrites that
  // customer on the server (upsert) — name it and block instead.
  const dupEmail = showForm && form.email?.trim()
    ? rows.find((r) => r.id !== editing?.id && r.email.toLowerCase() === form.email.trim().toLowerCase()) : null;
  const emailBad = showForm && !!form.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (actingRef.current) return; actingRef.current = true;
    try {
    if (!form.name?.trim() || !form.email?.trim() || dupEmail || emailBad) {
      document.getElementById(!form.name?.trim() ? 'cust-name' : 'cust-email')?.focus(); return; }
    setErr('','form'); setBusy(true);
    const sentForm = JSON.stringify(form); const wasEditing = !!editing;
    const url = editing ? `/api/dashboard/${slug}/customers/${editing.id}` : `/api/dashboard/${slug}/customers`;
    try {
      const r = await fetch(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: sentForm });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok !== false) { setFormSnap(sentForm);
        // Typing during the save was eaten by closing the form.
        if (formCurRef.current === sentForm) { setShowForm(false); setEditing(null);
          toast.success(wasEditing ? 'Customer updated.' : 'Customer added.');
          requestAnimationFrame(() => triggerRef.current?.focus?.()); }
        else toast.success('Customer saved — your newer edits are not saved yet.');
        router.refresh(); }
      else setErr(humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Customer update',dataSafe:'Nothing was saved — your edits are still here.'}),'form');
    } catch {
      // Network failure: keep the form (and typed values) open so the seller can retry.
      setErr('Could not reach the server. Check your connection and try again.','form');
    } finally { setBusy(false); }
    } finally { actingRef.current = false; }
  }
  async function del(c: CustomerRow) {
    if (busy || actingRef.current) return; actingRef.current = true;
    try {
    const openHere = showForm && editing?.id === c.id;
    const ok = await confirmDialog({ title: `Delete ${c.name}?`,
      description: 'Their past orders stay, unlinked from this customer. This cannot be undone.'
        + (openHere ? (formDirty ? ' Your unsaved edits to them in the form will be discarded and the form will close.' : ' The edit form open above will close.') : ''),
      confirmLabel: 'Delete customer', cancelLabel: 'Keep customer', danger: true });
    if (!ok) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${c.id}`, { method: 'DELETE' });
      const dd = await r.json().catch(() => ({}));
      if (r.ok && dd?.ok !== false) {
        if (openId === c.id) setOpenId(null);
        if (editing?.id === c.id) { setEditing(null); setShowForm(false); }
        // A deleted id left in the selection kept a ghost bulk bar
        // ("1 selected", hidden) acting on a customer who is gone.
        setSelected((s) => { const n = new Set(s); n.delete(c.id); return n; });
        toast.success('Customer deleted.'); router.refresh();
      } else {
        setErr(humanError({status:r.status,server:typeof dd?.error==='string'?dd.error:typeof dd?.message==='string'?dd.message:undefined,action:'Customer update',dataSafe:'The customer was not deleted.'}));
      }
    } catch {
      setErr('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
    } finally { actingRef.current = false; }
  }
  async function bulkTagApply(mode: 'add' | 'remove') {
    if (actingRef.current || !selected.size || !bulkTag.trim()) return; actingRef.current = true;
    const sentIds = [...selected]; const sentTag = bulkTag;
    setBusy(true); setErr('','bulk');
    try {
      const r = await fetch(`/api/dashboard/${slug}/crm`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk-tag', ids: sentIds, tags: sentTag, mode }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Customer update',dataSafe:'Nothing was tagged.'}));
      toast.success(`${mode === 'add' ? 'Tagged' : 'Untagged'} ${Number.isFinite(d.updated) ? d.updated : sentIds.length} customer(s).`);
      // Clear only what was sent: selections/tag typed during the save
      // were wiped by a blanket clear.
      setSelected((s) => new Set([...s].filter((id) => !sentIds.includes(id))));
      setBulkTag((t) => t === sentTag ? '' : t); router.refresh();
    } catch (e: any) { setErr(e?.message?.includes("didn't go through") ? e.message : NETWORK_ERROR('Tagging'),'bulk'); }
    finally { setBusy(false); actingRef.current = false; }
  }
  async function bulkStatusApply(status: 'blocked' | 'active') {
    if (busy || actingRef.current || !selected.size) return; actingRef.current = true;
    try {
    if (status === 'blocked' && !(await confirmDialog({
      title: `Block ${selected.size} customer(s)?`,
      description: 'Blocked customers cannot sign in or check out with their account; their live sessions are revoked. Past orders stay.',
      confirmLabel: 'Block customers', cancelLabel: 'Keep active', danger: true }))) return;
    setBusy(true); setErr('','bulk');
    const sentIds = [...selected];
    try {
      const r = await fetch(`/api/dashboard/${slug}/crm`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk-status', ids: sentIds, status }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:typeof d?.message==='string'?d.message:undefined,action:'Customer update',dataSafe:'Nobody was blocked or unblocked.'}));
      toast.success(`${status === 'blocked' ? 'Blocked' : 'Unblocked'} ${Number.isFinite(d.updated) ? d.updated : sentIds.length} customer(s).`);
      setSelected((s) => new Set([...s].filter((id) => !sentIds.includes(id)))); router.refresh();
    } catch (e: any) { setErr(e?.message?.includes("didn't go through") ? e.message : NETWORK_ERROR('Customer update'),'bulk'); } finally { setBusy(false); }
    } finally { actingRef.current = false; }
  }
  function exportCsv() {
    const blob = new Blob([customersCsv(visible)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `customers-${slug}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const reset = (fn: () => void) => () => { fn(); setPage(1); if (err.zone === 'list') setErr(''); };
  // Deselecting everyone hid the bulk bar but kept its typed tag:
  // the unsaved guard then warned over a field nobody could see.
  useEffect(() => { if (!selected.size && bulkTag) setBulkTag(''); }, [selected, bulkTag]);
  // Ghost selections: ids deleted/refreshed away stayed selected and
  // bulk actions acted on customers who no longer exist.
  useEffect(() => { const ids = new Set(rows.map((r) => r.id));
    setSelected((s) => { const n = new Set([...s].filter((id) => ids.has(id))); return n.size === s.size ? s : n; });
    if (openId && !ids.has(openId)) setOpenId(null);
    if (savedId && !segments.some((x) => x.id === savedId)) setSavedId(null);
  }, [rows, segments]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(170px,100%),1fr))', gap: 14, margin: '16px 0' }}>
        {[
          ['Total customers', String(rows.length)], ['Buyers', String(buyers)],
          ['Customer revenue', money(totalSpent, currency)],
          ['Avg spend / buyer', money(buyers ? totalSpent / buyers : 0, currency)],
        ].map(([label, value], i) => (
          <div key={label} className={`card kpi ${styles.kpi}`} style={{ animationDelay: `${i * 70}ms` }}>
            <span className="muted">{label}</span><b>{value}</b>
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 8, flexWrap:'wrap', overflowX:'visible', width: '100%', marginBottom: 12, paddingBottom: 2 }}>
        {SEGMENTS.map((s) => (
          <button key={s} onClick={reset(() => setSegment(s))} aria-pressed={segment === s}
            className={`pill ${styles.segment} ${segment === s ? styles.segmentActive : ''}`}>
            {SEGMENT_LABELS[s]} · {counts[s]}
          </button>
        ))}
      </div>

      <CustomerSegmentsBar slug={slug} rows={rows} segments={segments} activeId={savedId}
        onSelect={(id) => { setSavedId(id); setPage(1); }} canManage={canExport} currency={currency} />
      {allTags.length > 0 && <div className="row" style={{ gap: 6, flexWrap:'wrap', overflowX:'visible', width: '100%', marginBottom: 12, paddingBottom: 2 }}>
        <span className="muted" style={{ fontSize: 13 }}>Tags:</span>
        {allTags.map((t) => <button key={t} aria-pressed={tagFilter === t} className="pill"
          style={{minHeight:44,padding:'8px 14px',cursor:'pointer',...(tagFilter === t ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : {})}}
          onClick={() => { setTagFilter(tagFilter === t ? '' : t); setPage(1); if (err.zone === 'list') setErr(''); }}>{t}</button>)}
      </div>}
      {selected.size > 0 && <div className="card row" style={{ gap: 8, flexWrap:'wrap', overflowX:'visible', width: '100%', marginBottom: 12, alignItems: 'center' }}>
        <b>{selected.size} selected</b>
        {[...selected].some((id) => !visible.some((c) => c.id === id)) &&
          <span className="muted" style={{ fontSize: 13 }}>includes customers hidden by the current search/filters</span>}
        <input className="input" style={{ width: 200 }} placeholder="Tag(s), comma separated" value={bulkTag}
          onChange={(e) => { setBulkTag(e.target.value); if (err.zone === 'bulk') setErr(''); }} aria-label="Bulk tag" />
        <button className="btn secondary small" style={B44} disabled={busy || !bulkTag.trim()} onClick={() => bulkTagApply('add')}>Add tag</button>
        <button className="btn secondary small" style={B44} disabled={busy || !bulkTag.trim()} onClick={() => bulkTagApply('remove')}>Remove tag</button>
        {canExport && <a className="btn secondary small" style={{...B44,display:'inline-flex',alignItems:'center'}} href={`/api/dashboard/${slug}/crm?export=csv&ids=${[...selected].join(',')}`}>Export selected CSV</a>}
        <button className="btn secondary small" style={B44} disabled={busy} onClick={() => bulkStatusApply('blocked')}>Block</button>
        <button className="btn secondary small" style={B44} disabled={busy} onClick={() => bulkStatusApply('active')}>Unblock</button>
        <button className="btn secondary small" style={B44} onClick={() => { setSelected(new Set()); setBulkTag(''); if (err.zone === 'bulk') setErr(''); }}>Clear</button>
        {err.zone==='bulk'&&err.msg&&<div className="error" role="alert" style={{flexBasis:'100%'}}>{err.msg}</div>}
      </div>}
      <div className="row between" style={{ gap: 10, flexWrap:'wrap', width: '100%', marginBottom: 14 }}>
        <div className={styles.searchWrap}>
          <input className="input" type="search" aria-label="Search customers" placeholder="Search name, email, phone, city…"
            value={q} onChange={(e) => { setQ(e.target.value); setPage(1); if (err.zone === 'list') setErr(''); }} />
          {q && <button type="button" className={styles.clearBtn} aria-label="Clear search"
            onClick={() => { setQ(''); setPage(1); }}>×</button>}
        </div>
        <div className="row" style={{ gap: 8, flexWrap:'wrap', width: 'auto' }}>
          <CustomSelect className="input" aria-label="Sort customers" style={{ width: 180 }} value={sort} onChange={(e) => { setSort(e.target.value as CustomerSort); setPage(1); if (err.zone === 'list') setErr(''); }}>
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </CustomSelect>
          {canExport&&<button className="btn secondary" style={B44} onClick={exportCsv} disabled={!visible.length}>Export shown CSV ({visible.length})</button>}
          <button className="btn" style={B44} disabled={busy} onClick={(e) => openForm(undefined, e)}>Add customer</button>
        </div>
      </div>
      {err.zone==='list'&&err.msg && <div className="error" role="alert">{err.msg}</div>}

      {showForm && (
        <form className={`card ${styles.formCard}`} id="cust-form" onSubmit={save} noValidate style={{ marginBottom: 20, scrollMarginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{editing ? `Edit ${editing.name}` : 'New customer'}</h3>
          <div className="form-grid">
            {FIELDS.map((f) => {
              const fieldErr = !formDirty ? '' : f.key==='name' && !form.name?.trim() ? 'Give the customer a name first.'
                : f.key==='email' ? (dupEmail ? `A customer with this email already exists (${dupEmail.name}). Saving would overwrite their details — close this and use Edit on their row instead.`
                  : emailBad ? "That email doesn't look complete — check it before saving."
                  : !form.email?.trim() ? 'An email is needed to save this customer.' : '') : '';
              return (
              <div key={f.key}><label htmlFor={`cust-${f.key}`}>{f.label}</label>
                <input id={`cust-${f.key}`} className="input" type={'type' in f ? f.type : 'text'} required={f.key === 'name' || f.key === 'email'}
                  aria-invalid={!!fieldErr} aria-describedby={fieldErr?`cust-${f.key}-err`:undefined}
                  autoComplete={f.key==='email'?'email':f.key==='phone'?'tel':f.key==='name'?'name':f.key==='city'?'address-level2':'street-address'}
                  value={form[f.key] || ''} onChange={(e) => { setForm({ ...form, [f.key]: e.target.value }); if (err.zone === 'form') setErr(''); }} />
                {fieldErr&&<p id={`cust-${f.key}-err`} role="alert" style={{color:'#b91c1c',fontSize:13,margin:'6px 0 0'}}>{fieldErr}</p>}
              </div>);})}
          </div>
          {err.zone==='form'&&err.msg&&<div className="error" role="alert" style={{marginTop:14}}>{err.msg}</div>}
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn" style={B44} disabled={busy || !formDirty || !!dupEmail || emailBad}>{busy ? 'Saving…' : 'Save'}</button>
            {(editing||formDirty)&&<SaveStatus dirty={formDirty} busy={busy} />}
            <button type="button" className="btn secondary" style={B44} disabled={busy} onClick={closeForm}>Cancel</button>
          </div>
        </form>
      )}

      <div className={`card ${styles.tableCard}`} style={{ padding: 8, overflowX:'visible' }}>
        {pageRows.length === 0 ? (
          <><EmptyState compact bare kind="customers" filtered={rows.length > 0} />
          {rows.length > 0 && <div style={{ textAlign: 'center', paddingBottom: 14 }}>
            <button className="btn secondary" style={B44} onClick={() => {
              setQ(''); setSegment('all'); setSavedId(null); setTagFilter(''); setPage(1);
            }}>Clear search &amp; filters</button></div>}</>
        ) : (
          <table>
            <thead><tr>
              <th><input type="checkbox" style={{width:22,height:22,margin:11}} aria-label="Select all shown" checked={pageRows.length > 0 && pageRows.every((c) => selected.has(c.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...pageRows.map((c) => c.id)]) : new Set([...selected].filter((id) => !pageRows.some((c) => c.id === id))))} /></th>
              <th>Customer</th><th>Contact</th><th>City</th><th>Segment</th><th>Tags</th><th>Orders</th>
              <th>Total spent</th><th>Avg order</th><th>Points</th><th>Last order</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {pageRows.map((c, i) => (
                <Fragment key={c.id}>
                  <tr className={styles.row} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                    <td><input type="checkbox" style={{width:22,height:22,margin:11}} aria-label={`Select ${c.name}`} checked={selected.has(c.id)}
                      onChange={(e) => { const n = new Set(selected); if (e.target.checked) n.add(c.id); else n.delete(c.id); setSelected(n); }} /></td>
                    <td><div className="row" style={{ gap: 10 }}>
                      <span aria-hidden className={styles.avatar}>{initials(c.name)}</span>
                      <span><Link href={`/dashboard/${slug}/customers/${c.id}`} style={{display:'inline-flex',alignItems:'center',minHeight:44}}><b>{c.name}</b></Link><br /><span className="muted" style={{ fontSize: 12 }}>since {fmtDate(c.createdAt)}</span></span>
                    </div></td>
                    <td data-label="Contact">{c.email}{c.phone && <><br /><span className="muted">{c.phone}</span></>}</td>
                    <td data-label="City">{c.city || '—'}</td>
                    <td data-label="Segment"><span className="pill">{SEGMENT_LABELS[customerSegment(c)]}</span></td>
                    <td data-label="Tags">{(c.tags || []).length ? c.tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4 }}>{t}</span>) : '—'}</td>
                    <td data-label="Orders">{c.ordersCount}{c.cancelledCount > 0 && <span className="muted"> (+{c.cancelledCount} cancelled)</span>}</td>
                    <td data-label="Total spent"><b>{money(c.totalSpent, currency)}</b></td>
                    <td data-label="Avg order">{c.ordersCount ? money(c.avgOrder, currency) : '—'}</td>
                    <td data-label="Points">{c.points}</td>
                    <td data-label="Last order">{fmtDate(c.lastOrderAt)}</td>
                    <td><div className="row" style={{ gap: 6 }}>
                      <button className="btn secondary small" style={B44} aria-expanded={openId === c.id} onClick={() => setOpenId(openId === c.id ? null : c.id)}>
                        {openId === c.id ? 'Hide' : 'History'}
                      </button>
                      <button className="btn secondary small" style={B44} disabled={busy} onClick={(e) => openForm(c, e)}>Edit</button>
                      <button className="btn danger small" style={B44} disabled={busy} onClick={() => del(c)}>Delete</button>
                    </div></td>
                  </tr>
                  {openId === c.id && (
                    <tr key={c.id + '-history'}><td colSpan={12} className={styles.historyCell}>
                      <div style={{ padding: '6px 10px' }}>
                        <b>Recent orders</b>
                        {c.address && <span className="muted"> · {c.address}{c.city ? `, ${c.city}` : ''}</span>}
                        {c.recentOrders.length === 0
                          ? <p className="muted">No orders yet.</p>
                          : <ul style={{ margin: '8px 0', paddingLeft: 18 }}>
                              {c.recentOrders.map((o) => (
                                <li key={o.id}>
                                  <Link href={`/dashboard/${slug}/orders/${o.id}`} className={styles.orderLink}>{o.number}</Link>
                                  {' '}· <span className="pill">{plainStatus(o.status)}</span> · {money(o.total, currency)} · {fmtDate(o.createdAt)}
                                </li>
                              ))}
                            </ul>}
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <PanelPagination page={cur} perPage={perPage} total={visible.length} label="Customers pages"
        onSelect={(p, per) => { setPerPage(per); setPage(p); if (err.zone === 'list') setErr(''); }} />
    </div>
  );
}
