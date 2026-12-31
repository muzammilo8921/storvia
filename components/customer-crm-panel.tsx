'use client';
// Customer profile CRM (FEATURE-PARITY §06 A7/A8/A10): tags editor, pinned
// note, dated notes + timeline (orders/reviews/events merged), address book.
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from './toast';
import { normalizeTags } from '@/lib/customer-segments';
import { PhoneInput, CountrySelect } from './country-select';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';
import { panelLabel } from './panel-label';
import { panelDate } from './panel-date';

export type CrmAddress = { id: string; label: string; name: string; phone: string; line: string; city: string; country: string; isDefault: boolean };
export type TimelineItem = { id: string; kind: string; body: string; actor: string; at: string };

async function crm(slug: string, body: any) {
  const r = await fetch(`/api/dashboard/${encodeURIComponent(slug)}/crm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  // ok:'false' / empty-200 read as saved (pinned note dirty cleared).
  if (r.ok && d?.ok !== true) throw new Error('That change could not be confirmed — refresh and check before trying again.');
  if (!r.ok) throw new Error(humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,action:'Customer update',dataSafe:'Nothing was changed.'}));
  return d;
}
const KIND_LABEL: Record<string, string> = {
  note: 'Note', tag: 'Tags', address: 'Address', import: 'Import',
  order: 'Order', review: 'Review', created: 'Joined', updated: 'Updated',
};
const emptyAddr = { label: 'Home', name: '', phone: '', line: '', city: '', country: '', isDefault: false };
// Corrupt props (object tag/label/body, null rows, bad date) crashed the
// whole customer page; normalise before first render and on echoes.
const cStr = (v: any) => typeof v === 'string' ? v : '';
// dec30-next93: 'VIP' + 'vip' listed as two tags; duplicate address/
// timeline ids listed twice and inflated the Address book count.
const normTags = (v: any): string[] => { if (!Array.isArray(v)) return [];
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of v) { if (typeof t !== 'string' || !t.trim()) continue;
    const k = t.trim().toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(t.trim()); } }
  return out; };
const dedupeById = <T extends { id: string }>(rows: T[]): T[] => {
  const seen = new Set<string>(); return rows.filter(r => !seen.has(r.id) && seen.add(r.id)); };
const normAddrs = (v: any): CrmAddress[] => dedupeById((Array.isArray(v) ? v : [])
  .filter((a: any) => a && typeof a === 'object' && (typeof a.id === 'string' || typeof a.id === 'number'))
  .map((a: any) => ({ id: String(a.id), label: cStr(a.label) || 'Address', name: cStr(a.name),
    phone: cStr(a.phone), line: cStr(a.line), city: cStr(a.city), country: cStr(a.country),
    isDefault: a.isDefault === true })));
const normTimeline = (v: any): TimelineItem[] => dedupeById((Array.isArray(v) ? v : [])
  .filter((t: any) => t && typeof t === 'object' && (typeof t.id === 'string' || typeof t.id === 'number'))
  .map((t: any) => ({ id: String(t.id), kind: cStr(t.kind) || 'note', body: cStr(t.body),
    actor: cStr(t.actor), at: cStr(t.at) && !isNaN(new Date(t.at).getTime()) ? t.at : '' })));

export function CustomerCrmPanel({ slug, customerId, canManage, initialTags, initialNote, initialAddresses, initialTimeline }: {
  slug: string; customerId: string; canManage: boolean;
  initialTags: string[]; initialNote: string; initialAddresses: CrmAddress[]; initialTimeline: TimelineItem[];
}) {
  const router = useRouter(); const confirm = useConfirm();
  const [tags, setTags] = useState(() => normTags(initialTags));
  const [tagInput, setTagInput] = useState('');
  const [note, setNote] = useState(() => cStr(initialNote)); const [savedNote, setSavedNote] = useState(() => cStr(initialNote)); // object note read '[object Object]' (next93)
  const [newNote, setNewNote] = useState('');
  const [addresses, setAddresses] = useState(() => normAddrs(initialAddresses));
  const [timeline, setTimeline] = useState(() => normTimeline(initialTimeline));
  const [addrForm, setAddrForm] = useState<any>(null); // null=closed, {...,id?}=editing
  const [addrSnap, setAddrSnap] = useState('');
  const acting = useRef(false);
  const newNoteRef = useRef(''); const tagInputRef = useRef(''); const addrFormRef = useRef<any>(null);
  const openAddr = async (f: any) => {
    if (acting.current) return; acting.current = true;
    try {
    if (addrForm && JSON.stringify(addrForm) !== addrSnap
      && !await confirm({title:'Discard the address you are typing?',danger:true,description:'It has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep typing'})) return;
    setAddrForm(f); addrFormRef.current = f; setAddrSnap(JSON.stringify(f));
    } finally { acting.current = false; }
  };
  const [busy, setBusy] = useState(false);
  // Errors render in the card/field tapped, not one banner at the very
  // top above Tags while the tap was in Address book / Timeline below.
  const [errs, setErrs] = useState<Record<string,string>>({});
  const [addrLineErr, setAddrLineErr] = useState('');
  const addrDirty = !!addrForm && JSON.stringify(addrForm) !== addrSnap;
  useUnsavedGuard(note !== savedNote || !!tagInput.trim() || !!newNote.trim() || addrDirty,
    'customer changes');
  const slotErr = (slot: string) => errs[slot]
    ? <div className="error" role="alert" style={{ margin: '10px 0' }}>{errs[slot]}</div> : null;

  async function run(fn: () => Promise<void>, slot = 'general', held = false) {
    if (!held && acting.current) return;
    if (!held) acting.current = true;
    setBusy(true); setErrs(e => ({ ...e, [slot]: '' }));
    try { await fn(); } catch (e: any) { setErrs(er => ({ ...er, [slot]: e?.message && e.message !== 'Failed to fetch' ? e.message : NETWORK_ERROR('Customer update') })); } finally { setBusy(false); if (!held) acting.current = false; }
  }
  const addressesFrom = (d: any, ok?: (list: CrmAddress[]) => boolean) => {
    if (!Array.isArray(d?.addresses)) throw new Error('That change could not be confirmed — refresh and check before trying again.');
    const list = normAddrs(d.addresses);
    // Stale echo (default still on the old address, deleted address
    // still listed, saved address missing) toasted done over no change.
    if (ok && !ok(list)) throw new Error('That change could not be confirmed — nothing here was cleared. Refresh and check before trying again.');
    return list;
  };
  const saveTags = async (next: string[], restore = '') => {
    let ok = true;
    await run(async () => {
      try {
        const d = await crm(slug, { action: 'tags-set', customerId, tags: next });
        // Echo missing the tag just added toasted "Tags saved." and ate it.
        if (!Array.isArray(d?.tags)
          || JSON.stringify(normTags(d.tags)) !== JSON.stringify(normalizeTags(next)))
          throw new Error('Tags could not be confirmed — refresh and check before trying again.');
        setTags(normTags(d.tags)); toast.success('Tags saved.'); router.refresh();
      } catch (e) { ok = false; throw e; }
    }, 'tag');
    // A failed save used to eat the typed tag (input cleared first) —
    // but restoring must not overwrite a newer tag typed meanwhile.
    if (!ok && restore && !tagInputRef.current.trim()) { tagInputRef.current = restore; setTagInput(restore); }
  };
  const addTag = () => {
    const next = normalizeTags([...tags, tagInput]);
    if (next.length === tags.length) { setErrs(e => ({ ...e, tag: `“${tagInput.trim()}” is already on this customer — nothing added.` })); return; }
    const typed = tagInput; tagInputRef.current = ''; setTagInput(''); saveTags(next, typed);
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {slotErr('general')}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Tags</h3>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {tags.length === 0 && <span className="muted">No tags yet.</span>}
          {tags.map((t) => (
            <span key={t} className="pill">{t}
              {canManage && <button aria-label={`Remove tag ${t}`} disabled={busy}
                style={{ marginLeft: 2, minWidth: 44, minHeight: 44, background: 'none', border: 0, cursor: 'pointer', color: 'inherit', fontSize: 18 }}
                onClick={() => saveTags(tags.filter((x) => x !== t))}>×</button>}
            </span>
          ))}
        </div>
        {canManage && <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <input className="input" aria-label="Add tag" placeholder="Add tag (e.g. vip, wholesale)" value={tagInput} maxLength={40}
            onChange={(e) => { tagInputRef.current = e.target.value; setTagInput(e.target.value); setErrs(er => ({ ...er, tag: '' })); }}
            aria-invalid={!!errs.tag} aria-describedby={errs.tag ? 'crm-tag-err' : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
          <button className="btn secondary" style={{minHeight:44}} disabled={busy || !tagInput.trim()} onClick={addTag}>Add</button>
        </div>}
        {errs.tag && <p id="crm-tag-err" role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:650}}>{errs.tag}</p>}
        {canManage && <><h3>Pinned note</h3>
        <>
          <textarea className="input" aria-label="Pinned note" rows={2} value={note} maxLength={2000}
            placeholder="Private staff note — never shown to the customer"
            onChange={(e) => setNote(e.target.value)} />
          {slotErr('note')}
          <div className="row" style={{ gap: 10, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {(note !== savedNote || savedNote) && <SaveStatus dirty={note !== savedNote} busy={busy} />}
            <button className="btn secondary" style={{ minHeight: 44 }} disabled={busy || note === savedNote}
              onClick={() => run(async () => {
                const sent = note;
                const d = await crm(slug, { action: 'note-set', customerId, note: sent });
                // A different-note echo set savedNote, so SaveStatus lied.
                if (d?.note !== sent) throw new Error('Note could not be confirmed — your note is kept. Refresh and check before saving again.');
                setSavedNote(d.note); router.refresh();
              }, 'note')}>Save note</button>
          </div>
        </></>}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Address book ({addresses.length})</h3>{slotErr('addrList')}
        {addresses.length === 0 && <p className="muted">No saved addresses.</p>}
        {addresses.map((a) => (
          <div key={a.id} className="row between" style={{ gap: 10, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid rgba(0,0,0,.06)' }}>
            <span><b>{a.label}</b>{a.isDefault && <span className="pill" style={{ marginLeft: 8 }}>Default</span>}<br />
              <span className="muted">{[a.name, a.line, a.city, a.country, a.phone].filter(Boolean).join(' · ')}</span></span>
            {canManage && <span className="row" style={{ gap: 6 }}>
              {!a.isDefault && <button className="btn secondary small" style={{minHeight:44}} disabled={busy} onClick={() => run(async () => {
                const d = await crm(slug, { action: 'address-default', customerId, addressId: a.id });
                setAddresses(addressesFrom(d, l => l.some(x => x.id === a.id && x.isDefault))); toast.success('Default address set.'); router.refresh();
              }, 'addrList')}>Make default</button>}
              <button className="btn secondary small" style={{minHeight:44}} onClick={() => openAddr({ ...a })}>Edit</button>
              <button className="btn danger small" style={{minHeight:44}} disabled={busy} onClick={async () => {
                if (acting.current) return; acting.current = true;
                try {
                if (!await confirm({title:`Delete the ${a.label} address?`,danger:true,description:'This saved address is removed for good. Past orders keep their own address.',confirmLabel:'Delete address',cancelLabel:'Keep it'})) return;
                const addrAtTap = addrFormRef.current;
                await run(async () => {
                const d = await crm(slug, { action: 'address-delete', customerId, addressId: a.id });
                setAddresses(addressesFrom(d, l => !l.some(x => x.id === a.id)));
                // Typing in that address during the delete is kept unsaved.
                if (addrFormRef.current?.id === a.id
                    && JSON.stringify(addrFormRef.current) === JSON.stringify(addrAtTap)) { setAddrForm(null); addrFormRef.current = null; }
                toast.success('Address deleted.'); router.refresh();
              }, 'addrList', true);
                } finally { acting.current = false; }}}>Delete</button>
            </span>}
          </div>
        ))}
        {canManage && !addrForm && <button className="btn secondary" style={{ marginTop: 10, minHeight: 44 }}
          onClick={() => openAddr({ ...emptyAddr, country: 'Pakistan' })}>+ Add address</button>}
        {canManage && addrForm && (
          <form style={{ marginTop: 12 }} noValidate onSubmit={(e) => {
            e.preventDefault();
            if (!String(addrForm.line || '').trim()) { setAddrLineErr('Write the address line first — the rest can stay blank.');
              document.getElementById('crm-addr-line')?.focus(); return; }
            const sentAddr = addrForm;
            run(async () => {
              const { id, ...address } = sentAddr;
              const d = await crm(slug, { action: id ? 'address-update' : 'address-add', customerId, addressId: id, address });
              setAddresses(addressesFrom(d, l => l.some(x =>
                x.line === String(address.line || '').trim() && (!id || x.id === String(id)))));
              // Newer address edits typed during the save stay open + dirty.
              if (JSON.stringify(addrFormRef.current) === JSON.stringify(sentAddr)) { setAddrForm(null); addrFormRef.current = null; toast.success('Address saved.'); }
              else { setAddrSnap(JSON.stringify(sentAddr)); toast.success('Address saved — newer edits are not saved yet.'); }
              router.refresh();
            }, 'addr');
          }}>
            <div className="form-grid">
              {(['label', 'name', 'city'] as const).map((k) => (
                <div key={k}><label htmlFor={`crm-addr-${k}`} style={{ textTransform: 'capitalize' }}>{k}</label>
                  <input id={`crm-addr-${k}`} className="input" autoComplete="off" value={addrForm[k] || ''} onChange={(e) => { const n={ ...addrForm, [k]: e.target.value }; addrFormRef.current=n; setAddrForm(n); }} /></div>
              ))}
              <div><label htmlFor="crm-addr-phone">Phone</label><PhoneInput id="crm-addr-phone" ariaLabel="Phone" autoComplete="off" value={addrForm.phone || ''} onChange={(v) => { const n={ ...addrForm, phone: v }; addrFormRef.current=n; setAddrForm(n); }} /></div>
              <div><label htmlFor="crm-addr-country">Country</label><CountrySelect id="crm-addr-country" ariaLabel="Country" valueMode="name" value={addrForm.country || ''} onChange={(v) => { const n={ ...addrForm, country: v }; addrFormRef.current=n; setAddrForm(n); }} /></div>
              <div style={{ gridColumn: '1/-1' }}><label htmlFor="crm-addr-line">Address line</label>
                <input id="crm-addr-line" className="input" autoComplete="off" value={addrForm.line || ''} aria-invalid={!!addrLineErr}
                  aria-describedby={addrLineErr ? 'crm-addr-line-err' : undefined}
                  onChange={(e) => { const n={ ...addrForm, line: e.target.value }; addrFormRef.current=n; setAddrForm(n); setAddrLineErr(''); }} />
                {addrLineErr && <p id="crm-addr-line-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650}}>{addrLineErr}</p>}</div>
            </div>
            <label className="row" style={{ gap: 8, marginTop: 10, minHeight: 44, alignItems: 'center' }}>
              <input type="checkbox" checked={!!addrForm.isDefault}
                onChange={(e) => { const n={ ...addrForm, isDefault: e.target.checked }; addrFormRef.current=n; setAddrForm(n); }} /> Default address
            </label>
            {slotErr('addr')}
            <div className="row" style={{ gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {addrDirty && <SaveStatus dirty busy={busy} />}
              <button className="btn" style={{minHeight:44}} disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
              <button type="button" className="btn secondary" style={{minHeight:44}} onClick={async () => {
                if (acting.current) return; acting.current = true;
                try {
                if (JSON.stringify(addrForm) !== addrSnap
                  && !await confirm({title:'Discard the address you are typing?',danger:true,description:'It has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep typing'})) return;
                setAddrForm(null); addrFormRef.current = null;
                } finally { acting.current = false; }
              }}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Timeline</h3>
        {canManage && <div className="row" style={{ gap: 8, marginBottom: 14 }}>
          <input className="input" aria-label="Add a timeline note" placeholder="Add a timeline note…" value={newNote} maxLength={2000}
            onChange={(e) => { newNoteRef.current = e.target.value; setNewNote(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); } }} />
          <button className="btn secondary" style={{minHeight:44}} disabled={busy || !newNote.trim()} onClick={() => { const sentNote = newNote; run(async () => {
            const d = await crm(slug, { action: 'note-add', customerId, body: sentNote });
            if (!d?.data?.id || d.data.body !== sentNote.trim() || d.data.kind !== 'note')
              throw new Error('Note could not be confirmed — your note is kept. Refresh and check before adding it again.');
            setTimeline(tl => [...normTimeline([d.data]), ...tl]);
            // Next note typed during the save stays, not cleared.
            if (newNoteRef.current === sentNote) { newNoteRef.current = ''; setNewNote(''); toast.success('Note added.'); }
            else toast.success('Note added — the newer note typed is not saved yet.');
          }, 'timeline'); }}>Add note</button>
        </div>}
        {slotErr('timeline')}
        {timeline.length === 0 && <p className="muted">Nothing yet — orders, reviews and your notes will appear here.</p>}
        <div style={{ display: 'grid', gap: 0 }}>
          {timeline.map((t) => (
            <div key={t.id} className="row between" style={{ gap: 10, padding: '8px 0', borderTop: '1px solid rgba(0,0,0,.06)', alignItems: 'flex-start' }}>
              <span><span className="pill">{KIND_LABEL[t.kind] || panelLabel(t.kind)}</span>{' '}
                {t.kind === 'order'
                  ? <Link href={`/dashboard/${encodeURIComponent(slug)}/orders/${encodeURIComponent(t.id.replace('order-', ''))}`} style={{display:'inline-flex',alignItems:'center',minHeight:44}}>{t.body}</Link>
                  : t.body}
                {t.actor && <span className="muted"> · {t.actor}</span>}</span>
              <span className="row" style={{ gap: 6, whiteSpace: 'nowrap' }}>
                <span className="muted" style={{ fontSize: 12 }}>{panelDate(t.at)}</span>
                {canManage && t.kind === 'note' && <button className="btn danger small" style={{minWidth:44,minHeight:44}} aria-label="Delete note" disabled={busy}
                  onClick={async () => {
                    if (acting.current) return; acting.current = true;
                    try {
                    if (!await confirm({title:'Delete this timeline note?',danger:true,description:'It is removed for good.',confirmLabel:'Delete note',cancelLabel:'Keep it'})) return;
                    await run(async () => {
                    await crm(slug, { action: 'note-delete', id: t.id });
                    setTimeline(tl => tl.filter((x) => x.id !== t.id)); toast.success('Note deleted.');
                  }, 'timeline', true);
                    } finally { acting.current = false; }}}>×</button>}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
