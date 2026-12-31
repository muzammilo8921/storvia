'use client';
// Saved segments + CSV import UI (FEATURE-PARITY §06 B2/B8/B11, A15).
// Rule builder with live preview count (evaluated client-side with the same
// engine the server uses), templates, duplicate/delete, segment CSV export.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import CustomSelect from './custom-select';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import {
  SEGMENT_FIELDS, SEGMENT_OPS, SEGMENT_TEMPLATES, evaluateSegment, segmentStats,
  type SegmentDef, type SegmentRule,
} from '@/lib/customer-segments';
import type { CustomerRow } from '@/lib/customers-list';
import { CsvImport } from './csv-import';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';

export type SavedSegment = { id: string; name: string; def: SegmentDef; count: number; revenue: number; share: number };

// Corrupt segments (null row, object name, missing/garbled def, NaN
// counts) crashed the bar or printed as fact (next57).
const cleanNum = (v: any, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(max, v) : 0;
function normSegments(v: any): SavedSegment[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>(); const out: SavedSegment[] = [];
  for (const s of v) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id || seen.has(s.id)) continue;
    if (typeof s.name !== 'string' || !s.name) continue;
    const rules = Array.isArray(s.def?.rules)
      ? s.def.rules.filter((r: any) => r && typeof r === 'object' &&
          typeof r.field === 'string' && typeof r.op === 'string' &&
          (typeof r.value === 'string' || typeof r.value === 'number'))
          .map((r: any) => ({ field: r.field, op: r.op, value: String(r.value) }))
      : [];
    seen.add(s.id);
    out.push({ id: s.id, name: s.name,
      def: { match: s.def?.match === 'any' ? 'any' : 'all', rules: rules.length ? rules : [{ field: 'orders', op: '>=', value: '2' }] },
      count: Math.floor(cleanNum(s.count)), revenue: cleanNum(s.revenue), share: Math.round(cleanNum(s.share, 100)) });
  }
  return out;
}

