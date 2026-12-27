'use client';
import CustomSelect from './custom-select';
import {useCallback, useEffect, useState} from 'react';
import {EmptyState} from '@/components/empty-state';
import {PanelPagination} from '@/components/panel-pagination';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';

type Ticket = any;
const STATUSES = ['open', 'pending', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const CATEGORIES = ['billing', 'store', 'orders', 'themes', 'apps', 'account', 'other'];
const badge = (s: string) => ({
  display: 'inline-block', padding: '2px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  color: s === 'urgent' || s === 'open' ? '#991b1b' : s === 'resolved' ? '#065f46' : s === 'pending' ? '#92400e' : '#334155',
  background: s === 'urgent' || s === 'open' ? '#fee2e2' : s === 'resolved' ? '#d1fae5' : s === 'pending' ? '#fef3c7' : '#e2e8f0',
} as React.CSSProperties);
const when = (d: string) => new Date(d).toLocaleString();

export function SupportTickets({mode, stores = []}: {mode: 'owner' | 'user'; stores?: {slug: string; name: string}[]}) {
  const owner = mode === 'owner';
  const confirmDialog = useConfirm();
  const [rows, setRows] = useState<Ticket[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [q, setQ] = useState(''); const [status, setStatus] = useState('');
  const [priority, setPriority] = useState(''); const [category, setCategory] = useState('');
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  // Any filter change restarts paging, else a stale page can hide all matches.
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };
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
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({subject: '', body: '', category: 'other', priority: 'normal', storeSlug: stores[0]?.slug || ''});

  const load = useCallback(async () => {
    const url = owner
      ? '/api/owner/support?' + new URLSearchParams({q, status, priority, category, page: String(page)}).toString()
      : '/api/support';
    const r = await fetch(url).catch(() => null); const j = r ? await r.json().catch(() => ({})) : {};
    setLoading(false);
    if (!r || !r.ok) { setErr(j.error || 'Could not load tickets.'); return; }
    setRows(j.tickets || []); if (j.stats) setStats(j.stats); setErr('');
    if (typeof j.pages === 'number') setPages(j.pages);
    if (typeof j.total === 'number') setTotal(j.total);
    // Page emptied out (tickets resolved/closed elsewhere): fall back to last real page.
    if (owner && page > 1 && !(j.tickets || []).length && j.total > 0) setPage(j.pages || 1);
  }, [owner, q, status, priority, category, page]);
  useEffect(() => { load(); }, [load]);

  // `fresh` = just sent a reply on this ticket: start blank instead of
  // restoring the draft that was only just cleared (stale closure).
  const open = async (t: Ticket, fresh = false) => {
    const r = await fetch(`/api/support/${t.id}`).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { const m = j.error || 'Could not open ticket. Check your connection and try again.'; setErr(m); toast.error(m); return; }
    const draft = fresh ? undefined : drafts[t.id];
    setSel(j.ticket); setMsgs(j.messages || []);
    setReply(draft?.reply || ''); setInternal(draft?.internal || false);
  };
  const act = async (fn: () => Promise<Response>) => {
    setBusy(true); setErr('');
    try {
      const r = await fn(); const j = await r.json().catch(() => ({}));
      if (!r.ok) { const m = j.error || 'Something went wrong.'; setErr(m); toast.error(m); return null; }
      return j;
    } catch {
      const m = 'Network error — nothing was sent or changed. Check your connection and try again.';
      setErr(m); toast.error(m); return null;
    } finally { setBusy(false); }
  };
  const sendReply = async () => {
    if (!sel || !reply.trim()) return;
    const j = await act(() => fetch(`/api/support/${sel.id}`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({body: reply, internal}),
    }));
    if (j) {
      toast.success(internal ? 'Internal note saved — the customer never sees it.' : 'Reply sent.');
      setDrafts(d => { const n = {...d}; delete n[sel.id]; return n; });
      setReply(''); setInternal(false); await open(j.ticket, true); await load();
    }
  };
  const patch = async (data: Record<string, unknown>, successMsg?: string) => {
    if (!sel) return;
    const j = await act(() => fetch(`/api/support/${sel.id}`, {
      method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
    }));
    if (j) { if (successMsg) toast.success(successMsg); setSel(j.ticket); await load(); }
  };
  const closeTicket = async () => {
    if (!sel) return;
    const ok = await confirmDialog({
      title: 'Close this ticket?',
      description: 'Support will see it as resolved. You can reopen it here any time if the issue comes back.',
      confirmLabel: 'Close ticket',
    });
    if (ok) await patch({status: 'closed'}, 'Ticket closed. You can reopen it any time.');
  };
  const create = async () => {
    const j = await act(() => fetch('/api/support', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form),
    }));
    if (j) { toast.success('Ticket sent — Storvia support will reply right here.'); setForm({...form, subject: '', body: ''}); await load(); await open(j.ticket); }
  };

  return <div>
    {err && <p className="card" role="alert" style={{color: '#b91c1c', padding: 12}}>{err}</p>}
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
        <input className="input" aria-label="Ticket subject" placeholder="Subject — e.g. My store theme is not saving" value={form.subject}
          onChange={e => setForm({...form, subject: e.target.value})} maxLength={160}/>
        <textarea className="input" aria-label="Describe the problem" rows={4} placeholder="Describe the problem…" value={form.body}
          onChange={e => setForm({...form, body: e.target.value})} maxLength={5000}/>
        <div style={{display: 'flex', gap: 10, flexWrap: 'wrap'}}>
          <CustomSelect className="input" aria-label="Ticket category" value={form.category} onChange={e => setForm({...form, category: e.target.value})}>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</CustomSelect>
          <CustomSelect className="input" aria-label="Ticket priority" value={form.priority} onChange={e => setForm({...form, priority: e.target.value})}>
            {PRIORITIES.map(p => <option key={p} value={p}>{p} priority</option>)}</CustomSelect>
          {stores.length > 0 && <CustomSelect className="input" aria-label="Related store" value={form.storeSlug} onChange={e => setForm({...form, storeSlug: e.target.value})}>
            <option value="">No store</option>
            {stores.map(s => <option key={s.slug} value={s.slug}>{s.name} (/s/{s.slug})</option>)}</CustomSelect>}
          <button className="btn" disabled={busy || form.subject.trim().length < 3 || form.body.trim().length < 5} onClick={create}>Send to Storvia support</button>
        </div>
        {(form.subject || form.body) && (form.subject.trim().length < 3 || form.body.trim().length < 5) &&
          <p className="muted" style={{margin: 0, fontSize: 13}}>Add a subject and a short description of the issue to send.</p>}
      </div>
    </div>}

    {owner && <div className="card sv-filter-row" style={{padding: 14, marginBottom: 16}}>
      <input className="input" placeholder="Search…" value={q} onChange={e => filter(setQ)(e.target.value)} aria-label="Search tickets"/>
      {[['Status', status, setStatus, STATUSES], ['Priority', priority, setPriority, PRIORITIES], ['Category', category, setCategory, CATEGORIES]]
        .map(([label, v, set, opts]: any) => <CustomSelect key={label} className="input" value={v} onChange={e => filter(set)(e.target.value)} aria-label={label}>
          <option value="">All {label.toLowerCase()}</option>
          {opts.map((o: string) => <option key={o} value={o}>{o}</option>)}</CustomSelect>)}
    </div>}

    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', gap: 16, alignItems: 'start'}}>
      <div className="card" style={{padding: 8, maxHeight: 640, overflowY: 'auto'}}>
        {loading && rows.length === 0 && <p className="muted" style={{padding: 12}} aria-live="polite">Loading tickets…</p>}
        {!loading && rows.length === 0 && <EmptyState compact bare kind="tickets" filtered={owner} title={owner ? 'No tickets match' : undefined} description={owner ? 'New user tickets appear here instantly.' : 'Create one above and the Storvia owner will reply here.'} />}
        {rows.map(t => <button key={t.id} onClick={() => open(t)} style={{
          display: 'block', width: '100%', textAlign: 'left', padding: 12, borderRadius: 12, cursor: 'pointer',
          border: sel?.id === t.id ? '2px solid #65a30d' : '1px solid transparent', background: sel?.id === t.id ? '#f7fee7' : 'transparent',
        }}>
          <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4}}>
            <span style={badge(t.status)}>{t.status}</span><span style={badge(t.priority)}>{t.priority}</span>
            <span className="pill">{t.category}</span>{t.storeSlug && <span className="pill">/s/{t.storeSlug}</span>}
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
            <span style={badge(sel.status)}>{sel.status}</span><span style={badge(sel.priority)}>{sel.priority}</span><span className="pill">{sel.category}</span>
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
            value={reply} onChange={e => { setReply(e.target.value); saveDraft(e.target.value, internal); }} maxLength={5000}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !busy && reply.trim()) sendReply(); }}/>
          <div style={{display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10}}>
            <button className="btn" disabled={busy || !reply.trim()} onClick={sendReply}>{internal ? 'Save internal note' : 'Send reply'}</button>
            {owner && <label style={{display: 'flex', gap: 6, alignItems: 'center'}}>
              <input type="checkbox" style={{width:20,height:20}} checked={internal} onChange={e => { setInternal(e.target.checked); saveDraft(reply, e.target.checked); }}/> Internal note</label>}
            {reply.trim() && <span className="muted" style={{fontSize: 12}}>Draft kept for this ticket if you switch away.</span>}
            {!owner && (sel.status !== 'closed'
              ? <button className="btn secondary" disabled={busy} onClick={closeTicket}>Close ticket</button>
              : <button className="btn secondary" disabled={busy} onClick={() => patch({status: 'open'}, 'Ticket reopened.')}>Reopen</button>)}
          </div>
          {owner && <div style={{display: 'grid', gap: 10, marginTop: 18, borderTop: '1px solid #e2e8f0', paddingTop: 14}}>
            <div style={{display: 'flex', gap: 10, flexWrap: 'wrap'}}>
              <label>Status <CustomSelect aria-label="Ticket status" className="input" value={sel.status} onChange={e => patch({status: e.target.value}, `Ticket marked ${e.target.value}.`)}>
                {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</CustomSelect></label>
              <label>Priority <CustomSelect aria-label="Ticket priority" className="input" value={sel.priority} onChange={e => patch({priority: e.target.value}, `Priority set to ${e.target.value}.`)}>
                {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</CustomSelect></label>
            </div>
            <input className="input" aria-label="Assigned to (name or email)" placeholder="Assigned to (name/email)" defaultValue={sel.assignedTo || ''} key={'a' + sel.id}
              onBlur={e => e.target.value !== (sel.assignedTo || '') && patch({assignedTo: e.target.value}, e.target.value ? `Assigned to ${e.target.value}.` : 'Assignment cleared.')}/>
            <textarea className="input" rows={2} aria-label="Owner internal note about this ticket" placeholder="Owner internal note about this ticket…" defaultValue={sel.internalNote || ''} key={'n' + sel.id}
              onBlur={e => e.target.value !== (sel.internalNote || '') && patch({internalNote: e.target.value}, 'Internal note saved.')}/>
          </div>}
        </>}
      </div>
    </div>
  </div>;
}
