'use client';
// Customer profile CRM (FEATURE-PARITY §06 A7/A8/A10): tags editor, pinned
// note, dated notes + timeline (orders/reviews/events merged), address book.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from './toast';
import { normalizeTags } from '@/lib/customer-segments';
import { PhoneInput, CountrySelect } from './country-select';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useConfirm } from './modal-drawer';
import { useUnsavedGuard } from './use-unsaved-guard';
import { SaveStatus } from './save-status';

export type CrmAddress = { id: string; label: string; name: string; phone: string; line: string; city: string; country: string; isDefault: boolean };
export type TimelineItem = { id: string; kind: string; body: string; actor: string; at: string };

async function crm(slug: string, body: any) {
  const r = await fetch(`/api/dashboard/${slug}/crm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(humanError({status:r.status,server:d.error,action:'Customer update',dataSafe:'Nothing was changed.'}));
  return d;
}
const KIND_LABEL: Record<string, string> = {
  note: 'Note', tag: 'Tags', address: 'Address', import: 'Import',
  order: 'Order', review: 'Review', created: 'Joined', updated: 'Updated',
};
const emptyAddr = { label: 'Home', name: '', phone: '', line: '', city: '', country: '', isDefault: false };

export function CustomerCrmPanel({ slug, customerId, canManage, initialTags, initialNote, initialAddresses, initialTimeline }: {
  slug: string; customerId: string; canManage: boolean;
  initialTags: string[]; initialNote: string; initialAddresses: CrmAddress[]; initialTimeline: TimelineItem[];
}) {
  const router = useRouter(); const confirm = useConfirm();
  const [tags, setTags] = useState(initialTags);
  const [tagInput, setTagInput] = useState('');
  const [note, setNote] = useState(initialNote); const [savedNote, setSavedNote] = useState(initialNote);
  const [newNote, setNewNote] = useState('');
  const [addresses, setAddresses] = useState(initialAddresses);
  const [timeline, setTimeline] = useState(initialTimeline);
  const [addrForm, setAddrForm] = useState<any>(null); // null=closed, {...,id?}=editing
  const [addrSnap, setAddrSnap] = useState('');
  const openAddr = async (f: any) => {
    if (addrForm && JSON.stringify(addrForm) !== addrSnap
      && !await confirm({title:'Discard the address you are typing?',danger:true,description:'It has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep typing'})) return;
    setAddrForm(f); setAddrSnap(JSON.stringify(f));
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

  async function run(fn: () => Promise<void>, slot = 'general') {
    if (busy) return; setBusy(true); setErrs(e => ({ ...e, [slot]: '' }));
    try { await fn(); } catch (e: any) { setErrs(er => ({ ...er, [slot]: e?.message && e.message !== 'Failed to fetch' ? e.message : NETWORK_ERROR('Customer update') })); } finally { setBusy(false); }
  }
  const saveTags = async (next: string[], restore = '') => {
    let ok = true;
    await run(async () => {
      try {
        const d = await crm(slug, { action: 'tags-set', customerId, tags: next });
        setTags(d.tags); toast.success('Tags saved.'); router.refresh();
      } catch (e) { ok = false; throw e; }
    }, 'tag');
    // A failed save used to eat the typed tag (input cleared first).
    if (!ok && restore) setTagInput(restore);
  };
  const addTag = () => {
    const next = normalizeTags([...tags, tagInput]);
    if (next.length === tags.length) { setErrs(e => ({ ...e, tag: `“${tagInput.trim()}” is already on this customer — nothing added.` })); return; }
    const typed = tagInput; setTagInput(''); saveTags(next, typed);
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
            onChange={(e) => { setTagInput(e.target.value); setErrs(er => ({ ...er, tag: '' })); }}
            aria-invalid={!!errs.tag} aria-describedby={errs.tag ? 'crm-tag-err' : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
          <button className="btn secondary" style={{minHeight:44}} disabled={busy || !tagInput.trim()} onClick={addTag}>Add</button>
        </div>}
        {errs.tag && <p id="crm-tag-err" role="alert" style={{margin:'8px 0 0',color:'#b91c1c',fontWeight:650}}>{errs.tag}</p>}
        <h3>Pinned note</h3>
        {canManage ? <>
          <textarea className="input" aria-label="Pinned note" rows={2} value={note} maxLength={2000}
            placeholder="Private staff note — never shown to the customer"
            onChange={(e) => setNote(e.target.value)} />
          {slotErr('note')}
          <div className="row" style={{ gap: 10, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {(note !== savedNote || savedNote) && <SaveStatus dirty={note !== savedNote} busy={busy} />}
            <button className="btn secondary" style={{ minHeight: 44 }} disabled={busy || note === savedNote}
              onClick={() => run(async () => {
                await crm(slug, { action: 'note-set', customerId, note });
                setSavedNote(note); router.refresh();
              }, 'note')}>Save note</button>
          </div>
        </> : <p className="muted">{note || 'No note.'}</p>}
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
                setAddresses(d.addresses); toast.success('Default address set.'); router.refresh();
              }, 'addrList')}>Make default</button>}
              <button className="btn secondary small" style={{minHeight:44}} onClick={() => openAddr({ ...a })}>Edit</button>
              <button className="btn danger small" style={{minHeight:44}} disabled={busy} onClick={async () => {
                if (!await confirm({title:`Delete the ${a.label} address?`,danger:true,description:'This saved address is removed for good. Past orders keep their own address.',confirmLabel:'Delete address',cancelLabel:'Keep it'})) return;
                run(async () => {
                const d = await crm(slug, { action: 'address-delete', customerId, addressId: a.id });
                setAddresses(d.addresses); if (addrForm?.id === a.id) setAddrForm(null); toast.success('Address deleted.'); router.refresh();
              }, 'addrList');}}>Delete</button>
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
            run(async () => {
              const { id, ...address } = addrForm;
              const d = await crm(slug, { action: id ? 'address-update' : 'address-add', customerId, addressId: id, address });
              setAddresses(d.addresses); setAddrForm(null);
              toast.success('Address saved.'); router.refresh();
            }, 'addr');
          }}>
            <div className="form-grid">
              {(['label', 'name', 'city'] as const).map((k) => (
                <div key={k}><label htmlFor={`crm-addr-${k}`} style={{ textTransform: 'capitalize' }}>{k}</label>
                  <input id={`crm-addr-${k}`} className="input" value={addrForm[k] || ''} onChange={(e) => setAddrForm({ ...addrForm, [k]: e.target.value })} /></div>
              ))}
              <div><label>Phone</label><PhoneInput value={addrForm.phone || ''} onChange={(v) => setAddrForm({ ...addrForm, phone: v })} /></div>
              <div><label>Country</label><CountrySelect valueMode="name" value={addrForm.country || ''} onChange={(v) => setAddrForm({ ...addrForm, country: v })} /></div>
              <div style={{ gridColumn: '1/-1' }}><label htmlFor="crm-addr-line">Address line</label>
                <input id="crm-addr-line" className="input" value={addrForm.line || ''} aria-invalid={!!addrLineErr}
                  aria-describedby={addrLineErr ? 'crm-addr-line-err' : undefined}
                  onChange={(e) => { setAddrForm({ ...addrForm, line: e.target.value }); setAddrLineErr(''); }} />
                {addrLineErr && <p id="crm-addr-line-err" role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650}}>{addrLineErr}</p>}</div>
            </div>
            <label className="row" style={{ gap: 8, marginTop: 10, minHeight: 44, alignItems: 'center' }}>
              <input type="checkbox" checked={!!addrForm.isDefault}
                onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })} /> Default address
            </label>
            {slotErr('addr')}
            <div className="row" style={{ gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {addrDirty && <SaveStatus dirty busy={busy} />}
              <button className="btn" style={{minHeight:44}} disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
              <button type="button" className="btn secondary" style={{minHeight:44}} onClick={async () => {
                if (JSON.stringify(addrForm) !== addrSnap
                  && !await confirm({title:'Discard the address you are typing?',danger:true,description:'It has not been saved.',confirmLabel:'Discard',cancelLabel:'Keep typing'})) return;
                setAddrForm(null);
              }}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Timeline</h3>
        {canManage && <div className="row" style={{ gap: 8, marginBottom: 14 }}>
          <input className="input" aria-label="Add a timeline note" placeholder="Add a timeline note…" value={newNote} maxLength={2000}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); } }} />
          <button className="btn secondary" style={{minHeight:44}} disabled={busy || !newNote.trim()} onClick={() => run(async () => {
            const d = await crm(slug, { action: 'note-add', customerId, body: newNote });
            setTimeline([d.data, ...timeline]); setNewNote(''); toast.success('Note added.');
          }, 'timeline')}>Add note</button>
        </div>}
        {slotErr('timeline')}
        {timeline.length === 0 && <p className="muted">Nothing yet — orders, reviews and your notes will appear here.</p>}
        <div style={{ display: 'grid', gap: 0 }}>
          {timeline.map((t) => (
            <div key={t.id} className="row between" style={{ gap: 10, padding: '8px 0', borderTop: '1px solid rgba(0,0,0,.06)', alignItems: 'flex-start' }}>
              <span><span className="pill">{KIND_LABEL[t.kind] || t.kind}</span>{' '}
                {t.kind === 'order'
                  ? <Link href={`/dashboard/${slug}/orders/${t.id.replace('order-', '')}`} style={{display:'inline-flex',alignItems:'center',minHeight:44}}>{t.body}</Link>
                  : t.body}
                {t.actor && <span className="muted"> · {t.actor}</span>}</span>
              <span className="row" style={{ gap: 6, whiteSpace: 'nowrap' }}>
                <span className="muted" style={{ fontSize: 12 }}>{new Date(t.at).toLocaleDateString()}</span>
                {canManage && t.kind === 'note' && <button className="btn danger small" style={{minWidth:44,minHeight:44}} aria-label="Delete note" disabled={busy}
                  onClick={async () => {
                    if (!await confirm({title:'Delete this timeline note?',danger:true,description:'It is removed for good.',confirmLabel:'Delete note',cancelLabel:'Keep it'})) return;
                    run(async () => {
                    await crm(slug, { action: 'note-delete', id: t.id });
                    setTimeline(timeline.filter((x) => x.id !== t.id)); toast.success('Note deleted.');
                  }, 'timeline');}}>×</button>}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
