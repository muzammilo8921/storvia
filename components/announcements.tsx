'use client';
import CustomSelect from './custom-select';
import {panelLabel} from './panel-label';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AnnouncementView } from '@/lib/announcements';
import { useConfirm, usePrompt } from './modal-drawer';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
const AUD_WORD: Record<string,string> = { all:'All signed-in users', sellers:'Store owners / staff only', owner:'Owner only (preview)' };
const STATUS_WORD: Record<string,string> = { live:'Live now', scheduled:'Scheduled', expired:'Expired', hidden:'Hidden' };
import { EmptyState } from './empty-state';
import { PanelPagination } from './panel-pagination';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
import { matchPanelSearch } from './panel-search';
import { blockEnterSubmit } from '@/lib/shopper-enter'; // dec30-next109 Enter title par publish kar deta tha

const LEVEL: Record<string, { bg: string; border: string; fg: string; label: string }> = {
  info:     { bg: 'rgba(37,99,235,.10)',  border: 'rgba(37,99,235,.45)',  fg: '#1d4ed8', label: 'Info' },
  success:  { bg: 'rgba(22,163,74,.10)',  border: 'rgba(22,163,74,.45)',  fg: '#15803d', label: 'New' },
  warning:  { bg: 'rgba(217,119,6,.12)',  border: 'rgba(217,119,6,.5)',   fg: '#b45309', label: 'Notice' },
  critical: { bg: 'rgba(220,38,38,.10)',  border: 'rgba(220,38,38,.5)',   fg: '#b91c1c', label: 'Important' },
};
const ANN_CSS = `
@keyframes ann-rise{from{opacity:0;transform:translateY(8px) scale(.995)}to{opacity:1;transform:none}}
.ann-rise{animation:ann-rise .45s cubic-bezier(.22,1,.36,1) both;transition:opacity .22s ease,transform .22s ease,box-shadow .25s ease}
.ann-rise:hover{box-shadow:0 10px 28px rgba(15,23,42,.10)}
.ann-leaving{opacity:0!important;transform:translateY(-6px) scale(.99)!important}
.ann-card{transition:transform .25s cubic-bezier(.22,1,.36,1),box-shadow .25s ease}
.ann-card:hover{transform:translateY(-2px);box-shadow:0 14px 34px rgba(15,23,42,.10)}
.ann-chip{transition:all .2s ease;cursor:pointer}
.ann-chip:hover{transform:translateY(-1px)}
@media (prefers-reduced-motion:reduce){.ann-rise,.ann-card,.ann-chip{animation:none;transition:none}}
`;
const glass = (level: string): React.CSSProperties => ({
  background: LEVEL[level]?.bg || LEVEL.info.bg,
  border: `1px solid ${LEVEL[level]?.border || LEVEL.info.border}`,
  backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
  borderRadius: 14, padding: '12px 14px', marginTop: 14,
});

/** Seller-facing banners. Dismissal is per announcement version
 *  (id+createdAt+content hash) in localStorage, so editing the title, body
 *  or button link makes a previously dismissed notice show again (createdAt
 *  alone never changes on edit); critical announcements cannot be dismissed. */
