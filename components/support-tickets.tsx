'use client';
import CustomSelect from './custom-select';
import {useCallback, useEffect, useRef, useState} from 'react';
import {humanError, NETWORK_ERROR} from '@/lib/human-status';
import {EmptyState} from '@/components/empty-state';
import {PanelPagination} from '@/components/panel-pagination';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';

type Ticket = any;
const STATUSES = ['open', 'pending', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const CATEGORIES = ['billing', 'store', 'orders', 'themes', 'apps', 'account', 'other'];
const badge = (s: string) => ({
  display: 'inline-block', padding: '2px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  color: s === 'urgent' || s === 'open' ? '#991b1b' : s === 'resolved' ? '#065f46' : s === 'pending' ? '#92400e' : '#334155',
  background: s === 'urgent' || s === 'open' ? '#fee2e2' : s === 'resolved' ? '#d1fae5' : s === 'pending' ? '#fef3c7' : '#e2e8f0',
} as React.CSSProperties);
const when = (d: string) => { const t = new Date(d); if (isNaN(t.getTime())) return '—';
  const time = t.toLocaleTimeString('en-GB', {hour: 'numeric', minute: '2-digit'});
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(t)) / 86400000);
  if (diff === 0) return `today, ${time}`; if (diff === 1) return `yesterday, ${time}`;
  return `${t.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'})}, ${time}`; };
const plain = (v: string) => String(v || '').replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());

