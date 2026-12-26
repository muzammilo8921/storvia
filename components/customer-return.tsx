'use client';
// Customer self-serve return / exchange / cancel request from the track page.
// Verified server-side by order number + checkout email (same as tracking).
import { useEffect, useState } from 'react';
import CustomSelect from './custom-select';
import { RETURN_REASONS } from '@/lib/returns';
// Shopper-facing Roman labels (seller dashboard keeps its own English).
const REASON_ROMAN:Record<string,string>={damaged:'Kharab / tooti hui cheez',wrong_item:'Ghalat cheez bheji gayi',wrong_size:'Size / fit ghalat hai',not_as_described:'Photo / tafseel jaisi nahi hai',changed_mind:'Irada badal gaya',late_delivery:'Bohat dair se mili',quality:'Quality achi nahi hai',duplicate:'Ghalti se / duplicate order ho gaya',other:'Koi aur wajah'};
const KIND_ROMAN:Record<string,string>={return:'Return — cheez wapas',exchange:'Exchange — doosri cheez / size',refund_only:'Sirf refund',cancel_request:'Order cancel'};
const STATUS_ROMAN:Record<string,string>={requested:'Request bhej di — store check karega',approved:'Manzoor ho gayi',declined:'Manzoor nahi hui',in_transit:'Parcel wapas ja raha hai',received:'Store ko parcel mil gaya',inspected:'Check ho raha hai',completed:'Mukammal ho gaya',cancelled:'Cancel ho gayi'};
const METHOD_ROMAN:Record<string,string>={provider:'Online payment wapas',cod_payout:'COD refund',bank:'Bank transfer',wallet:'JazzCash / EasyPaisa',store_credit:'Store credit',gift_card:'Gift card',manual:'Store khud dega'};

