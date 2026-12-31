'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import CustomSelect from './custom-select';
import { reasonLabel, toMajor } from '@/lib/returns';
import { RETURN_FILTERS, refundMethodLabel, refundStatusLabel, returnKindLabel, returnOutcomeLabel, returnStatusLabel } from './returns-labels';
import { PanelPagination } from '@/components/panel-pagination';
import { useConfirm } from './modal-drawer';
import { humanError, NETWORK_ERROR } from '@/lib/human-status';
import { useUnsavedGuard } from './use-unsaved-guard';
const B44 = { minHeight: 44 } as const;
// Labels/filters from returns-labels (next134): the old underscore
// splitter read "Cod payout" / "In transit" (filter said "On its
// way back"), blank kind/outcome a bare arrow, unknown status as
// fact, and cancelled cases had no filter button.
const when = (v: any) => { const d = new Date(v);
  if (isNaN(d.getTime()) || d.getFullYear() > 2100) return 'date unknown';
  const today = new Date(); const y = new Date(Date.now() - 864e5);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today, ${time}`;
  if (d.toDateString() === y.toDateString()) return `yesterday, ${time}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`; };

export function ReturnsQueue({ slug, canWrite }: { slug: string; canWrite: boolean }) {
  const router = useRouter(); const confirmDialog = useConfirm();
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(10);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<{zone:string;text:string;ok?:boolean}|null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({});
  const [receive, setReceive] = useState<Record<string, Record<string, { r: any; s: any; d: any }>>>({});
  const [notes, setNotes] = useState<Record<string, string>>({}); // payout ref / instructions / decline reason, typed inline
  const [busy, setBusy] = useState('');
  // First-tap lock incl. confirms (busy state was stale same-tick, so a
  // double-tap queued a second Mark-paid/Settle confirm).
  const acting = useRef(false); const loadSeq = useRef(0);
  const withLock = async (fn: () => Promise<void>) => { if (acting.current) return;
    acting.current = true; try { await fn(); } finally { acting.current = false; } };
  const notesRef = useRef(notes); notesRef.current = notes;
  const receiveRef = useRef(receive); receiveRef.current = receive;
  // Guard true changes only: deleting prefilled instructions counts, and
  // quantities typed back to their starting values do not.
  const notesDirty = !!data && [...(data.cases||[]), ...(data.pendingPayouts||[])].some((c:any) =>
    c.id in notes && notes[c.id] !== (c.instructions ?? ''));
  const receiveDirty = !!data && (data.cases||[]).some((c:any) => (c.lines||[]).some((l:any) => {
    const v = receive[c.id]?.[l.id]; if (!v) return false;
    return v.r !== (l.qtyReceived || l.qtyRequested) || v.s !== (l.qtyRestock || l.qtyRequested) || v.d !== (l.qtyDamaged || 0);
  }));
  useUnsavedGuard(notesDirty || receiveDirty, 'return notes / quantities');
  async function load() {
    const seq = ++loadSeq.current;
    try {
      const r = await fetch(`/api/dashboard/${slug}/returns${filter ? `?status=${filter}` : ''}`);
      const d = await r.json().catch(() => ({}));
      if (seq !== loadSeq.current) return; // stale filter reply cannot land last
      if (r.ok && d?.ok === true && Array.isArray(d.cases)) {
        // Null rows / object fields / missing report crashed the queue.
        const str=(v:any)=>typeof v==='string'?v:'';
        const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:0;
        const rows=(v:any)=>{const seen=new Set<string>();return (Array.isArray(v)?v:[]).filter((x:any)=>{
          if(!x||typeof x!=='object'||typeof x.id!=='string'||seen.has(x.id))return false;seen.add(x.id);return true;});};
        const order=(o:any)=>o&&typeof o==='object'?{id:str(o.id),number:str(o.number)||'Order',
          name:str(o.name),email:str(o.email),currency:str(o.currency)||'PKR'}:null;
        setData({...d,
          pendingPayouts:rows(d.pendingPayouts).map((x:any)=>({...x,number:str(x.number)||'Payout',
            amountMinor:num(x.amountMinor),currency:str(x.currency)||'PKR',method:str(x.method),
            status:str(x.status),order:order(x.order)})),
          cases:rows(d.cases).map((c:any)=>({...c,number:str(c.number)||'Return',kind:str(c.kind),
            outcome:str(c.outcome),status:str(c.status),reasonCode:str(c.reasonCode),
            reasonNote:str(c.reasonNote),returnTracking:str(c.returnTracking),
            declineReason:str(c.declineReason),instructions:str(c.instructions),
            balanceDueMinor:num(c.balanceDueMinor),order:order(c.order),
            // javascript:/protocol-relative photo href rendered verbatim
            // (next88 probe) — only https or a plain internal path links.
            photoUrl:typeof c.photoUrl==='string'&&(/^(https:\/\/|\/(?![\/\\]))/.test(c.photoUrl.trim()))?c.photoUrl.trim():'',
            lines:rows(c.lines).map((l:any)=>({...l,title:str(l.title)||'Item',variant:str(l.variant),
              qtyRequested:Math.max(0,Math.trunc(num(l.qtyRequested))),
              qtyReceived:Math.max(0,Math.trunc(num(l.qtyReceived))),
              qtyRestock:Math.max(0,Math.trunc(num(l.qtyRestock))),
              qtyDamaged:Math.max(0,Math.trunc(num(l.qtyDamaged))),
              unitPaidMinor:num(l.unitPaidMinor),exchangeQty:num(l.exchangeQty)})),
            refunds:rows(c.refunds).map((x:any)=>({...x,number:str(x.number),amountMinor:num(x.amountMinor),
              currency:str(x.currency)||'PKR',method:str(x.method),status:str(x.status),
              storeCreditCode:str(x.storeCreditCode)}))})),
          // Duplicate/corrupt report rows printed twice as fact
          // ("2.7 · -3 · 1e+21", next88 probe) — first per key, whole capped.
          report:{byReason:(()=>{const seen=new Set<string>();return (Array.isArray(d.report?.byReason)?d.report.byReason:[])
              .filter((x:any)=>x&&typeof x==='object'&&str(x.reasonCode)&&!seen.has(str(x.reasonCode))&&!!seen.add(str(x.reasonCode)))
              .map((x:any)=>({reasonCode:str(x.reasonCode),count:Math.min(1000000,Math.max(0,Math.trunc(num(x.count))))}));})(),
            topReturned:(()=>{const seen=new Set<string>();return (Array.isArray(d.report?.topReturned)?d.report.topReturned:[])
              .filter((x:any)=>x&&typeof x==='object'&&!seen.has(str(x.title)||'Item')&&!!seen.add(str(x.title)||'Item'))
              .map((x:any)=>({title:str(x.title)||'Item',qty:Math.min(1000000,Math.max(0,Math.trunc(num(x.qty))))}));})()}});
        setErr(''); }
      else setErr('Could not load returns.');
    } catch { if (seq === loadSeq.current) setErr('Could not load returns. Check your connection.'); }
  }
  useEffect(() => { load(); }, [filter]); // eslint-disable-line
  // Callers hold the first-tap lock (withLock) incl. their confirm.
  async function act(url: string, body: any, okMsg: string, key = url) {
    setResult(null); setBusy(key);
    const sentNote = notesRef.current[key];
    const sentReceive = JSON.stringify(receiveRef.current[key] || null);
    let r: Response;
    try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { setBusy(''); setResult({zone:key,text:NETWORK_ERROR('Save')}); return; }
    const d = await r.json().catch(() => ({})); setBusy('');
    // Return actions echo the case, mark-paid the refund — a no-echo
    // 200 read "approved" and cleared the typed note.
    // Echo identity (next77): the right id still in its old status
    // (approve echo "requested" + ghost instructions, mark-paid echo
    // "pending") read approved/paid and cleared the typing. The
    // echoed status/message/quantities must match the action sent.
    const action=url.split('/').pop();
    const echoed=action==='mark-paid'
      ? d?.refund?.id===key&&d.refund.status==='paid'
      : d?.case?.id===key&&(
        action==='approve'?d.case.status==='approved'
          // Blank sent = server keeps the stored instructions.
          &&(!body.instructions
            ||d.case.instructions===String(body.instructions).slice(0,1000))
        :action==='decline'?d.case.status==='declined'
          &&d.case.declineReason===String(body.declineReason||'').slice(0,500)
        :action==='receive'?d.case.status==='inspected'&&Array.isArray(d.case.lines)
          &&(body.lines||[]).every((l:any)=>{const e=d.case.lines.find((x:any)=>x.id===l.lineId);
            return e&&e.qtyReceived===l.qtyReceived&&e.qtyRestock===l.qtyRestock
              &&e.qtyDamaged===l.qtyDamaged;})
        :action==='settle'?d.case.status==='completed'
        :false);
    if (!r.ok || d?.ok !== true || !echoed) { setResult({zone:key,text:r.ok&&d?.ok===true
      ?'This could not be confirmed — reload before trying again. Your typing is kept.'
      :humanError({ status: r.status, server: typeof d?.error==='string'?d.error:undefined, action: 'Save', dataSafe: 'Nothing was changed.' })}); return; }
    // Typing during the save is kept, not cleared as if it had saved.
    const newer = notesRef.current[key] !== sentNote ||
      JSON.stringify(receiveRef.current[key] || null) !== sentReceive;
    setResult({zone:key,ok:true,text:okMsg + (newer ? ' Your newer edits are not saved yet.' : '')});
    if (notesRef.current[key] === sentNote)
      setNotes(n => { const x = { ...n }; delete x[key]; return x; });
    if (JSON.stringify(receiveRef.current[key] || null) === sentReceive)
      setReceive(rv => { const x = { ...rv }; delete x[key]; return x; });
    await load(); router.refresh();
  }
  const fmt = (minor: number, cur = 'PKR') => `${cur} ${toMajor(minor, cur).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (!data) return err
    ? <p className="error" role="alert">{err} <button type="button" className="btn secondary small" style={B44} onClick={load}>Retry</button></p>
    : <p className="muted">Loading returns…</p>;
  const zoneResult = (zone: string) => result?.zone === zone
    ? <div className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'} style={{ marginTop: 10 }}>{result.text}</div> : null;
  return (
    <div>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row rq-filters134" style={{ gap: 10, flexWrap:'wrap', overflowX:'visible', width: '100%', margin: '14px 0', paddingBottom: 2 }}>
        {RETURN_FILTERS.map(([s, label]) => (
          <button key={s || 'all'} type="button" className={`btn small ${filter === s ? '' : 'secondary'}`} style={B44}
            aria-pressed={filter === s}
            onClick={() => withLock(async () => { if (s === filter) return;
              // Typed notes/quantities live on cases this filter may hide;
              // switching used to drop the unsaved guard with them unseen.
              if ((notesDirty || receiveDirty) && !(await confirmDialog({ title: 'Discard typed return notes / quantities?', danger: true,
                description: 'What you typed on a return below is not saved yet. Changing the filter hides that return and discards it.',
                confirmLabel: 'Discard and filter', cancelLabel: 'Stay here' }))) return;
              setNotes({}); setReceive({}); setFieldErr({}); setResult(null); setFilter(s); setPage(1); })}>{label}</button>
        ))}
        <Link className="btn secondary small" style={B44} href={`/dashboard/${slug}/settings#settings-orders-returns`}>Return rules in Settings</Link>
      </div>

      {result && !(data.pendingPayouts||[]).some((r:any)=>r.id===result.zone)
        && !data.cases.some((c:any)=>c.id===result.zone) && (
        // The acted-on case left this filter on reload — its confirmation
        // must not vanish with the card (said once, here instead).
        <div className={result.ok ? 'success' : 'error'} role={result.ok ? 'status' : 'alert'} style={{ marginBottom: 14 }}>{result.text}</div>)}
      {!!data.pendingPayouts?.length && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3 style={{ marginTop: 0 }}>Pending payouts</h3>
          {data.pendingPayouts.map((r: any) => (
            <div key={r.id} style={{ margin: '10px 0' }}>
              <p className="row between" style={{ flexWrap: 'wrap', gap: 8, margin: 0 }}>
                <span className="rq-line134" style={{ overflowWrap: 'anywhere' }}>{r.number} · {fmt(r.amountMinor, r.currency)} · {refundMethodLabel(r.method)} · {refundStatusLabel(r.status)}
                  {' · '}{r.order?.id?<Link href={`/dashboard/${slug}/orders/${r.order.id}`}
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{r.order.number}</Link>:<span>{r.order?.number||'Order'}</span>} {r.order?.email||''}</span>
              </p>
              {canWrite && r.status === 'pending' && (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  <label htmlFor={`payout-note-${r.id}`} style={{ fontSize: 13 }}>Payout reference <span className="muted">(optional)</span></label>
                  <input id={`payout-note-${r.id}`} className="input" style={{ flex: '1 1 180px', minHeight: 44 }}
                    placeholder="e.g. bank transfer ref" value={notes[r.id] || ''}
                    onChange={e => { if (result?.zone === r.id) setResult(null); setNotes(n => ({ ...n, [r.id]: e.target.value })); }} />
                  <button type="button" className="btn small" style={B44} disabled={busy === r.id}
                    onClick={() => withLock(async () => { if (!await confirmDialog({ title: `Mark payout ${r.number} paid?`, description: `${fmt(r.amountMinor, r.currency)} to ${r.order?.email||'the customer'}. Only mark paid after you have actually sent the money.`, confirmLabel: 'Mark paid', cancelLabel: 'Not yet' })) return;
                      await act(`/api/dashboard/${slug}/refunds/${r.id}/mark-paid`,
                      { note: (notes[r.id] || '').trim() }, `Payout ${r.number} marked paid.`, r.id); })}>
                    {busy === r.id ? 'Saving…' : 'Mark paid'}</button>
                </div>)}
              {zoneResult(r.id)}
            </div>
          ))}
        </div>
      )}

      {!data.cases.length && <div className="card"><p className="muted" style={{ margin: 0 }}>No return cases{filter ? ` marked ${returnStatusLabel(filter)}` : ''} yet.{filter ? ' Try All above.' : ' When a customer asks for a return, it appears here.'}</p></div>}
      {data.cases.slice((Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage))) - 1) * perPage,
        Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage))) * perPage).map((c: any) => (
        <div key={c.id} className="card" style={{ marginBottom: 16 }}>
          <p className="row between" style={{ flexWrap: 'wrap', gap: 8, marginTop: 0 }}>
            <span className="rq-line134" style={{ overflowWrap: 'anywhere' }}><b>{c.number}</b> · {returnKindLabel(c.kind)} → {returnOutcomeLabel(c.outcome)} · <b>{returnStatusLabel(c.status)}</b>
              {' · '}{reasonLabel(c.reasonCode)}{c.reasonNote ? ` — ${c.reasonNote}` : ''}</span>
            {c.order && <Link href={`/dashboard/${slug}/orders/${c.order.id}`}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>{c.order.number}</Link>}
          </p>
          <p className="muted" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
            {c.order?.name} · {c.order?.email} · {when(c.createdAt)}
            {c.returnTracking ? ` · return tracking ${c.returnTracking}` : ''}
            {c.balanceDueMinor > 0 ? ` · balance due ${fmt(c.balanceDueMinor, c.order?.currency)}` : ''}
            {c.declineReason ? ` · declined: ${c.declineReason}` : ''}
          </p>
          {c.photoUrl && <p style={{ margin: '6px 0' }}><a href={c.photoUrl} target="_blank" rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>Customer photo</a></p>}
          {c.lines.map((l: any) => {
            const cur = receive[c.id]?.[l.id] || { r: l.qtyReceived || l.qtyRequested, s: l.qtyRestock || l.qtyRequested, d: l.qtyDamaged || 0 };
            const set = (patch: any) => setReceive(prev => ({ ...prev, [c.id]: { ...(prev[c.id] || {}), [l.id]: { ...cur, ...patch } } }));
            return (
              <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
                <span style={{ flex: '1 1 200px' }}>{l.title}{l.variant ? ` (${l.variant})` : ''} × {l.qtyRequested}
                  <span className="muted"> · paid {fmt(l.unitPaidMinor, c.order?.currency)}
                    {l.exchangeProductId ? ` · exchange × ${l.exchangeQty}` : ''}</span></span>
                {canWrite && ['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (
                  <>
                    {([['Received', 'r', cur.r], ['Restock', 's', cur.s], ['Damaged', 'd', cur.d]] as const).map(([label, k, v]) => (
                      <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <label htmlFor={`recv-${c.id}-${l.id}-${k}`} style={{ fontSize: 12 }}>{label}</label>
                        <input id={`recv-${c.id}-${l.id}-${k}`} className="input" type="number" onWheel={e=>e.currentTarget.blur()} min={0} max={l.qtyRequested}
                          style={{ width: 64, minHeight: 44 }} value={v}
                          onChange={e => { if (result?.zone === c.id) setResult(null);
                            // Blank stays blank and 1.5 stays visible as a
                            // problem — clearing snapped to 0 and a fraction
                            // was sent as-is (next88 probe).
                            set({ [k]: e.target.value === '' ? '' : Number(e.target.value) }); }} />
                      </span>))}
                  </>)}
              </div>
            );
          })}
          {!!c.refunds?.length && <p className="muted" style={{ fontSize: 13 }}>
            {c.refunds.map((r: any) => `${r.number} ${fmt(r.amountMinor, r.currency)} ${refundMethodLabel(r.method)} ${refundStatusLabel(r.status)}${r.storeCreditCode ? ` · credit code ${r.storeCreditCode}` : ''}`).join(' · ')}
          </p>}
          {canWrite && (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {c.status === 'requested' && (
                <div style={{ flex: '1 1 100%' }}>
                  <label htmlFor={`ret-note-${c.id}`} style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>
                    Message for the customer <span className="muted">(return instructions if you approve, or the reason if you decline)</span></label>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <input id={`ret-note-${c.id}`} className="input" style={{ flex: '1 1 220px', minHeight: 44 }}
                      placeholder={c.instructions || 'e.g. Send it back with the courier slip'}
                      value={notes[c.id] ?? c.instructions ?? ''}
                      aria-invalid={!!fieldErr[c.id]} aria-describedby={fieldErr[c.id] ? `ret-note-${c.id}-err` : undefined}
                      onChange={e => { setFieldErr(f => ({ ...f, [c.id]: '' })); setNotes(n => ({ ...n, [c.id]: e.target.value })); }} />
                    <button type="button" className="btn small" style={B44} disabled={busy === c.id} onClick={() => withLock(async () => {
                      const text = (notes[c.id] ?? c.instructions ?? '').trim();
                      if (!await confirmDialog({ title: `Approve return ${c.number}?`,
                        description: text ? `The customer will see: “${text}”` : 'No message will be sent with it — type return instructions in the box first if the customer needs them.',
                        confirmLabel: 'Approve return', cancelLabel: 'Not yet' })) return;
                      await act(`/api/dashboard/${slug}/returns/${c.id}/approve`,
                        { instructions: text }, `Return ${c.number} approved.`, c.id); })}>Approve</button>
                    <button type="button" className="btn secondary small" style={B44} disabled={busy === c.id} onClick={() => withLock(async () => {
                      const reason = (notes[c.id] ?? c.instructions ?? '').trim(); // box shows prefilled text — Decline must read what seller sees
                      if (!reason) { setFieldErr(f => ({ ...f, [c.id]: 'Type the reason in the message box first — the customer sees it.' })); document.getElementById(`ret-note-${c.id}`)?.focus(); return; }
                      if (!await confirmDialog({ title: `Decline return ${c.number}?`, description: `The customer will see: “${reason}”`, confirmLabel: 'Decline return', cancelLabel: 'Keep it open', danger: true })) return;
                      await act(`/api/dashboard/${slug}/returns/${c.id}/decline`, { declineReason: reason }, `Return ${c.number} declined.`, c.id);
                    })}>Decline</button>
                  </div>
                  {fieldErr[c.id] && <p id={`ret-note-${c.id}-err`} role="alert" style={{ margin: '6px 0 0', color: '#b91c1c', fontWeight: 650, fontSize: 13.5 }}>{fieldErr[c.id]}</p>}
                </div>)}
              {['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (() => {
                const bad = c.lines.some((l: any) => { const v = receive[c.id]?.[l.id] || { r: l.qtyReceived || l.qtyRequested, s: l.qtyRestock || l.qtyRequested, d: l.qtyDamaged || 0 };
                  return ![v.r,v.s,v.d].every((n:any)=>Number.isInteger(n)&&n>=0) || v.s + v.d > v.r || v.r > l.qtyRequested; });
                return <>
                {bad && <p role="alert" style={{ flex: '1 1 100%', margin: 0, color: '#92400e', fontWeight: 600 }}>Whole numbers only, none blank or below 0. Restock + Damaged cannot be more than Received, and Received cannot pass the requested quantity. Fix the numbers to save.</p>}
                <button type="button" className="btn secondary small" style={B44} disabled={busy === c.id || bad} onClick={() => withLock(async () =>
                  act(`/api/dashboard/${slug}/returns/${c.id}/receive`, {
                    lines: c.lines.map((l: any) => { const v = receive[c.id]?.[l.id] || { r: l.qtyReceived || l.qtyRequested, s: l.qtyRestock || l.qtyRequested, d: l.qtyDamaged || 0 };
                      return { lineId: l.id, qtyReceived: v.r, qtyRestock: v.s, qtyDamaged: v.d }; }),
                  }, `Items for ${c.number} received and restocked.`, c.id))}>Receive items</button></>; })()}
              {['approved', 'in_transit', 'received', 'inspected'].includes(c.status) && (
                <button type="button" className="btn small" style={B44} disabled={busy === c.id} onClick={() => withLock(async () => {
                  const early = ['return', 'exchange'].includes(c.kind) && !['received', 'inspected'].includes(c.status);
                  if (!await confirmDialog(early
                    ? { title: 'Settle before items are received?', description: 'Items have not been marked received yet. Settling now pays out before you have them back.', confirmLabel: 'Settle anyway', cancelLabel: 'Wait for items', danger: true }
                    : { title: `Settle ${c.number} as ${returnOutcomeLabel(c.outcome).toLowerCase()}?`, description: 'This finishes the return and pays out / completes the exchange. It cannot be undone from here.', confirmLabel: 'Settle now', cancelLabel: 'Not yet' })) return;
                  await act(`/api/dashboard/${slug}/returns/${c.id}/settle`, {}, `Return ${c.number} settled.`, c.id);
                })}>
                  Settle {returnOutcomeLabel(c.outcome)}</button>)}
            </div>
          )}
          {zoneResult(c.id)}
        </div>
      ))}

      {!!data.cases.length && <PanelPagination
        page={Math.min(page, Math.max(1, Math.ceil(data.cases.length / perPage)))}
        perPage={perPage} total={data.cases.length} label="Returns pages"
        onSelect={(pg, per) => { setPerPage(per); setPage(pg); setResult(null); }} />}
      {(data.report.byReason.length > 0 || data.report.topReturned.length > 0) && <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Returns report</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          By reason: {data.report.byReason.map((r: any) => `${reasonLabel(r.reasonCode)} ${r.count}`).join(' · ') || '—'}
        </p>
        <p className="muted" style={{ fontSize: 13 }}>
          Top returned: {data.report.topReturned.map((r: any) => `${r.title} × ${r.qty}`).join(' · ') || '—'}
        </p>
      </div>}
    </div>
  );
}