// Corrupt dismissal storage (an object, not a list) crashed every panel
// page; corrupt/duplicate items did the same. Normalise both.
const dismissedList = () => {
  try { const v = JSON.parse(localStorage.getItem('storvia-ann-dismissed') || '[]');
    return Array.isArray(v) ? v.filter((x: any) => typeof x === 'string') : []; }
  catch { return []; }
};
const cleanAnn = (items: any): AnnouncementView[] => {
  const seen = new Set<string>();
  return (Array.isArray(items) ? items : [])
    .filter((a: any) => a && typeof a === 'object' && typeof a.id === 'string'
      && typeof a.title === 'string' && !seen.has(a.id) && seen.add(a.id))
    .map((a: any) => ({...a, body: typeof a.body === 'string' ? a.body : '',
      level: LEVEL[a.level] ? a.level : 'info',
      audience: typeof a.audience === 'string' ? a.audience : 'all',
      linkUrl: typeof a.linkUrl === 'string'
        && ((a.linkUrl.startsWith('/') && !a.linkUrl.startsWith('//')) || a.linkUrl.startsWith('https://'))
        ? a.linkUrl : '',
      linkLabel: typeof a.linkLabel === 'string' ? a.linkLabel : '',
      pinned: !!a.pinned, active: a.active !== false,
      // Corrupt date strings printed "Invalid Date" in the owner list
      // and broke live/scheduled status (next73).
      startsAt: typeof a.startsAt === 'string' && !isNaN(+new Date(a.startsAt)) ? a.startsAt : '',
      expiresAt: typeof a.expiresAt === 'string' && !isNaN(+new Date(a.expiresAt)) ? a.expiresAt : '',
      createdAt: typeof a.createdAt === 'string' && !isNaN(+new Date(a.createdAt)) ? a.createdAt : ''}));
};
export function AnnouncementBanner({ items: rawItems }: { items: AnnouncementView[] }) {
  const items = cleanAnn(rawItems);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [leaving, setLeaving] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setDismissed(dismissedList()); }, []);
  const key = (a: AnnouncementView) => {
    const s = `${a.title}\n${a.body}\n${a.linkUrl}\n${a.linkLabel}`;
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return `${a.id}:${a.createdAt}:${(h >>> 0).toString(36)}`;
  };
  const dismiss = (a: AnnouncementView, btn?: HTMLElement) => {
    setLeaving(l => [...l, a.id]);
    setTimeout(() => {
    const next = [...new Set([...dismissedList(), key(a)])].slice(-100);
    setDismissed(next);
    try { localStorage.setItem('storvia-ann-dismissed', JSON.stringify(next)); } catch { /* ignore */ }
    // The tapped × unmounts and focus fell to BODY (keyboard users lost
    // their place): hand focus to the next dismiss, else the banner.
    if (!btn || document.activeElement === btn || document.activeElement === document.body)
      requestAnimationFrame(() => {
        const root = rootRef.current;
        const nextBtn = root?.querySelector<HTMLElement>('button[aria-label="Dismiss announcement"]');
        (nextBtn || root)?.focus({preventScroll: true});
      });
    }, 230);
  };
  const shown = items.filter(a => a.level === 'critical' || !dismissed.includes(key(a)));
  if (!shown.length) return null;
  return <div aria-live="polite" ref={rootRef} tabIndex={-1}><style>{ANN_CSS}</style>{shown.map((a, i) => (
    <div key={a.id} className={`ann-rise${leaving.includes(a.id) ? ' ann-leaving' : ''}`} style={{ ...glass(a.level), animationDelay: `${i * 70}ms` }} role={a.level === 'critical' ? 'alert' : 'status'}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div>
          <span className="pill" style={{ marginRight: 8 }}>{LEVEL[a.level]?.label || 'Info'}</span>
          <b>{a.title}</b>
          {a.body && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{a.body}</p>}
          {a.linkUrl && <p style={{ margin: '8px 0 0' }}>
            {a.linkUrl.startsWith('/')
              ? <Link className="btn small" href={a.linkUrl}>{a.linkLabel || 'Open'}</Link>
              : <a className="btn small" href={a.linkUrl} target="_blank" rel="noreferrer">{a.linkLabel || 'Open'}</a>}
          </p>}
        </div>
        {a.level !== 'critical' && (
          <button type="button" aria-label="Dismiss announcement" className="btn secondary small" style={{ minWidth: 44, minHeight: 44 }}
            onClick={e => dismiss(a, e.currentTarget)}>×</button>
        )}
      </div>
    </div>
  ))}</div>;
}

type Draft = { id: string; title: string; body: string; level: string; audience: string;
  linkUrl: string; linkLabel: string; pinned: boolean; startsAt: string; expiresAt: string };
const empty: Draft = { id: '', title: '', body: '', level: 'info', audience: 'all',
  linkUrl: '', linkLabel: '', pinned: false, startsAt: '', expiresAt: '' };
const toLocalInput = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// dec31-next112: the picker value is wall time in the owner's timezone;
// sending it raw let the UTC server read 9:00 PKT as 9:00 UTC (2pm PKT).
// Send the instant, like blog/pages/products already do.
const toIso = (local: string) => local ? new Date(local).toISOString() : '';