export function CustomerReturn({ slug, number, email = '', phone = '', items, status, initialCases }: {
  slug: string; number: string; email?: string; phone?: string;
  items: { id: string; title: string; variant: string; quantity: number }[]; status: string;
  /** Account page passes cases it already loaded — no per-order fetch. */
  initialCases?: any[];
}) {
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<any[]>(initialCases || []);
  const [kind, setKind] = useState(['pending', 'confirmed'].includes(status) ? 'cancel_request' : 'return');
  const [outcome, setOutcome] = useState('refund');
  const [reasonCode, setReasonCode] = useState('damaged');
  const [reasonNote, setReasonNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  async function loadCases() {
    const r = await fetch(`/api/s/${slug}/returns`, { method: 'PUT',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}) }) });
    if (r.ok) { const d = await r.json(); setCases(d.cases || []); }
  }
  useEffect(() => { if (!initialCases) loadCases(); }, [number]); // eslint-disable-line
  if (['cancelled', 'refunded', 'returned', 'draft'].includes(status) && !cases.length) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    const lines = items.filter(i => (qty[i.id] || 0) > 0)
      .map(i => ({ orderItemId: i.id, qty: qty[i.id] }));
    if (!lines.length) { setErr('Kam az kam ek cheez ki quantity + dabakar chunein.'); return; }
    setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/s/${slug}/returns`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}), kind, outcome, reasonCode, reasonNote, photoUrl, lines }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Request nahi bheji ja saki — dobara try karein.'); return; }
      setMsg(`Request ${d.case.number} bhej di gayi hai. Store check karke email / WhatsApp par bata dega — parcel abhi wapas na bhejein, pehle store ki hidayat ka intezar karein.`);
      setOpen(false); await loadCases();
    } catch { setErr('Internet ka masla hai — dobara try karein. Request dobara bhejne se duplicate nahi banega, pehle list check kar lein.'); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ marginTop: 22, borderTop: '1px solid rgba(100,116,139,.25)', paddingTop: 16 }}>
      <h3 style={{ margin: '0 0 8px' }}>Return / exchange / refund</h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>Cheez kharab, ghalat ya size ka masla hai? Yahan request bhejein — store approve kare to wapas bhejne ka tareeqa bata dega. COD order ka refund cash wapas nahi hota; store aap se bank / JazzCash / EasyPaisa number maangega, yahan number na likhein.</p>
      {cases.map((c: any) => (
        <p key={c.number} className="muted" style={{ margin: '6px 0', fontSize: 14 }}>
          <b>{c.number}</b> · {KIND_ROMAN[c.kind]||String(c.kind).replace('_',' ')} · <b>{STATUS_ROMAN[c.status]||c.status}</b>
          {c.instructions && c.status === 'approved' ? <><br />{c.instructions}</> : null}
          {c.declineReason ? <><br />{c.declineReason}</> : null}
          {(c.refunds || []).map((r: any, i: number) => (
            <span key={i}><br />Refund {r.currency} {(r.amountMinor / 100).toLocaleString()} · {METHOD_ROMAN[r.method]||String(r.method).replace('_',' ')} · {STATUS_ROMAN[r.status]||r.status}
              {r.storeCreditCode ? ` · code ${r.storeCreditCode}` : ''}</span>
          ))}
        </p>
      ))}
      {msg && <div className="success">{msg}</div>}
      {!open ? (
        <button type="button" className="btn secondary small" style={{ minHeight: 48 }} onClick={() => setOpen(true)}>
          Return / exchange ki request bhejein</button>
      ) : (
        <form onSubmit={submit}>
          {err && <div className="error" role="alert">{err}</div>}
          <div className="form-grid">
            <div><label htmlFor="ret-kind">Kya karna hai?</label>
              <CustomSelect id="ret-kind" className="input" value={kind} onChange={e => setKind(e.target.value)}>
                <option value="return">Return — cheez wapas</option>
                <option value="exchange">Exchange — doosri cheez / size</option>
                <option value="refund_only">Sirf refund</option>
                <option value="cancel_request">Order cancel</option>
              </CustomSelect></div>
            <div><label htmlFor="ret-outcome">Badlay mein kya chahiye?</label>
              <CustomSelect id="ret-outcome" className="input" value={outcome} onChange={e => setOutcome(e.target.value)}>
                <option value="refund">Paisay wapas (refund)</option>
                <option value="exchange">Exchange — doosra size / cheez</option>
                <option value="store_credit">Store credit (agli shopping ke liye)</option>
              </CustomSelect></div>
            <div><label htmlFor="ret-reason">Wajah</label>
              <CustomSelect id="ret-reason" className="input" value={reasonCode} onChange={e => setReasonCode(e.target.value)}>
                {RETURN_REASONS.map(([code, label]) => <option key={code} value={code}>{REASON_ROMAN[code]||label}</option>)}
              </CustomSelect></div>
          </div>
          {items.map(i => (
            <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '8px 0', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.quantity}</span>
              <span className="row" style={{ gap: 0, flex: 'none' }}>
                <button type="button" className="btn secondary small" style={{ minWidth: 44, minHeight: 44 }}
                  aria-label={`Kam karein: ${i.title}`} disabled={!(qty[i.id] > 0)}
                  onClick={() => setQty(q => ({ ...q, [i.id]: Math.max(0, (q[i.id] || 0) - 1) }))}>−</button>
                <input className="input" type="number" inputMode="numeric" min={0} max={i.quantity} style={{ width: 56, minHeight: 44, textAlign: 'center' }}
                  aria-label={`Return quantity for ${i.title}`} value={qty[i.id] || 0}
                  onChange={e => setQty(q => ({ ...q, [i.id]: Math.max(0, Math.min(i.quantity, Number(e.target.value) || 0)) }))} />
                <button type="button" className="btn secondary small" style={{ minWidth: 44, minHeight: 44 }}
                  aria-label={`Zyada karein: ${i.title}`} disabled={(qty[i.id] || 0) >= i.quantity}
                  onClick={() => setQty(q => ({ ...q, [i.id]: Math.min(i.quantity, (q[i.id] || 0) + 1) }))}>+</button>
              </span>
            </div>
          ))}
          <label htmlFor="ret-note">Tafseel (optional) — exchange hai to konsa size / cheez chahiye, ye bhi likhein</label>
          <input id="ret-note" className="input" maxLength={500} value={reasonNote} onChange={e => setReasonNote(e.target.value)} />
          <label htmlFor="ret-photo">Photo link (optional)</label>
          <input id="ret-photo" className="input" type="url" maxLength={500} placeholder="https://…" value={photoUrl} onChange={e => setPhotoUrl(e.target.value)} />
          <p className="muted" style={{fontSize:13,margin:'6px 0 0'}}>Photo ka link nahi hai? Koi baat nahi — request bhej dein, phir store ko WhatsApp par photo bhej dein aur order number <b>{number}</b> likh dein. Parcel / product ki saaf photo se case jaldi approve hota hai.</p>
          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            <button className="btn small" style={{ minHeight: 48 }} disabled={busy}>{busy ? 'Bhej rahe hain…' : 'Request bhejein'}</button>
            <button type="button" className="btn secondary small" style={{ minHeight: 48 }} onClick={() => setOpen(false)}>Wapas</button>
          </div>
        </form>
      )}
    </div>
  );
}
