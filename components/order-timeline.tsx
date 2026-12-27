'use client';
// Order timeline + internal notes + tags (parity), order detail page.
// Entries are merged server-side: stored Order.timeline events (status /
// note / tag / draft) + derived courier/refund/return rows — see the page.
import { useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { toast } from './toast';
import type { OrderTimelineEvent } from '@/lib/order-detail';

export function OrderTimeline({ slug, orderId, status, tags, events, canManageDraft }: {
  slug: string; orderId: string; status: string; tags: string[];
  events: OrderTimelineEvent[]; canManageDraft: boolean;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [note, setNote] = useState('');
  const [tagText, setTagText] = useState(tags.join(', '));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  async function act(action: string, extra: Record<string, unknown>, okMsg: string) {
    if (busy) return;
    setBusy(action); setErr('');
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, orderId, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(humanError({status:r.status,server:d.error,action:'Order update',dataSafe:'The order was not changed.'})); return false; }
      toast.success(okMsg);
      router.refresh();
      return true;
    } catch { setErr('Network error — nothing was changed.'); return false; }
    finally { setBusy(''); }
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Timeline &amp; notes</h3>
      {status === 'draft' && canManageDraft && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <button className="btn small" disabled={!!busy}
            onClick={() => act('draft-convert', {}, 'Draft converted to a pending order.')}>
            {busy === 'draft-convert' ? 'Converting…' : 'Convert to order'}
          </button>
          <button className="btn danger small" disabled={!!busy} onClick={async () => {
            if (await confirm({ title: 'Delete this draft?', danger: true,
              description: 'The draft and its lines are removed. No stock was taken, so nothing is restocked.',
              confirmLabel: 'Delete draft', cancelLabel: 'Keep draft' })) {
              if (await act('draft-delete', {}, 'Draft deleted.'))
                router.push(`/dashboard/${slug}/orders`);
            }
          }}>Delete draft</button>
          <span className="muted" style={{ fontSize: 13 }}>Stock is taken on convert.</span>
        </div>
      )}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input className="input" style={{ flex: '1 1 220px' }} value={tagText} aria-label="Order tags"
          placeholder="Tags, comma separated" onChange={(e) => setTagText(e.target.value)} />
        <button className="btn secondary small" disabled={!!busy}
          onClick={() => act('tags-set', { tags: tagText }, 'Tags saved.')}>Save tags</button>
      </div>
      {tags.length > 0 && <p style={{ margin: '0 0 10px' }}>
        {tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4 }}>{t}</span>)}</p>}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <input className="input" style={{ flex: '1 1 220px' }} value={note} aria-label="Internal note"
          placeholder="Internal note (customer never sees this)"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && note.trim())
            void act('note-add', { body: note }, 'Note added.').then((ok) => ok && setNote('')); }} />
        <button className="btn secondary small" disabled={!!busy || !note.trim()}
          onClick={() => void act('note-add', { body: note }, 'Note added.').then((ok) => ok && setNote(''))}>
          Add note</button>
      </div>
      {events.length === 0
        ? <p className="muted">No timeline events yet.</p>
        : <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
            {events.map((e) => (
              <li key={e.id} className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 999, marginTop: 6, flex: '0 0 auto',
                  background: e.kind === 'note' ? '#a3e635' : e.kind === 'status' ? '#6d28d9' : '#d1d5db' }} />
                <span><b style={{ textTransform: 'capitalize' }}>{e.kind}</b> · {e.body}
                  <br /><span className="muted" style={{ fontSize: 12 }}>
                    {new Date(e.at).toLocaleString()}{e.actor ? ` · ${e.actor}` : ''}</span></span>
              </li>
            ))}
          </ol>}
    </div>
  );
}