async function ownerPost(payload: any, expect: any = {}) {
  let r: Response;
  try { r = await fetch('/api/owner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); }
  catch { throw new Error(NETWORK_ERROR('That change')); }
  const d = await r.json().catch(() => ({}));
  // ok:'false' / empty-200 read as "published" (API always returns ok:true).
  if (!r.ok || d.ok !== true) throw new Error(humanError({ status: r.status,
    server: typeof d.error === 'string' ? d.error : undefined, action: 'That change',
    permissionFrom: 'an owner account', dataSafe: 'Nothing was changed.' }));
  // Present-echo identity (next84): ghost id/title/active echo
  // read "published — sellers see it now" and cleared the typing.
  // API echoes ok only (email counts aside); present fields agree.
  const echoBad = (expect.id && d.id !== undefined && String(d.id) !== String(expect.id))
    || (expect.title && [d.title, d.name].some((x: any) => x !== undefined && x !== expect.title))
    || (expect.active !== undefined && d.active !== undefined && d.active !== expect.active)
    || (expect.deleted && d.deleted !== undefined && d.deleted !== true);
  if (echoBad) throw new Error('That change could not be confirmed — your typing is kept. Check the list below before trying again.');
  return d;
}

/** Owner portal manager: create / edit / show-hide / delete / email all users,
 *  with level, audience, CTA link, pin and schedule. */
export function AnnouncementManager({ items: rawItems }: { items: AnnouncementView[] }) {
  const items = cleanAnn(rawItems);
  const router = useRouter();
  const confirmDialog = useConfirm();
  const promptDialog = usePrompt();
  const [v, setV] = useState<Draft>(empty);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all'|'live'|'scheduled'|'expired'|'hidden'>('all');
  // Re-render once a minute so a banner crossing its start/expiry boundary
  // flips status (live -> expired etc.) without a manual page reload.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const [query, setQuery] = useState('');
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({});
  const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(20);
  const [slot, setSlot] = useState<'form'|'list'>('form');
  const [rowId, setRowId] = useState('');
  const set = (k: keyof Draft, val: any) => { setV(s => ({ ...s, [k]: val }));
    setFieldErr(f => ({ ...f, [k]: '' }));
    // Typing the next announcement / fixing a failure kept the old
    // "published" or error banner over the new words.
    if (slot === 'form') { setMsg(''); setErr(''); } };
  // Result renders where the tap was: form results above Publish, table
  // actions above the list — not a banner+toast saying the same thing at
  // the form top, off-screen from both.
  const busyRef = useRef(false); const confirmRef = useRef(false);
  const vRef = useRef(v); vRef.current = v;
  const run = async (fn: () => Promise<any>, ok: string | (() => string), where: 'form'|'list' = 'form', id = '') => {
    if (busyRef.current) return; busyRef.current = true;
    setBusy(true); setMsg(''); setErr(''); setSlot(where); setRowId(id);
    try { const d = await fn();
      // Echo count (next73): sent:2.5 read "Emailed to 2.5 users",
      // sent past the recipient count printed as fact. A present but
      // impossible sent is unconfirmed, never a success line.
      if (d && 'sent' in d && (!Number.isInteger(d.sent) || d.sent < 0 || d.sent > 1000000
        || ('recipients' in d && (!Number.isInteger(d.recipients) || d.sent > d.recipients)))) {
        setErr('Email result could not be confirmed — check before emailing again, or users could get it twice.');
        router.refresh(); return; }
      const text = typeof d?.sent === 'number'
        ? `Emailed to ${d.sent} users.` : typeof ok === 'function' ? ok() : ok;
      setMsg(text); router.refresh(); }
    catch (e: any) { setErr(e.message || 'That change didn\'t go through. Nothing was changed.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Field-near errors: a banner at the form top left the owner hunting
    // for which of 9 fields was wrong.
    const fe: Record<string,string> = {};
    if (!v.title.trim()) fe.title = 'Title is required — sellers see this first.';
    const link = v.linkUrl.trim();
    if (link && !((link.startsWith('/') && !link.startsWith('//')) || link.startsWith('https://')))
      fe.linkUrl = 'Use an internal /path or an https:// URL — other links are dropped for safety.';
    if (!link && v.linkLabel.trim())
      fe.linkLabel = 'A button label needs a button link — without one, sellers see no button.';
    if (v.startsAt && v.expiresAt && v.expiresAt <= v.startsAt)
      fe.expiresAt = 'Hide-after must be after the show-from time.';
    // Already-past expiry saved as "Published — sellers see it now" while
    // the banner was expired on arrival and nobody ever saw it.
    else if (v.expiresAt && new Date(v.expiresAt) <= new Date())
      fe.expiresAt = 'This time is already past — sellers would never see it. Pick a future time or clear it.';
    setFieldErr(fe);
    if (Object.keys(fe).length) { setErr('');
      const first = fe.title ? 'ann-title' : fe.linkUrl ? 'ann-link'
        : fe.linkLabel ? 'ann-link-label' : 'ann-until';
      document.getElementById(first)?.focus(); return; }
    const sent = v; let cleared = false;
    run(async () => {
      await ownerPost({ action: sent.id ? 'announcement.update' : 'announcement.create', id: sent.id,
        name: sent.title.trim(), body: sent.body, level: sent.level, audience: sent.audience,
        linkUrl: sent.linkUrl, linkLabel: sent.linkLabel, pinned: sent.pinned,
        startsAt: toIso(sent.startsAt), expiresAt: toIso(sent.expiresAt) },
        { id: sent.id || undefined, title: sent.title.trim() });
      // Typing the next announcement during publish was cleared.
      if (JSON.stringify(vRef.current) === JSON.stringify(sent)) {
        cleared = true; editSnap.current = empty; setV(empty); }
    }, () => {
      const base = sent.id ? 'Announcement updated.' : (sent.startsAt && new Date(sent.startsAt) > new Date()
        ? `Scheduled — sellers see it from ${fmt(sent.startsAt)}.`
        : sent.audience === 'owner' ? 'Saved as owner-only preview — sellers do not see it.' : 'Announcement published — sellers see it now.');
      // vRef still held the sent draft when this ran, so every
      // publish falsely added "newer typing is not saved" (next84).
      return cleared ? base : base + ' Your newer typing is not saved yet.';
    });
  };
  const editSnap = useRef<Draft>(empty);
  const dirty = JSON.stringify(v) !== JSON.stringify(empty) &&
    !(v.id && JSON.stringify(v) === JSON.stringify(editSnap.current));
  useUnsavedGuard(dirty, 'announcement changes');
  const discardOk = async () => {
    if (!dirty) return true;
    if (confirmRef.current) return false; confirmRef.current = true;
    try { return await confirmDialog({
    title: 'Discard unsaved announcement changes?', danger: true,
    description: 'What you typed in the form above has not been saved.',
    confirmLabel: 'Discard', cancelLabel: 'Keep editing' }); }
    finally { confirmRef.current = false; }
  };
  const edit = async (a: AnnouncementView) => {
    if (!(await discardOk())) return;
    const next = { id: a.id, title: a.title, body: a.body, level: a.level,
      audience: a.audience, linkUrl: a.linkUrl, linkLabel: a.linkLabel, pinned: a.pinned,
      startsAt: toLocalInput(a.startsAt), expiresAt: toLocalInput(a.expiresAt) };
    editSnap.current = next; setV(next);
    requestAnimationFrame(() => document.getElementById('ann-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    setTimeout(() => document.getElementById('ann-title')?.focus({ preventScroll: true }), 350);
  };
  // 'scheduled' (start still ahead) and 'expired' (expiry already passed)
  // were previously lumped together as "scheduled/expired", so the owner
  // could not tell a future notice from a dead one at a glance.
  const statusOf = (a: AnnouncementView): 'live'|'scheduled'|'expired'|'hidden' => {
    if (!a.active) return 'hidden';
    if (a.startsAt && new Date(a.startsAt) > now) return 'scheduled';
    if (a.expiresAt && new Date(a.expiresAt) <= now) return 'expired';
    return 'live';
  };
  const fmt = (iso: string) => new Date(iso).toLocaleString('en-US',
    { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const rel = (iso: string) => {
    const ms = new Date(iso).getTime() - now.getTime();
    const abs = Math.abs(ms);
    const [n, unit] = abs < 3_600_000 ? [Math.max(1, Math.round(abs / 60_000)), 'min']
      : abs < 86_400_000 ? [Math.round(abs / 3_600_000), 'hr']
      : [Math.round(abs / 86_400_000), 'day'];
    const label = `${n} ${unit}${n === 1 || unit === 'min' ? '' : 's'}`;
    return ms >= 0 ? `in ${label}` : `${label} ago`;
  };
  const statusHint = (a: AnnouncementView) => {
    const s = statusOf(a);
    if (s === 'scheduled' && a.startsAt) return ` · starts ${rel(a.startsAt)}`;
    if (s === 'expired' && a.expiresAt) return ` · expired ${rel(a.expiresAt)}`;
    if (s === 'live' && a.expiresAt) return ` · ends ${rel(a.expiresAt)}`;
    return '';
  };
  const visibleItems = items.filter(a => (filter === 'all' || statusOf(a) === filter) &&
    matchPanelSearch(`${a.title} ${a.body}`,query));
  const curPage = Math.min(page, Math.max(1, Math.ceil(visibleItems.length / perPage)));
  const pageItems = visibleItems.slice((curPage - 1) * perPage, curPage * perPage);
  return <div><style>{ANN_CSS}</style>
    <form className="card ann-card" style={{ marginTop: 18 }} onSubmit={submit} onKeyDown={blockEnterSubmit} noValidate>
      <h2 style={{ marginTop: 0 }}>{v.id ? 'Edit announcement' : 'New announcement'}</h2>
      <div className="form-grid">
        <div><label htmlFor="ann-title">Title * <span className="muted">({v.title.length}/120)</span></label><input id="ann-title" className="input" maxLength={120} placeholder="New: Apps marketplace is live"
          value={v.title} onChange={e => set('title', e.target.value)} aria-invalid={!!fieldErr.title} aria-describedby={fieldErr.title?'ann-title-err':undefined} />{fieldErr.title && <p id="ann-title-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13}}>{fieldErr.title}</p>}</div>
        <div><label htmlFor="ann-level">Level (word sellers see)</label><CustomSelect id="ann-level" className="input" value={v.level} onChange={e => set('level', e.target.value)}>
          <option value="info">Info</option><option value="success">New</option>
          <option value="warning">Notice</option><option value="critical">Important (cannot be dismissed)</option></CustomSelect></div>
        <div><label htmlFor="ann-audience">Audience</label><CustomSelect id="ann-audience" className="input" value={v.audience} onChange={e => set('audience', e.target.value)}>
          <option value="all">All signed-in users</option><option value="sellers">Store owners / staff only</option>
          <option value="owner">Owner only (preview)</option></CustomSelect></div>
        <div><label htmlFor="ann-link">Button link (optional, /path or https://…)</label><input id="ann-link" className="input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="/dashboard"
          value={v.linkUrl} onChange={e => set('linkUrl', e.target.value)} aria-invalid={!!fieldErr.linkUrl} aria-describedby={fieldErr.linkUrl?'ann-link-err':undefined} />{fieldErr.linkUrl && <p id="ann-link-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13}}>{fieldErr.linkUrl}</p>}</div>
        <div><label htmlFor="ann-link-label">Button label</label><input id="ann-link-label" className="input" maxLength={60} placeholder="Open"
          value={v.linkLabel} onChange={e => set('linkLabel', e.target.value)} aria-invalid={!!fieldErr.linkLabel} aria-describedby={fieldErr.linkLabel?'ann-link-label-err':undefined} />{fieldErr.linkLabel && <p id="ann-link-label-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13}}>{fieldErr.linkLabel}</p>}</div>
        <div><label htmlFor="ann-from">Show from · your time (optional)</label><input id="ann-from" className="input" type="datetime-local"
          value={v.startsAt} onChange={e => set('startsAt', e.target.value)} /></div>
        <div><label htmlFor="ann-until">Hide after · your time (optional)</label><input id="ann-until" className="input" type="datetime-local"
          value={v.expiresAt} onChange={e => set('expiresAt', e.target.value)} aria-invalid={!!fieldErr.expiresAt} aria-describedby={fieldErr.expiresAt?'ann-until-err':undefined} />{fieldErr.expiresAt && <p id="ann-until-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:600,fontSize:13}}>{fieldErr.expiresAt}</p>}</div>
        <div><label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
          <input type="checkbox" checked={v.pinned}
          onChange={e => set('pinned', e.target.checked)} style={{ width: 20, height: 20 }} />Pin to top</label></div>
      </div>
      <div style={{ marginTop: 12 }}><label htmlFor="ann-body">Message <span className="muted">({v.body.length}/4500)</span></label><textarea id="ann-body" className="input" rows={4} maxLength={4500}
        value={v.body} onChange={e => set('body', e.target.value)} /></div>
      {(v.title || v.body) && <div><p className="muted" style={{ margin: '14px 0 0', fontSize: 13 }}>Preview — exactly as sellers see it{v.pinned ? ' · 📌 pinned' : ''} · {AUD_WORD[v.audience] || v.audience}</p>
        <div className="ann-rise" style={{ ...glass(v.level), marginTop: 6 }}>
          <span className="pill" style={{ marginRight: 8 }}>{LEVEL[v.level]?.label || 'Info'}</span><b>{v.title || 'Title'}</b>
          {v.body && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{v.body}</p>}
          {v.linkUrl.trim() && <p style={{ margin: '8px 0 0' }}><span className="btn small">{v.linkLabel || 'Open'}</span></p>}
        </div></div>}
      {slot === 'form' && msg && <div className="success" role="status" style={{ marginTop: 14 }}>{msg}</div>}
      {slot === 'form' && err && <div className="error" role="alert" style={{ marginTop: 14 }}>{err}</div>}
      <div className="row" style={{ marginTop: 16, gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {(v.id || dirty) && <SaveStatus dirty={dirty} busy={busy} />}
        <button className="btn" disabled={busy} style={{ minHeight: 44 }}>{busy ? 'Saving…' : v.id ? 'Save changes'
          : (v.startsAt && new Date(v.startsAt) > new Date()) ? 'Schedule announcement' : 'Publish announcement'}</button>
        {(v.id || dirty) && <button type="button" className="btn secondary" style={{ minHeight: 44 }}
          onClick={async () => { if (await discardOk()) { editSnap.current = empty; setV(empty); document.getElementById('ann-title')?.focus(); } }}>{v.id ? 'Cancel edit' : 'Clear form'}</button>}
      </div>
    </form>

    {/* List-top only as fallback when the tapped row is gone (deleted/filtered). */}
    {slot === 'list' && msg && !pageItems.some(a => a.id === rowId) && <div className="success" role="status" style={{ marginTop: 18 }}>{msg}</div>}
    {slot === 'list' && err && !pageItems.some(a => a.id === rowId) && <div className="error" role="alert" style={{ marginTop: 18 }}>{err}</div>}
    <div className="row" style={{ marginTop: 18, gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {(['all','live','scheduled','expired','hidden'] as const).map(f => (
        <button key={f} type="button" onClick={() => { setFilter(f); setPage(1); if (slot === 'list') { setMsg(''); setErr(''); } }} aria-pressed={filter === f}
          className="pill ann-chip" style={{ minHeight: 44, font: 'inherit', ...(filter === f
            ? { background: 'rgba(255,255,255,.92)', border: '1px solid rgba(37,99,235,.55)', color: '#1d4ed8', fontWeight: 700, boxShadow: '0 6px 18px rgba(37,99,235,.14)' }
            : { background: 'rgba(255,255,255,.55)', border: '1px solid rgba(148,163,184,.35)' }) }}>
          {f[0].toUpperCase() + f.slice(1)} ({f === 'all' ? items.length : items.filter(a => statusOf(a) === f).length})
        </button>))}
      <input dir="auto" className="input" style={{ maxWidth: 240, marginLeft: 'auto' }} placeholder="Search announcements…"
        value={query} onChange={e => { setQuery(e.target.value); setPage(1); if (slot === 'list') { setMsg(''); setErr(''); } }} aria-label="Search announcements" />
    </div>
    <div style={{ marginTop: 14, display: 'grid', gap: 14 }}>
      {visibleItems.length === 0 && <div className="card"><EmptyState compact bare kind="generic" filtered={items.length > 0}
        title={items.length === 0 ? 'No announcements yet' : 'Nothing matches'}
        description={items.length === 0 ? 'Publish one above and sellers see it in their panel.' : 'Try another filter or search.'} /></div>}
      {pageItems.map(a => <div className="card ann-card" key={a.id}>
        <div className="row between"><b>{a.pinned ? '📌 ' : ''}{a.title}</b>
          <span className="pill">{STATUS_WORD[statusOf(a)]}{statusHint(a)} · {LEVEL[a.level]?.label || 'Info'} · {AUD_WORD[a.audience] || panelLabel(a.audience)}</span></div>
        {a.body && <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{a.body}</p>}
        <p className="muted">{a.createdAt ? fmt(a.createdAt) : 'date unknown'}
          {a.startsAt ? ` · from ${fmt(a.startsAt)}` : ''}
          {a.expiresAt ? ` · until ${fmt(a.expiresAt)}` : ''}
          {a.linkUrl ? ` · ${a.linkUrl}` : ''}</p>
        <div className="row">
          <button className="btn secondary small" disabled={busy} style={{ minHeight: 44 }} onClick={() => edit(a)}>Edit</button>
          <button className="btn secondary small" disabled={busy} style={{ minHeight: 44 }}
            onClick={() => run(() => ownerPost({ action: 'announcement.toggle', id: a.id }, { id: a.id, active: !a.active }), 'Updated.', 'list', a.id)}>{a.active ? 'Hide' : 'Show'}</button>
          <button className="btn secondary small" disabled={busy} style={{ minHeight: 44 }}
            onClick={async () => {
              if (confirmRef.current || busyRef.current) return; confirmRef.current = true;
              let pw: string | null;
              try { pw = await promptDialog({
                title: 'Email this announcement to all active users?',
                description: `“${a.title}” will be sent to every active user, whatever audience is set above.${statusOf(a) !== 'live' ? ` It is ${STATUS_WORD[statusOf(a)].toLowerCase()} in the panel right now — email still goes out.` : ''} This cannot be unsent. Enter your owner password to confirm.`,
                placeholder: 'Owner password', inputType: 'password',
                confirmLabel: 'Email all users', cancelLabel: 'Not yet' }); }
              finally { confirmRef.current = false; }
              if (!pw) return; // cancelling is silent — nothing failed
              run(() => ownerPost({ action: 'announcement.email', id: a.id, password: pw }, { id: a.id }), 'Emailed.', 'list', a.id); }}>Email all users</button>
          <button className="btn danger small" disabled={busy} style={{ minHeight: 44 }}
            onClick={async () => {
              if (confirmRef.current || busyRef.current) return; confirmRef.current = true;
              let confirmed = false;
              try { confirmed = await confirmDialog({
                title: 'Delete this announcement?', danger: true,
                description: `“${a.title}” will be removed for everyone. This cannot be undone — Hide keeps it for later.${v.id === a.id ? ' It is open in the editor above — the form closes and unsaved edits are discarded.' : ''}`,
                confirmLabel: 'Delete', cancelLabel: 'Keep it' }); }
              finally { confirmRef.current = false; }
              if (confirmed) {
              // Deleting the row open in the editor left a stale form whose
              // Save PATCHed a deleted id and only then errored. Typing
              // during the delete is kept as a new unsaved announcement
              // (next73: the stale v closure discarded it).
              const formAtTap = JSON.stringify(vRef.current);
              run(async () => { await ownerPost({ action: 'announcement.delete', id: a.id }, { id: a.id, deleted: true });
                if (vRef.current.id === a.id) {
                  if (JSON.stringify(vRef.current) !== formAtTap) {
                    editSnap.current = empty; setV({ ...vRef.current, id: '' }); }
                  else { editSnap.current = empty; setV(empty); } } },
                () => vRef.current.id === '' && JSON.stringify(vRef.current) !== JSON.stringify(empty)
                  && JSON.stringify(vRef.current) !== formAtTap
                  ? 'Deleted — what you typed is kept above as a new unsaved announcement.' : 'Deleted.',
                'list', a.id); } }}>Delete</button>
        </div>
        {slot === 'list' && rowId === a.id && msg && <div className="success" role="status" style={{ marginTop: 12 }}>{msg}</div>}
        {slot === 'list' && rowId === a.id && err && <div className="error" role="alert" style={{ marginTop: 12 }}>{err}</div>}
      </div>)}
    </div>
    <PanelPagination page={curPage} perPage={perPage} total={visibleItems.length} label="Announcements pages"
      onSelect={(pg, per) => { setPerPage(per); setPage(pg); }} />
  </div>;
}