async function crm(slug: string, body: any) {
  let r: Response;
  try {
    r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/crm`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new Error(NETWORK_ERROR('Segment change')); }
  const d = await r.json().catch(() => ({}));
  // ok:'false' / empty-200 toasted "Segment updated/deleted" (CRM returns ok:true).
  if (!r.ok || d?.ok !== true) throw new Error(humanError({ status: r.status, server: d.error,
    action: 'Segment change', dataSafe: 'Your saved segments are unchanged.' }));
  return d;
}

export function CustomerSegmentsBar({ slug, rows, segments, activeId, onSelect, canManage, currency }: {
  slug: string; rows: CustomerRow[]; segments: SavedSegment[];
  activeId: string | null; onSelect: (id: string | null) => void;
  canManage: boolean; currency: string;
}) {
  const router = useRouter();
  const confirmDialog = useConfirm();
  const cleanSegments = normSegments(segments);
  const cleanRows = Array.isArray(rows) ? rows.filter((r: any) => r && typeof r === 'object') : [];
  // Ghost selection: the active segment is gone (deleted elsewhere), so
  // the list filtered to nobody with no pressed pill to clear it.
  useEffect(() => {
    if (activeId && !cleanSegments.some((s) => s.id === activeId)) onSelect(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, segments]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [match, setMatch] = useState<'all' | 'any'>('all');
  const [rules, setRules] = useState<SegmentRule[]>([{ field: 'orders', op: '>=', value: '2' }]);
  const [busy, setBusy] = useState(false);
  // First-tap lock incl. confirms (busy state was stale same-tick).
  const acting = useRef(false);
  const formRef = useRef(''); formRef.current = JSON.stringify({ editingId, name, match, rules });
  const [err, setErr] = useState(''); const [errZone, setErrZone] = useState<'list'|'builder'>('builder');
  const [snap, setSnap] = useState('');
  const newBtnRef = useRef<HTMLButtonElement>(null);
  // Builder opens below the pill row; on a phone Edit looked like a
  // dead tap. Land in the name field (next90).
  const focusBuilder = () => setTimeout(() => {
    const el = document.getElementById('seg-name') as HTMLInputElement | null;
    el?.scrollIntoView({ block: 'center' }); el?.focus(); el?.select(); }, 350);
  const focusNewBtn = () => requestAnimationFrame(() => {
    if (!document.activeElement || document.activeElement === document.body) newBtnRef.current?.focus(); });
  const builderDirty = open && JSON.stringify({ editingId, name, match, rules }) !== snap;
  // Sidebar/bottom-nav leave used to discard builder edits silently.
  useUnsavedGuard(builderDirty, 'segment changes');
  const discardOk = async () => !builderDirty || confirmDialog({
    title: 'Discard unsaved segment changes?', danger: true,
    description: 'What you typed in the builder has not been saved.',
    confirmLabel: 'Discard', cancelLabel: 'Keep editing' });

  const def: SegmentDef = { match, rules };
  const preview = useMemo(() => {
    try {
      const members = cleanRows.filter((r) => evaluateSegment(def, r as any));
      return segmentStats(members as any);
    } catch { return { count: 0, revenue: 0, avgSpent: 0, avgOrders: 0 }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanRows, match, JSON.stringify(rules)]);

  async function startNew(template?: (typeof SEGMENT_TEMPLATES)[number]) {
    if (acting.current) return; acting.current = true;
    try { if (!(await discardOk())) return;
    const next = { editingId: null, name: template?.name || '',
      match: template?.def.match || 'all' as const,
      rules: (template ? template.def.rules.map((r) => ({ ...r })) : [{ field: 'orders', op: '>=', value: '2' }]) as SegmentRule[] };
    setEditingId(next.editingId); setName(next.name); setMatch(next.match);
    setRules(next.rules); setSnap(JSON.stringify(next)); setErr(''); setOpen(true); focusBuilder();
    } finally { acting.current = false; }
  }
  async function startEdit(s: SavedSegment) {
    if (acting.current) return; acting.current = true;
    try { if (!(await discardOk())) return;
    const next = { editingId: s.id, name: s.name, match: s.def.match,
      rules: s.def.rules.map((r) => ({ ...r })) };
    setEditingId(next.editingId); setName(next.name); setMatch(next.match);
    setRules(next.rules); setSnap(JSON.stringify(next)); setErr(''); setOpen(true); focusBuilder();
    } finally { acting.current = false; }
  }
  async function closeBuilder() {
    if (acting.current) return; acting.current = true;
    try { if (await discardOk()) setOpen(false); } finally { acting.current = false; }
  }
  async function save() {
    if (acting.current) return; acting.current = true;
    setBusy(true); setErr(''); setErrZone('builder');
    const sent = formRef.current; const sentId = editingId;
    try {
      const d = await crm(slug, { action: editingId ? 'segment-update' : 'segment-create', id: editingId, name, def });
      /* Create echo must name the typed segment (server trims +
         slices to 80): "Someone Else" toasted saved, closed the
         builder and selected a ghost id (next76). Update returns
         ok-only in the real API (residual). */
      if (!editingId && !(typeof d.data?.id === 'string' && d.data.id
          && d.data.name === name.trim().slice(0, 80)
          && !cleanSegments.some((s) => s.id === d.data.id)))
        throw new Error('Save could not be confirmed — check the segment list before saving again, so you do not get two copies. Your typing is still here.');
      if (formRef.current !== sent) {
        // Typing during the save stays open and dirty, not eaten.
        setSnap(sent);
        if (!sentId && d.data?.id) setEditingId(d.data.id);
        toast.success('Segment saved — your newer edits are not saved yet.');
      } else {
        toast.success(editingId ? 'Segment updated.' : 'Segment saved.');
        setOpen(false); focusNewBtn();
      }
      if (d.data?.id) onSelect(d.data.id);
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); acting.current = false; }
  }
  async function act(action: string, s: SavedSegment) {
    if (acting.current) return; acting.current = true;
    const atTap = formRef.current;
    try {
    if (action === 'segment-delete') {
      const ok = await confirmDialog({ title: `Delete segment “${s.name}”?`,
        description: 'Customers are not deleted — only this saved filter.' +
          (editingId === s.id && builderDirty ? ' Your unsaved builder edits will be discarded.' : ''),
        confirmLabel: 'Delete segment', cancelLabel: 'Keep', danger: true });
      if (!ok) return;
    }
    setBusy(true); setErr(''); setErrZone('list');
    try {
      const d = await crm(slug, { action, id: s.id });
      /* Duplicate echo is "<name> copy" / "<name> copy N" (sliced
         80) with a new id — any other name read duplicated (next76). */
      const copyName = typeof d.data?.name === 'string'
        && (d.data.name === `${s.name} copy`.slice(0, 80)
          || d.data.name === `${s.name} copy 2`.slice(0, 80)
          || new RegExp('^' + `${s.name} copy`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\d+$').test(d.data.name));
      if (action === 'segment-duplicate' && !(typeof d.data?.id === 'string' && d.data.id
          && d.data.id !== s.id && copyName
          && !cleanSegments.some((x) => x.id === d.data.id)))
        throw new Error('Copy could not be confirmed — check the segment list before copying again.');
      if (action === 'segment-delete' && activeId === s.id) onSelect(null);
      // Deleting the segment open in the builder left it editing a ghost;
      // typing during the delete is kept as a new unsaved segment instead.
      if (action === 'segment-delete' && editingId === s.id) {
        if (formRef.current !== atTap) { setEditingId(null); setSnap(''); }
        else { setOpen(false); setEditingId(null); }
      }
      toast.success(action === 'segment-delete' ? 'Segment deleted.' : 'Segment duplicated.');
      // Copy/Delete disable while busy and the row may vanish on
      // refresh; focus fell to body (next90).
      focusNewBtn();
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
    } finally { acting.current = false; }
  }

  const setRule = (i: number, patch: Partial<SegmentRule>) =>
    setRules(rules.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ fontSize: 14 }}>Segments</b>
        {cleanSegments.map((s) => (
          <span key={s.id} className="row" style={{ gap: 2, alignItems: 'center' }}>
            <button aria-pressed={activeId === s.id} onClick={() => onSelect(activeId === s.id ? null : s.id)}
              className="pill" title={`${s.count} customers (${s.share}%) · ${currency} ${Math.round(s.revenue).toLocaleString()} revenue`}
              aria-label={`${s.name}: ${s.count} customers, ${currency} ${Math.round(s.revenue).toLocaleString()} revenue${activeId === s.id ? ' (showing — tap to show all)' : ''}`}
              style={{ minHeight: 44, padding: '8px 14px', cursor: 'pointer',
                ...(activeId === s.id ? { background: 'var(--accent,#7c3aed)', color: '#fff' } : {}) }}>
              {s.name} · {s.count}
            </button>
            {canManage && <>
              <button className="btn secondary small" style={{minHeight:44}} aria-label={`Edit ${s.name}`} onClick={() => startEdit(s)}>Edit</button>
              <button className="btn secondary small" style={{minHeight:44}} aria-label={`Duplicate ${s.name}`} disabled={busy} onClick={() => act('segment-duplicate', s)}>Copy</button>
              <a className="btn secondary small" style={{minHeight:44}} href={`/api/dashboard/${encodeURIComponent(slug)}/crm?export=csv&segmentId=${encodeURIComponent(s.id)}`}>CSV</a>
              <button className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label={`Delete ${s.name}`} disabled={busy} onClick={() => act('segment-delete', s)}>×</button>
            </>}
          </span>
        ))}
        {canManage && <button ref={newBtnRef} className="btn secondary small" style={{minHeight:44}} onClick={() => (open ? closeBuilder() : startNew())}>
          {open ? 'Close builder' : '+ New segment'}</button>}
        {canManage && <>
          <CsvImport slug={slug} kind="customers" />
          <a className="btn secondary small" style={{minHeight:44}} href={`/api/dashboard/${encodeURIComponent(slug)}/crm?template=csv`}>Template</a>
        </>}
      </div>
      {err && errZone === 'list' && <div className="error" role="alert" style={{ marginTop: 10 }}>{err}</div>}

      {open && canManage && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit segment' : 'New segment'}</h3>
          {!editingId && <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {SEGMENT_TEMPLATES.map((t) => (
              <button key={t.name} className="pill" style={{ minHeight: 44, padding: '8px 14px', cursor: 'pointer' }} onClick={() => startNew(t)}>{t.name}</button>
            ))}
          </div>}
          <div className="form-grid">
            <div><label htmlFor="seg-name">Segment name</label>
              <input id="seg-name" className="input" value={name} maxLength={80} placeholder="e.g. Lahore repeat buyers"
                onKeyDown={(e) => { if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) { e.preventDefault();
                  if (name.trim() && !rules.some((r) => !String(r.value).trim()) && !busy) save(); } }}
                aria-invalid={builderDirty && !name.trim()} aria-describedby={builderDirty && !name.trim() ? 'seg-name-err' : undefined}
                onChange={(e) => { setName(e.target.value); if (errZone === 'builder') setErr(''); }} />
              {builderDirty && !name.trim() &&
                <p id="seg-name-err" role="alert" style={{ color: '#b91c1c', fontWeight: 700, margin: '6px 0 0', fontSize: 13 }}>Give the segment a name first.</p>}</div>
            <div><label htmlFor="seg-match">Match</label>
              <CustomSelect id="seg-match" className="input" aria-label="Match all or any rule" value={match}
                onChange={(e: any) => setMatch(e.target.value)}>
                <option value="all">All rules must match</option>
                <option value="any">Any one rule matches</option>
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
                <input className="input" aria-label="Rule value" data-rule-value={i} style={{ width: 180 }} value={r.value}
                  inputMode={SEGMENT_FIELDS.find((f) => f.key === r.field)?.numeric ? 'decimal' : undefined}
                  autoCapitalize="none" autoCorrect="off"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) { e.preventDefault();
                    if (name.trim() && !rules.some((x) => !String(x.value).trim()) && !busy) save();
                    else if (!name.trim()) document.getElementById('seg-name')?.focus(); } }}
                  onChange={(e) => setRule(i, { value: e.target.value })} />
                {rules.length > 1 && <button className="btn danger small" style={{minHeight:44,minWidth:44}} aria-label="Remove rule"
                  onClick={() => { setRules(rules.filter((_, n) => n !== i));
                    // Removed row took focus with it; land on the
                    // previous rule value (next90).
                    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-rule-value="${Math.max(0, i - 1)}"]`)?.focus()); }}>×</button>}
              </div>
            ))}
          </div>
          <p className="muted" aria-live="polite" style={{ marginTop: 12 }}>
            Preview: <b>{preview.count}</b> of {cleanRows.length} customers · {currency} {Math.round(preview.revenue).toLocaleString()} revenue
            {preview.count ? ` · avg ${currency} ${Math.round(preview.avgSpent).toLocaleString()} / customer` : ''}
          </p>
          {preview.count === 0 && rules.every((r) => String(r.value).trim()) &&
            <p role="alert" style={{ color: '#b91c1c', fontWeight: 650, marginTop: 0 }}>
              ⚠ No customer matches these rules yet — saving now makes an empty segment. Loosen a rule first, unless you are saving it for later.</p>}
          {err && errZone === 'builder' && <div className="error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            {rules.length < 10 && <button className="btn secondary" style={{ minHeight: 44 }} onClick={() => { const n = rules.length;
              setRules([...rules, { field: 'tag', op: '=', value: '' }]);
              requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-rule-value="${n}"]`)?.focus()); }}>+ Rule</button>}
            <button className="btn" style={{ minHeight: 44 }} disabled={busy || !name.trim() || rules.some((r) => !String(r.value).trim())} onClick={save}>{busy ? 'Saving…' : 'Save segment'}</button>
            <button className="btn secondary" style={{ minHeight: 44 }} onClick={closeBuilder}>Cancel</button>
            {(editingId || builderDirty) && <SaveStatus busy={busy} dirty={builderDirty} />}
            {name.trim() && rules.some((r) => !String(r.value).trim()) &&
              <span className="muted" style={{ fontSize: 13 }}>Fill in every rule value first — an empty rule matches nobody.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
