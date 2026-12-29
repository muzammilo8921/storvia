'use client';
// Order timeline + internal notes + tags (parity), order detail page.
// Entries are merged server-side: stored Order.timeline events (status /
// note / tag / draft) + derived courier/refund/return rows — see the page.
import { useRef, useState } from 'react';
import {humanError} from '@/lib/human-status';
import { useRouter } from 'next/navigation';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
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
  // Per-zone errors: one line at the card top sat far from the field/button
  // tapped and could be missed below the fold on a phone.
  const [errs, setErrs] = useState<Record<string, string>>({});
  const tagsDirty = tagText !== tags.join(', ');
  // Same-tick double-tap: `busy` is state, Add note fired twice and
  // Delete draft queued a second confirm.
  const actLock = useRef(false);
  const confirmLock = useRef(false);
  // Typed note / edited tags used to vanish silently on sidebar/bottom-nav
  // leave; guard like every other panel editor.
  useUnsavedGuard(!busy && (note.trim().length > 0 || tagsDirty), 'order note / tags');

  async function act(action: string, extra: Record<string, unknown>, okMsg: string) {
    if (actLock.current) return false;
    actLock.current = true;
    setBusy(action); setErrs((e) => ({ ...e, [action]: '' }));
    try {
      const r = await fetch(`/api/dashboard/${slug}/orders-actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, orderId, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) { setErrs((e) => ({ ...e, [action]: humanError({status:r.status,server:d.error,action:'Order update',dataSafe:'The order was not changed.'}) })); return false; }
      void okMsg; // result is visible in place (tags pills / timeline / status)
      // Tags typed during the save were overwritten by the sent text.
      if (action === 'tags-set') setTagText((cur) => cur === String(extra.tags || '')
        ? String(extra.tags || '').split(',').map((t) => t.trim()).filter(Boolean).join(', ') : cur);
      router.refresh();
      return true;
    } catch { setErrs((e) => ({ ...e, [action]: 'Network error — nothing was changed.' })); return false; }
    finally { actLock.current = false; setBusy(''); }
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <h3 style={{ marginTop: 0 }}>Timeline &amp; notes</h3>
      {status === 'draft' && canManageDraft && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <button className="btn small" style={{ minHeight: 44 }} disabled={!!busy}
            onClick={() => act('draft-convert', {}, 'Draft converted to a pending order.')}>
            {busy === 'draft-convert' ? 'Converting…' : 'Convert to order'}
          </button>
          <button className="btn danger small" style={{ minHeight: 44 }} disabled={!!busy} onClick={async () => {
            if (confirmLock.current) return;
            confirmLock.current = true;
            const ok = await confirm({ title: 'Delete this draft?', danger: true,
              description: 'The draft and its lines are removed. No stock was taken, so nothing is restocked.',
              confirmLabel: 'Delete draft', cancelLabel: 'Keep draft' })
              .finally(() => { confirmLock.current = false; });
            if (ok && await act('draft-delete', {}, 'Draft deleted.'))
              router.push(`/dashboard/${slug}/orders`);
          }}>Delete draft</button>
          <span className="muted" style={{ fontSize: 13 }}>Stock is taken on convert.</span>
        </div>
      )}
      {(errs['draft-convert'] || errs['draft-delete']) && <div className="error" role="alert">{errs['draft-convert'] || errs['draft-delete']}</div>}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input className="input" style={{ flex: '1 1 220px', minHeight: 44 }} value={tagText} aria-label="Order tags"
          aria-invalid={!!errs['tags-set']} aria-describedby={errs['tags-set'] ? 'ot-tags-err' : undefined}
          placeholder="Tags, comma separated" onChange={(e) => { setTagText(e.target.value);
            if (errs['tags-set']) setErrs((x) => ({ ...x, 'tags-set': '' })); }} />
        <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy || !tagsDirty}
          onClick={() => act('tags-set', { tags: tagText }, 'Tags saved.')}>{busy === 'tags-set' ? 'Saving…' : 'Save tags'}</button>
        {(tagsDirty || busy === 'tags-set') && <SaveStatus dirty={tagsDirty} busy={busy === 'tags-set'} />}
      </div>
      {errs['tags-set'] && <div id="ot-tags-err" className="error" role="alert" style={{ marginBottom: 10 }}>{errs['tags-set']}</div>}
      {tags.length > 0 && <p style={{ margin: '0 0 10px' }}>
        {tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4 }}>{t}</span>)}</p>}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <input className="input" style={{ flex: '1 1 220px', minHeight: 44 }} value={note} aria-label="Internal note"
          aria-invalid={!!errs['note-add']} aria-describedby={errs['note-add'] ? 'ot-note-err' : undefined}
          placeholder="Internal note (customer never sees this)"
          onChange={(e) => { setNote(e.target.value);
            if (errs['note-add']) setErrs((x) => ({ ...x, 'note-add': '' })); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) { const sent = note;
            void act('note-add', { body: sent }, 'Note added.')
              .then((ok) => ok && setNote((cur) => cur === sent ? '' : cur)); } }} />
        <button className="btn secondary small" style={{ minHeight: 44 }} disabled={!!busy || !note.trim()}
          onClick={() => { const sent = note;
            void act('note-add', { body: sent }, 'Note added.')
              .then((ok) => ok && setNote((cur) => cur === sent ? '' : cur)); }}>
          {busy === 'note-add' ? 'Adding…' : 'Add note'}</button>
      </div>
      {errs['note-add'] && <div id="ot-note-err" className="error" role="alert" style={{ marginBottom: 10 }}>{errs['note-add']}</div>}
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
