'use client';
// Saved segments + CSV import UI (FEATURE-PARITY §06 B2/B8/B11, A15).
// Rule builder with live preview count (evaluated client-side with the same
// engine the server uses), templates, duplicate/delete, segment CSV export.
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import {
  SEGMENT_FIELDS, SEGMENT_OPS, SEGMENT_TEMPLATES, evaluateSegment, segmentStats,
  type SegmentDef, type SegmentRule,
} from '@/lib/customer-segments';
import type { CustomerRow } from '@/lib/customers-list';

export type SavedSegment = { id: string; name: string; def: SegmentDef; count: number; revenue: number; share: number };

async function crm(slug: string, body: any) {
  const r = await fetch(`/api/dashboard/${slug}/crm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong.');
  return d;
}

export function CustomerSegmentsBar({ slug, rows, segments, activeId, onSelect, canManage, currency }: {
  slug: string; rows: CustomerRow[]; segments: SavedSegment[];
  activeId: string | null; onSelect: (id: string | null) => void;
  canManage: boolean; currency: string;
}) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [match, setMatch] = useState<'all' | 'any'>('all');
  const [rules, setRules] = useState<SegmentRule[]>([{ field: 'orders', op: '>=', value: '2' }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [importReport, setImportReport] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const def: SegmentDef = { match, rules };
  const preview = useMemo(() => {
    try {
      const members = rows.filter((r) => evaluateSegment(def, r as any));
      return segmentStats(members as any);
    } catch { return { count: 0, revenue: 0, avgSpent: 0, avgOrders: 0 }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, match, JSON.stringify(rules)]);

  function startNew(template?: (typeof SEGMENT_TEMPLATES)[number]) {
    setEditingId(null); setName(template?.name || '');
    setMatch(template?.def.match || 'all');
    setRules(template ? template.def.rules.map((r) => ({ ...r })) : [{ field: 'orders', op: '>=', value: '2' }]);
    setErr(''); setOpen(true);
  }
  function startEdit(s: SavedSegment) {
    setEditingId(s.id); setName(s.name); setMatch(s.def.match);
    setRules(s.def.rules.map((r) => ({ ...r }))); setErr(''); setOpen(true);
  }
  async function save() {
    if (busy) return; setBusy(true); setErr('');
    try {
      const d = await crm(slug, { action: editingId ? 'segment-update' : 'segment-create', id: editingId, name, def });
      toast.success(editingId ? 'Segment updated.' : 'Segment saved.');
      setOpen(false);
      if (d.data?.id) onSelect(d.data.id);
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function act(action: string, s: SavedSegment) {
    if (busy) return;
    if (action === 'segment-delete') {
      const ok = await confirmDialog({ title: `Delete segment “${s.name}”?`,
        description: 'Customers are not deleted — only this saved filter.',
        confirmLabel: 'Delete segment', cancelLabel: 'Keep', danger: true });
      if (!ok) return;
    }
    setBusy(true); setErr('');
    try {
      await crm(slug, { action, id: s.id });
      if (action === 'segment-delete' && activeId === s.id) onSelect(null);
      toast.success(action === 'segment-delete' ? 'Segment deleted.' : 'Segment duplicated.');
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  async function importFile(file: File) {
    if (busy) return; setBusy(true); setErr(''); setImportReport('');
    try {
      if (file.size > 2_000_000) throw new Error('CSV file is too large (max 2 MB).');
      const csv = await file.text();
      const d = await crm(slug, { action: 'import', csv });
      setImportReport(`Import done: ${d.created} created, ${d.updated} updated` +
        (d.duplicates ? `, ${d.duplicates} duplicate row(s) merged` : '') +
        (d.errors?.length ? `. Skipped: ${d.errors.join(' ')}` : '.'));
      toast.success('Customers imported.');
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const setRule = (i: number, patch: Partial<SegmentRule>) =>
    setRules(rules.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ fontSize: 14 }}>Segments</b>
        {segments.map((s) => (
          <span key={s.id} className="row" style={{ gap: 2, alignItems: 'center' }}>
            <button aria-pressed={activeId === s.id} onClick={() => onSelect(activeId === s.id ? null : s.id)}
              className="pill" title={`${s.count} customers (${s.share}%) · ${currency} ${Math.round(s.revenue).toLocaleString()} revenue`}
              style={activeId === s.id ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : undefined}>
              {s.name} · {s.count}
            </button>
            {canManage && <>
              <button className="btn secondary small" aria-label={`Edit ${s.name}`} onClick={() => startEdit(s)}>Edit</button>
              <button className="btn secondary small" aria-label={`Duplicate ${s.name}`} disabled={busy} onClick={() => act('segment-duplicate', s)}>Copy</button>
              <a className="btn secondary small" href={`/api/dashboard/${slug}/crm?export=csv&segmentId=${s.id}`}>CSV</a>
              <button className="btn danger small" aria-label={`Delete ${s.name}`} disabled={busy} onClick={() => act('segment-delete', s)}>×</button>
            </>}
          </span>
        ))}
        {canManage && <button className="btn secondary small" onClick={() => (open ? setOpen(false) : startNew())}>
          {open ? 'Close builder' : '+ New segment'}</button>}
        {canManage && <>
          <button className="btn secondary small" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Working…' : 'Import CSV'}</button>
          <a className="btn secondary small" href={`/api/dashboard/${slug}/crm?template=csv`}>Template</a>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden aria-label="Import customers CSV"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        </>}
      </div>
      {err && <div className="error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
      {importReport && <p className="muted" role="status" style={{ marginTop: 10 }}>{importReport}</p>}

      {open && canManage && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit segment' : 'New segment'}</h3>
          {!editingId && <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {SEGMENT_TEMPLATES.map((t) => (
              <button key={t.name} className="pill" onClick={() => startNew(t)}>{t.name}</button>
            ))}
          </div>}
          <div className="form-grid">
            <div><label>Segment name</label>
              <input className="input" value={name} maxLength={80} placeholder="e.g. Lahore repeat buyers"
                onChange={(e) => setName(e.target.value)} /></div>
            <div><label>Match</label>
              <CustomSelect className="input" aria-label="Match all or any rule" value={match}
                onChange={(e: any) => setMatch(e.target.value)}>
                <option value="all">All rules (AND)</option>
                <option value="any">Any rule (OR)</option>
              </CustomSelect></div>
          </div>
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {rules.map((r, i) => (
              <div key={i} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <CustomSelect className="input" aria-label="Rule field" style={{ width: 210 }} value={r.field}
                  onChange={(e: any) => setRule(i, { field: e.target.value })}>
                  {SEGMENT_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </CustomSelect>
                <CustomSelect className="input" aria-label="Rule operator" style={{ width: 130 }} value={r.op}
                  onChange={(e: any) => setRule(i, { op: e.target.value })}>
                  {SEGMENT_OPS.map((op) => <option key={op} value={op}>{op}</option>)}
                </CustomSelect>
                <input className="input" aria-label="Rule value" style={{ width: 180 }} value={r.value}
                  onChange={(e) => setRule(i, { value: e.target.value })} />
                {rules.length > 1 && <button className="btn danger small" aria-label="Remove rule"
                  onClick={() => setRules(rules.filter((_, n) => n !== i))}>×</button>}
              </div>
            ))}
          </div>
          <p className="muted" aria-live="polite" style={{ marginTop: 12 }}>
            Preview: <b>{preview.count}</b> of {rows.length} customers · {currency} {Math.round(preview.revenue).toLocaleString()} revenue
            {preview.count ? ` · avg ${currency} ${Math.round(preview.avgSpent).toLocaleString()} / customer` : ''}
          </p>
          <div className="row" style={{ gap: 8 }}>
            {rules.length < 10 && <button className="btn secondary" onClick={() => setRules([...rules, { field: 'tag', op: '=', value: '' }])}>+ Rule</button>}
            <button className="btn" disabled={busy || !name.trim()} onClick={save}>{busy ? 'Saving…' : 'Save segment'}</button>
            <button className="btn secondary" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
