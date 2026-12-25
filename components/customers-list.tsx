'use client';
import CustomSelect from './custom-select';
import { Fragment, useMemo, useState } from 'react';
import { CustomerSegmentsBar, type SavedSegment } from './customer-segments-ui';
import { evaluateSegment } from '@/lib/customer-segments';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { money } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import styles from './customers-list.module.css';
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
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

export default function CustomersList({ slug, rows, currency, canExport = false, segments = [] }: { slug: string; rows: CustomerRow[]; currency: string; canExport?: boolean; segments?: SavedSegment[] }) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [q, setQ] = useState(''); const [segment, setSegment] = useState<CustomerSegment>('all');
  const [sort, setSort] = useState<CustomerSort>('recent'); const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CustomerRow | null>(null); const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({}); const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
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
  const pages = Math.max(1, Math.ceil(visible.length / CUSTOMERS_PAGE_SIZE));
  const cur = Math.min(page, pages);
  const pageRows = visible.slice((cur - 1) * CUSTOMERS_PAGE_SIZE, cur * CUSTOMERS_PAGE_SIZE);
  const totalSpent = rows.reduce((s, r) => s + r.totalSpent, 0);
  const buyers = rows.filter((r) => r.ordersCount > 0).length;

  function openForm(c?: CustomerRow) {
    setForm(Object.fromEntries(FIELDS.map((f) => [f.key, c ? String(c[f.key] ?? '') : ''])));
    setEditing(c || null); setShowForm(true); setErr('');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setErr(''); setBusy(true);
    const url = editing ? `/api/dashboard/${slug}/customers/${editing.id}` : `/api/dashboard/${slug}/customers`;
    try {
      const r = await fetch(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setShowForm(false); setEditing(null); toast.success(editing ? 'Customer updated.' : 'Customer added.'); router.refresh(); }
      else setErr(d.error || 'Failed to save');
    } catch {
      // Network failure: keep the form (and typed values) open so the seller can retry.
      setErr('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
  }
  async function del(c: CustomerRow) {
    if (busy) return;
    const ok = await confirmDialog({ title: `Delete ${c.name}?`,
      description: 'Their past orders stay, unlinked from this customer. This cannot be undone.',
      confirmLabel: 'Delete customer', cancelLabel: 'Keep customer', danger: true });
    if (!ok) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/customers/${c.id}`, { method: 'DELETE' });
      if (r.ok) {
        if (openId === c.id) setOpenId(null);
        if (editing?.id === c.id) { setEditing(null); setShowForm(false); }
        toast.success('Customer deleted.'); router.refresh();
      } else {
        const d = await r.json().catch(() => ({}));
        setErr(d.error || 'Delete failed. Please try again.');
      }
    } catch {
      setErr('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
  }
  async function bulkTagApply(mode: 'add' | 'remove') {
    if (busy || !selected.size || !bulkTag.trim()) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/crm`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk-tag', ids: [...selected], tags: bulkTag, mode }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Bulk tag failed.');
      toast.success(`${mode === 'add' ? 'Tagged' : 'Untagged'} ${d.updated} customer(s).`);
      setSelected(new Set()); setBulkTag(''); router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function bulkStatusApply(status: 'blocked' | 'active') {
    if (busy || !selected.size) return;
    if (status === 'blocked' && !(await confirmDialog({
      title: `Block ${selected.size} customer(s)?`,
      description: 'Blocked customers cannot sign in or check out with their account; their live sessions are revoked. Past orders stay.',
      confirmLabel: 'Block customers', cancelLabel: 'Keep active', danger: true }))) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/crm`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk-status', ids: [...selected], status }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Bulk update failed.');
      toast.success(`${status === 'blocked' ? 'Blocked' : 'Unblocked'} ${d.updated} customer(s).`);
      setSelected(new Set()); router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  function exportCsv() {
    const blob = new Blob([customersCsv(visible)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `customers-${slug}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const reset = (fn: () => void) => () => { fn(); setPage(1); };

  return (
    <div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(170px,100%),1fr))', gap: 14, margin: '16px 0' }}>
        {[
          ['Total customers', String(rows.length)], ['Buyers', String(buyers)],
          ['Repeat + VIP', String(counts.repeat + counts.vip)],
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
          style={tagFilter === t ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : undefined}
          onClick={() => { setTagFilter(tagFilter === t ? '' : t); setPage(1); }}>{t}</button>)}
      </div>}
      {selected.size > 0 && <div className="card row" style={{ gap: 8, flexWrap:'wrap', overflowX:'visible', width: '100%', marginBottom: 12, alignItems: 'center' }}>
        <b>{selected.size} selected</b>
        <input className="input" style={{ width: 200 }} placeholder="Tag(s), comma separated" value={bulkTag}
          onChange={(e) => setBulkTag(e.target.value)} aria-label="Bulk tag" />
        <button className="btn secondary small" disabled={busy || !bulkTag.trim()} onClick={() => bulkTagApply('add')}>Add tag</button>
        <button className="btn secondary small" disabled={busy || !bulkTag.trim()} onClick={() => bulkTagApply('remove')}>Remove tag</button>
        {canExport && <a className="btn secondary small" href={`/api/dashboard/${slug}/crm?export=csv&ids=${[...selected].join(',')}`}>Export selected CSV</a>}
        <button className="btn secondary small" disabled={busy} onClick={() => bulkStatusApply('blocked')}>Block</button>
        <button className="btn secondary small" disabled={busy} onClick={() => bulkStatusApply('active')}>Unblock</button>
        <button className="btn secondary small" onClick={() => setSelected(new Set())}>Clear</button>
      </div>}
      <div className="row between" style={{ gap: 10, flexWrap:'wrap', width: '100%', marginBottom: 14 }}>
        <div className={styles.searchWrap}>
          <input className="input" type="search" aria-label="Search customers" placeholder="Search name, email, phone, city…"
            value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          {q && <button type="button" className={styles.clearBtn} aria-label="Clear search"
            onClick={() => { setQ(''); setPage(1); }}>×</button>}
        </div>
        <div className="row" style={{ gap: 8, flexWrap:'wrap', width: 'auto' }}>
          <CustomSelect className="input" aria-label="Sort customers" style={{ width: 180 }} value={sort} onChange={(e) => setSort(e.target.value as CustomerSort)}>
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </CustomSelect>
          {canExport&&<button className="btn secondary" onClick={exportCsv} disabled={!visible.length}>Export CSV</button>}
          <button className="btn" onClick={() => openForm()}>Add customer</button>
        </div>
      </div>
      {err && !showForm && <div className="error" role="alert">{err}</div>}
      <p className={`muted ${styles.resultCount}`} aria-live="polite" style={{ margin: '0 0 10px' }}>{visible.length} of {rows.length} customers shown{segment !== 'all' ? ` · ${SEGMENT_LABELS[segment]}` : ''}{q ? ` · matching “${q}”` : ''}</p>

      {showForm && (
        <form className={`card ${styles.formCard}`} onSubmit={save} style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>{editing ? `Edit ${editing.name}` : 'New customer'}</h3>
          {err && <div className="error">{err}</div>}
          <div className="form-grid">
            {FIELDS.map((f) => (
              <div key={f.key}><label>{f.label}</label>
                <input className="input" type={'type' in f ? f.type : 'text'} required={f.key === 'name' || f.key === 'email'}
                  value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn secondary" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className={`card ${styles.tableCard}`} style={{ padding: 8, overflowX:'visible' }}>
        {pageRows.length === 0 ? (
          <EmptyState compact bare kind="customers" filtered={rows.length > 0}
            action={rows.length === 0 ? { label: 'Add customer', onClick: () => openForm() } : undefined} />
        ) : (
          <table>
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all shown" checked={pageRows.length > 0 && pageRows.every((c) => selected.has(c.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...pageRows.map((c) => c.id)]) : new Set([...selected].filter((id) => !pageRows.some((c) => c.id === id))))} /></th>
              <th>Customer</th><th>Contact</th><th>City</th><th>Segment</th><th>Tags</th><th>Orders</th>
              <th>Total spent</th><th>Avg order</th><th>Points</th><th>Last order</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {pageRows.map((c, i) => (
                <Fragment key={c.id}>
                  <tr className={styles.row} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                    <td><input type="checkbox" aria-label={`Select ${c.name}`} checked={selected.has(c.id)}
                      onChange={(e) => { const n = new Set(selected); if (e.target.checked) n.add(c.id); else n.delete(c.id); setSelected(n); }} /></td>
                    <td><div className="row" style={{ gap: 10 }}>
                      <span aria-hidden className={styles.avatar}>{initials(c.name)}</span>
                      <span><Link href={`/dashboard/${slug}/customers/${c.id}`}><b>{c.name}</b></Link><br /><span className="muted" style={{ fontSize: 12 }}>since {fmtDate(c.createdAt)}</span></span>
                    </div></td>
                    <td>{c.email}{c.phone && <><br /><span className="muted">{c.phone}</span></>}</td>
                    <td>{c.city || '—'}</td>
                    <td><span className="pill">{SEGMENT_LABELS[customerSegment(c)]}</span></td>
                    <td>{(c.tags || []).length ? c.tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4 }}>{t}</span>) : '—'}</td>
                    <td>{c.ordersCount}{c.cancelledCount > 0 && <span className="muted"> (+{c.cancelledCount} cancelled)</span>}</td>
                    <td><b>{money(c.totalSpent, currency)}</b></td>
                    <td>{c.ordersCount ? money(c.avgOrder, currency) : '—'}</td>
                    <td>{c.points}</td>
                    <td>{fmtDate(c.lastOrderAt)}</td>
                    <td><div className="row" style={{ gap: 6 }}>
                      <button className="btn secondary small" aria-expanded={openId === c.id} onClick={() => setOpenId(openId === c.id ? null : c.id)}>
                        {openId === c.id ? 'Hide' : 'History'}
                      </button>
                      <button className="btn secondary small" onClick={() => openForm(c)}>Edit</button>
                      <button className="btn danger small" disabled={busy} onClick={() => del(c)}>Delete</button>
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
                                  {' '}· <span className="pill">{o.status}</span> · {money(o.total, currency)} · {fmtDate(o.createdAt)}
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

      {pages > 1 && (
        <div className="row between" style={{ marginTop: 14 }}>
          <span className="muted">{visible.length} customers · page {cur} of {pages}</span>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary small" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>← Prev</button>
            <button className="btn secondary small" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Next →</button>
          </div>
        </div>
      )}
    </div>
  );
}