export function SupportTickets({mode, stores = []}: {mode: 'owner' | 'user'; stores?: {slug: string; name: string}[]}) {
  const owner = mode === 'owner';
  const confirmDialog = useConfirm();
  const [rows, setRows] = useState<Ticket[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [q, setQ] = useState(''); const [status, setStatus] = useState('');
  const [priority, setPriority] = useState(''); const [category, setCategory] = useState('');
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  // Any filter change restarts paging, else a stale page can hide all matches.
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1);
    if (errZone === 'list' || errZone === 'load') setErr(''); };
  const [sel, setSel] = useState<Ticket | null>(null);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [reply, setReply] = useState(''); const [internal, setInternal] = useState(false);
  // Per-ticket reply drafts (text + internal-note flag), kept in memory so
  // switching tickets to check another conversation never eats a half-
  // written reply. Cleared for a ticket once its reply is sent.
  const [drafts, setDrafts] = useState<Record<string, {reply: string; internal: boolean}>>({});
  const saveDraft = (text: string, note: boolean) => {
    if (sel) setDrafts(d => ({...d, [sel.id]: {reply: text, internal: note}}));
  };
  const [err, setErr] = useState(''); const [errZone, setErrZone] = useState('load'); const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({subject: '', body: '', category: 'other', priority: 'normal', storeSlug: stores[0]?.slug || ''});
  const [assigned, setAssigned] = useState(''); const [ownerNote, setOwnerNote] = useState('');
  useEffect(() => { setAssigned(sel?.assignedTo || ''); setOwnerNote(sel?.internalNote || ''); }, [sel?.id]); // eslint-disable-line
  // A typed new ticket / reply draft / owner note vanished on sidebar leave.
  useUnsavedGuard(!!form.subject || !!form.body || !!reply ||
    Object.values(drafts).some(d => d.reply.trim()) ||
    (!!sel && (assigned !== (sel.assignedTo || '') || ownerNote !== (sel.internalNote || ''))),
    'support message');
  const loadSeq = useRef(0);
  // Same-tick double-tap: `busy` is state, so two taps both saw
  // busy=false and sent the reply / created the ticket twice.
  const actLock = useRef(false);
  const confirmLock = useRef(false);
  const openSeq = useRef(0);
  const replyRef = useRef(''); const internalRef = useRef(false);
  replyRef.current = reply; internalRef.current = internal;

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const url = owner
      ? '/api/owner/support?' + new URLSearchParams({q, status, priority, category, page: String(page)}).toString()
      : '/api/support';
    const r = await fetch(url).catch(() => null); const j = r ? await r.json().catch(() => ({})) : {};
    if (seq !== loadSeq.current) return; // a newer search/filter already answered
    setLoading(false);
    if (!r) { setErrZone('load'); setErr(NETWORK_ERROR('Loading tickets')); return; }
    if (!r.ok) { setErrZone('load'); setErr(humanError({status: r.status, server: j.error, action: 'Loading tickets',
      dataSafe: 'Your tickets are unchanged.'})); return; }
    if (!Array.isArray(j.tickets)) { setErrZone('load');
      setErr('Loading tickets could not be confirmed — try again.'); return; }
    setRows(j.tickets); if (j.stats) setStats(j.stats); setErr('');
    if (typeof j.pages === 'number') setPages(j.pages);
    if (typeof j.total === 'number') setTotal(j.total);
    // Page emptied out (tickets resolved/closed elsewhere): fall back to last real page.
    if (owner && page > 1 && !(j.tickets || []).length && j.total > 0) setPage(j.pages || 1);
  }, [owner, q, status, priority, category, page]);
  useEffect(() => { load(); }, [load]);

  // `fresh` = just sent a reply on this ticket: start blank instead of
  // restoring the draft that was only just cleared (stale closure).
  const ownerDirty = !!sel && (assigned !== (sel.assignedTo || '') || ownerNote !== (sel.internalNote || ''));
  const open = async (t: Ticket, fresh = false) => {
    const seq = ++openSeq.current;
    // Reply drafts are kept per ticket, but a typed assignment/owner note
    // was silently reset on switching tickets — ask before discarding.
    if (sel && t.id !== sel.id && ownerDirty && !(await confirmDialog({
      title: 'Discard the owner note / assignment?',
      description: 'What you typed on this ticket has not been saved. Opening another ticket discards it.',
      confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true }))) return;
    const r = await fetch(`/api/support/${t.id}`).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (seq !== openSeq.current) return; // a newer ticket tap already won
    if (!r || !r.ok || j.ok === false || !j.ticket) { const m = !r ? NETWORK_ERROR('Opening the ticket')
      : humanError({status: r.status, server: j.error, action: 'Opening the ticket', dataSafe: 'The ticket is unchanged.'});
      setErrZone('list'); setErr(m); return; }
    const draft = fresh ? undefined : drafts[t.id];
    setSel(j.ticket); setMsgs(j.messages || []);
    setReply(draft?.reply || ''); setInternal(draft?.internal || false);
  };
  // Error shows once, in the card that was tapped — it used to be a
  // top banner AND a toast with the same words, far from the reply box.
  const act = async (fn: () => Promise<Response>, zone = 'ticket') => {
    if (actLock.current) return null;
    actLock.current = true;
    setBusy(true); setErr(''); setErrZone(zone);
    try {
      const r = await fn(); const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) { setErr(humanError({status: r.status, server: j.error, action: 'That change',
        dataSafe: 'Nothing was sent or changed.'})); return null; }
      return j;
    } catch {
      setErr(NETWORK_ERROR('That change')); return null;
    } finally { actLock.current = false; setBusy(false); }
  };
  const zoneErr = (zone: string) => err && errZone === zone &&
    <p role="alert" style={{color: '#b91c1c', fontWeight: 650, margin: '10px 0 0'}}>{err}</p>;
  const sendReply = async () => {
    if (!sel || !reply.trim()) return;
    const sentId = sel.id, sentReply = reply, sentInternal = internal;
    const j = await act(() => fetch(`/api/support/${sentId}`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({body: sentReply, internal: sentInternal}),
    }));
    if (j) {
      toast.success(sentInternal ? 'Internal note saved — the customer never sees it.' : 'Reply sent.');
      // A next reply typed during the send was cleared as if sent.
      const newer = replyRef.current !== sentReply || internalRef.current !== sentInternal;
      if (!newer) {
        setDrafts(d => { const n = {...d}; delete n[sentId]; return n; });
        setReply(''); setInternal(false); await open(j.ticket, true);
      } else if (j.ticket) { setSel(j.ticket); }
      await load();
    }
  };
  const patch = async (data: Record<string, unknown>, successMsg?: string, zone = 'ticket') => {
    if (!sel) return;
    const j = await act(() => fetch(`/api/support/${sel.id}`, {
      method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
    }), zone);
    if (j) { if (successMsg) toast.success(successMsg); setSel(j.ticket); await load(); }
  };
  const closeTicket = async () => {
    if (!sel || confirmLock.current) return;
    confirmLock.current = true;
    const ok = await confirmDialog({
      title: 'Close this ticket?',
      description: 'Support will see it as resolved. You can reopen it here any time if the issue comes back.',
      confirmLabel: 'Close ticket',
    }).finally(() => { confirmLock.current = false; });
    if (ok) await patch({status: 'closed'}, 'Ticket closed. You can reopen it any time.');
  };
  const create = async () => {
    const sent = form;
    const j = await act(() => fetch('/api/support', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(sent),
    }), 'create');
    if (j) { toast.success('Ticket sent — Storvia support will reply right here.');
      // Next ticket typed during the send was cleared as if sent.
      setForm(cur => cur.subject === sent.subject && cur.body === sent.body
        ? {...cur, subject: '', body: ''} : cur);
      await load(); if (j.ticket) await open(j.ticket); }
  };

  return <div>
    {err && errZone === 'load' && <div className="card" role="alert" style={{color: '#b91c1c', padding: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center'}}>
      <span style={{flex: '1 1 220px'}}>{err}</span>
      <button type="button" className="btn secondary small" style={{minHeight: 44}} onClick={() => { setLoading(true); load(); }}>Try again</button>
    </div>}
    {owner && stats && <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(130px,100%),1fr))', gap: 12, marginBottom: 16}}>
      {([['Open', stats.open, () => {filter(setStatus)('open'); filter(setPriority)('');}],
         ['Pending', stats.pending, () => {filter(setStatus)('pending'); filter(setPriority)('');}],
         ['Resolved', stats.resolved, () => {filter(setStatus)('resolved'); filter(setPriority)('');}],
         ['Closed', stats.closed, () => {filter(setStatus)('closed'); filter(setPriority)('');}],
         ['Urgent waiting', stats.urgent, () => {filter(setPriority)('urgent'); filter(setStatus)('');}],
         ['Total', stats.total, () => {filter(setStatus)(''); filter(setPriority)(''); filter(setCategory)(''); filter(setQ)('');}]] as const)
        .map(([label, v, go]) => <button key={label} type="button" onClick={go} aria-label={`Show ${label.toLowerCase()} tickets`}
          className="card" style={{padding: 14, textAlign: 'left', cursor: 'pointer', font: 'inherit', minHeight: 44}}>
          <span className="muted" style={{fontSize: 13, display: 'block'}}>{label} ›</span>
          <span style={{fontSize: 26, fontWeight: 800, display: 'block'}}>{v as number}</span></button>)}
    </div>}

    {!owner && <div className="card" style={{padding: 18, marginBottom: 18}}>
      <h2 style={{marginTop: 0}}>New support ticket</h2>
      <div style={{display: 'grid', gap: 10}}>
        <div><input className="input" id="sup-subject" style={{width: '100%'}} aria-label="Ticket subject" placeholder="Subject — e.g. My store theme is not saving" value={form.subject}
          aria-invalid={(!!form.body && form.subject.trim().length < 3) || undefined}
          aria-describedby={form.body && form.subject.trim().length < 3 ? 'sup-subject-err' : undefined}
          onChange={e => { setForm({...form, subject: e.target.value}); if (errZone === 'create') setErr(''); }} maxLength={160}/>
          {!!form.body && form.subject.trim().length < 3 &&
            <p id="sup-subject-err" role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13, margin: '4px 0 0'}}>Add a subject (3+ characters) to send.</p>}</div>
        <div><textarea className="input" id="sup-body" style={{width: '100%'}} aria-label="Describe the problem" rows={4} placeholder="Describe the problem…" value={form.body}
          aria-invalid={(!!form.subject && form.body.trim().length < 5) || undefined}
          aria-describedby={form.subject && form.body.trim().length < 5 ? 'sup-body-err' : undefined}
          onChange={e => { setForm({...form, body: e.target.value}); if (errZone === 'create') setErr(''); }} maxLength={5000}/>
          {!!form.subject && form.body.trim().length < 5 &&
            <p id="sup-body-err" role="alert" style={{color: '#b91c1c', fontWeight: 650, fontSize: 13, margin: '4px 0 0'}}>Describe the problem in a few words to send.</p>}</div>
        <div style={{display: 'flex', gap: 10, flexWrap: 'wrap'}}>
          <CustomSelect className="input" aria-label="Ticket category" value={form.category} onChange={e => setForm({...form, category: e.target.value})}>
            {CATEGORIES.map(c => <option key={c} value={c}>{plain(c)}</option>)}</CustomSelect>
          <CustomSelect className="input" aria-label="Ticket priority" value={form.priority} onChange={e => setForm({...form, priority: e.target.value})}>
            {PRIORITIES.map(p => <option key={p} value={p}>{plain(p)} priority</option>)}</CustomSelect>
          {stores.length > 0 && <CustomSelect className="input" aria-label="Related store" value={form.storeSlug} onChange={e => setForm({...form, storeSlug: e.target.value})}>
            <option value="">No store</option>
            {stores.map(s => <option key={s.slug} value={s.slug}>{s.name} (/s/{s.slug})</option>)}</CustomSelect>}
          <button className="btn" disabled={busy || form.subject.trim().length < 3 || form.body.trim().length < 5} onClick={create}>Send to Storvia support</button>
        </div>
        {zoneErr('create')}
      </div>
    </div>}

    {owner && <div className="card sv-filter-row" style={{padding: 14, marginBottom: 16}}>
      <input className="input" placeholder="Search…" value={q} onChange={e => filter(setQ)(e.target.value)} aria-label="Search tickets"/>
      {[['Status', status, setStatus, STATUSES], ['Priority', priority, setPriority, PRIORITIES], ['Category', category, setCategory, CATEGORIES]]
        .map(([label, v, set, opts]: any) => <CustomSelect key={label} className="input" value={v} onChange={e => filter(set)(e.target.value)} aria-label={label}>
          <option value="">All {label.toLowerCase()}</option>
          {opts.map((o: string) => <option key={o} value={o}>{plain(o)}</option>)}</CustomSelect>)}
    </div>}

    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', gap: 16, alignItems: 'start'}}>
      <div className="card" style={{padding: 8, maxHeight: 640, overflowY: 'auto'}}>
        {zoneErr('list')}
        {loading && rows.length === 0 && <p className="muted" style={{padding: 12}} aria-live="polite">Loading tickets…</p>}
        {!loading && !err && rows.length === 0 && <EmptyState compact bare kind="tickets" filtered={owner} title={owner ? 'No tickets match' : undefined} description={owner ? 'New user tickets appear here instantly.' : 'Create one above and the Storvia owner will reply here.'} />}
        {rows.map(t => <button key={t.id} onClick={() => open(t)} style={{
          display: 'block', width: '100%', textAlign: 'left', padding: 12, borderRadius: 12, cursor: 'pointer',
          border: sel?.id === t.id ? '2px solid #65a30d' : '1px solid transparent', background: sel?.id === t.id ? '#f7fee7' : 'transparent',
        }}>
          <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4}}>
            <span style={badge(t.status)}>{plain(t.status)}</span><span style={badge(t.priority)}>{plain(t.priority)} priority</span>
            <span className="pill">{plain(t.category)}</span>{t.storeSlug && <span className="pill">/s/{t.storeSlug}</span>}
          </div>
          <b>{t.subject}</b>
          <div className="muted" style={{fontSize: 13}}>{owner ? `${t.userName || ''} ${t.userEmail} · ` : ''}{t._count?.messages ?? 0} messages · {when(t.lastReplyAt)}</div>
        </button>)}
        {owner && <PanelPagination page={Math.min(page, pages)} perPage={50} total={total}
          label="Tickets pages" hidePerPage onSelect={(pg) => setPage(pg)} />}
      </div>

      <div className="card" style={{padding: 18}}>
        {!sel ? <p className="muted">Select a ticket to read the full conversation{owner ? ', reply, set priority/status and keep internal notes' : ' and reply'}.</p> : <>
          <h2 style={{margin: '0 0 6px'}}>{sel.subject}</h2>
          <p className="muted" style={{marginTop: 0}}>{sel.userEmail}{sel.storeSlug ? ` · store /s/${sel.storeSlug}` : ''} · opened {when(sel.createdAt)}</p>
          <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14}}>
            <span style={badge(sel.status)}>{plain(sel.status)}</span><span style={badge(sel.priority)}>{plain(sel.priority)} priority</span><span className="pill">{plain(sel.category)}</span>
          </div>
          <div style={{display: 'grid', gap: 10, maxHeight: 380, overflowY: 'auto', marginBottom: 14}}>
            {msgs.map(m => <div key={m.id} style={{
              padding: 12, borderRadius: 14, whiteSpace: 'pre-wrap',
              background: m.internal ? '#fef3c7' : m.authorRole === 'OWNER' ? '#ecfccb' : '#f1f5f9',
              marginLeft: m.authorRole === 'OWNER' ? 32 : 0, marginRight: m.authorRole === 'OWNER' ? 0 : 32,
            }}>
              <b style={{fontSize: 13}}>{m.internal ? 'Internal note · ' : ''}{m.authorRole === 'OWNER' ? 'Storvia support' : m.authorEmail}</b>
              <span className="muted" style={{fontSize: 12}}> · {when(m.createdAt)}</span>
              <div style={{marginTop: 4}}>{m.body}</div>
            </div>)}
          </div>
          <textarea className="input" rows={3} style={{width: '100%'}} aria-label={internal ? 'Internal note' : 'Write a reply'} placeholder={internal ? 'Internal note (customer never sees this)…' : 'Write a reply… (Ctrl+Enter to send)'}
            value={reply} onChange={e => { setReply(e.target.value); saveDraft(e.target.value, internal); if (errZone === 'ticket') setErr(''); }} maxLength={5000}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !busy && reply.trim()) sendReply(); }}/>
          {zoneErr('ticket')}
          <div style={{display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10}}>
            <button className="btn" style={{minHeight: 44}} disabled={busy || !reply.trim()} onClick={sendReply}>{internal ? 'Save internal note' : sel.status === 'closed' && !owner ? 'Send reply — reopens ticket' : 'Send reply'}</button>
            {sel.status === 'closed' && <span className="muted" style={{fontSize: 13}}>{owner
              ? 'This ticket is closed — a reply does not reopen it. Set Status to Open if it needs work again.'
              : 'This ticket is closed — sending a reply reopens it for support.'}</span>}
            {owner && <label style={{display: 'flex', gap: 6, alignItems: 'center', minHeight: 44, cursor: 'pointer'}}>
              <input type="checkbox" style={{width:20,height:20}} checked={internal} onChange={e => { setInternal(e.target.checked); saveDraft(reply, e.target.checked); }}/> Internal note</label>}
            {reply.trim() && <span className="muted" style={{fontSize: 12}}>Draft kept for this ticket if you switch away.</span>}
            {!owner && (sel.status !== 'closed'
              ? <button className="btn secondary" style={{minHeight: 44}} disabled={busy} onClick={closeTicket}>Close ticket</button>
              : <button className="btn secondary" style={{minHeight: 44}} disabled={busy} onClick={() => patch({status: 'open'}, 'Ticket reopened.')}>Reopen</button>)}
          </div>
          {owner && <div style={{display: 'grid', gap: 10, marginTop: 18, borderTop: '1px solid #e2e8f0', paddingTop: 14}}>
            {zoneErr('owner')}
            <div style={{display: 'flex', gap: 10, flexWrap: 'wrap'}}>
              <label>Status <CustomSelect aria-label="Ticket status" className="input" value={sel.status} onChange={async e => {
                const next = e.target.value;
                if ((next === 'closed' || next === 'resolved') && sel.status !== next) {
                  if (confirmLock.current) return;
                  confirmLock.current = true;
                  const ok = await confirmDialog({
                  title: `Mark this ticket ${plain(next).toLowerCase()}?`,
                  description: 'The customer can still reply, which reopens it.',
                  confirmLabel: `Mark ${plain(next).toLowerCase()}`, cancelLabel: 'Keep as is'})
                    .finally(() => { confirmLock.current = false; });
                  if (!ok) return;
                }
                patch({status: next}, `Ticket marked ${plain(next).toLowerCase()}.`, 'owner'); }}>
                {STATUSES.map(s => <option key={s} value={s}>{plain(s)}</option>)}</CustomSelect></label>
              <label>Priority <CustomSelect aria-label="Ticket priority" className="input" value={sel.priority} onChange={e => patch({priority: e.target.value}, `Priority set to ${plain(e.target.value).toLowerCase()}.`, 'owner')}>
                {PRIORITIES.map(p => <option key={p} value={p}>{plain(p)}</option>)}</CustomSelect></label>
            </div>
            <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
              <input className="input" style={{flex: '1 1 200px'}} aria-label="Assigned to (name or email)" placeholder="Assigned to (name/email)"
                value={assigned} onChange={e => { setAssigned(e.target.value); if (errZone === 'owner') setErr(''); }}/>
              <button type="button" className="btn secondary small" style={{minHeight: 44}}
                disabled={busy || assigned === (sel.assignedTo || '')}
                onClick={() => patch({assignedTo: assigned}, assigned ? `Assigned to ${assigned}.` : 'Assignment cleared.', 'owner')}>Save assignment</button>
            </div>
            <textarea className="input" rows={2} aria-label="Owner internal note about this ticket" placeholder="Owner internal note about this ticket…"
              value={ownerNote} onChange={e => { setOwnerNote(e.target.value); if (errZone === 'owner') setErr(''); }}/>
            <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
              <button type="button" className="btn secondary small" style={{minHeight: 44}}
                disabled={busy || ownerNote === (sel.internalNote || '')}
                onClick={() => patch({internalNote: ownerNote}, 'Internal note saved.', 'owner')}>Save owner note</button>
              {(assigned !== (sel.assignedTo || '') || ownerNote !== (sel.internalNote || '')) &&
                <SaveStatus dirty busy={busy}/>}
            </div>
          </div>}
        </>}
      </div>
    </div>
  </div>;
}
