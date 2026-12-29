'use client';
// Customer self-serve return / exchange / cancel request from the track page.
// Verified server-side by order number + checkout mobile or email
// (same as tracking; email-optional COD orders use their phone).
import { useEffect, useId, useState } from 'react';
import CustomSelect from './custom-select';
import { RETURN_REASONS } from '@/lib/returns';
import { minorToMajor, currencyExponent } from '@/lib/markets'; // dec29-next54: refund minor units — JPY/KWD par /100 jhoot tha (next53 residual)
// Shopper-facing Roman labels (seller dashboard keeps its own English).
const REASON_ROMAN:Record<string,string>={damaged:'Kharab / tooti hui cheez',wrong_item:'Ghalat cheez bheji gayi',wrong_size:'Size / fit ghalat hai',not_as_described:'Photo / tafseel jaisi nahi hai',changed_mind:'Irada badal gaya',late_delivery:'Bohat dair se mili',quality:'Quality achi nahi hai',duplicate:'Ghalti se / duplicate order ho gaya',other:'Koi aur wajah'};
const KIND_ROMAN:Record<string,string>={return:'Return — cheez wapas',exchange:'Exchange — doosri cheez / size',refund_only:'Sirf refund',cancel_request:'Order cancel'};
const STATUS_ROMAN:Record<string,string>={requested:'Request bhej di — store check karega',approved:'Manzoor ho gayi',declined:'Manzoor nahi hui',in_transit:'Parcel wapas ja raha hai',received:'Store ko parcel mil gaya',inspected:'Check ho raha hai',completed:'Mukammal ho gaya',cancelled:'Cancel ho gayi'};
const REFUND_STATUS_ROMAN:Record<string,string>={pending:'abhi baqi hai',processing:'ho raha hai',completed:'mil gaya',paid:'mil gaya',cancelled:'cancel ho gaya',failed:'nahi ho saka — store se pooch lein'}; // dec29-next43: server refund status is 'paid', raw English showed
const METHOD_ROMAN:Record<string,string>={provider:'Online payment wapas',cod_payout:'COD refund',bank:'Bank transfer',wallet:'JazzCash / EasyPaisa',store_credit:'Store credit',gift_card:'Gift card',manual:'Store khud dega'};

export type ReturnOptions = { enabled?: boolean; selfServe?: boolean; storeCreditEnabled?: boolean; exchangeEnabled?: boolean };
export function CustomerReturn({ slug, number, email = '', phone = '', items, status, rawStatus, initialCases, options, noShip = false }: {
  slug: string; number: string; email?: string; phone?: string;
  items: { id: string; productId?: string; title: string; variant: string; variantOptions?: string[]; quantity: number }[]; status: string;
  /** dec29-next54: raw fulfillment status — eff partially_refunded
   *  pre-ship (pending+partial refund) par return/exchange offer hota
   *  tha, server reject karta tha. Eligibility raw se, dead eff se. */
  rawStatus?: string;
  /** Account page passes cases it already loaded — no per-order fetch. */
  initialCases?: any[];
  /** Store's real return settings — never offer a rejected choice. */
  options?: ReturnOptions;
  /** dec29-next49: download/membership-only — parcel return/exchange jhoot hai, sirf refund. */
  noShip?: boolean;
}) {
  // Only choices the server will accept for THIS order status:
  // pre-ship = cancel only (return/exchange need shipped/delivered);
  // shipped/delivered = return/exchange/refund (cancel is too late).
  const eligStatus = rawStatus || status;
  // ready_for_pickup: parcel abhi mila nahi — cancel request ho sakti hai.
  const preShip = ['pending', 'confirmed', 'processing', 'ready_for_pickup'].includes(eligStatus);
  const postShip = ['shipped', 'delivered', 'partially_refunded'].includes(eligStatus);
  const canExchange = !noShip && postShip && options?.exchangeEnabled !== false && items.some(i => i.productId);
  const kinds = preShip ? ['cancel_request']
    : postShip ? (noShip ? ['refund_only'] : ['return', ...(canExchange ? ['exchange'] : []), 'refund_only']) : [];
  const reasonsFor = (k: string) => k === 'cancel_request'
    ? ['duplicate', 'changed_mind', 'other']
    : k === 'refund_only'
      ? (noShip ? ['wrong_item', 'not_as_described', 'quality', 'duplicate', 'other']
        : ['damaged', 'wrong_item', 'not_as_described', 'quality', 'late_delivery', 'duplicate', 'other'])
      : ['damaged', 'wrong_item', 'wrong_size', 'not_as_described', 'quality', 'changed_mind', 'late_delivery', 'other'];
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<any[]>(initialCases || []);
  const [kind, setKind] = useState(kinds[0] || 'return');
  const [outcome, setOutcome] = useState('refund');
  const [reasonCode, setReasonCode] = useState('damaged');
  const [exchangeVariant, setExchangeVariant] = useState<Record<string, string>>({});
  // Track page auto-refresh can move the order (e.g. shipped while the
  // form is open): drop a now-invalid kind/reason instead of submitting
  // a choice the server must reject.
  useEffect(() => {
    if (kinds.length && !kinds.includes(kind)) { setKind(kinds[0]); setOutcome('refund'); }
    if (!reasonsFor(kind).includes(reasonCode)) setReasonCode(reasonsFor(kind)[0]);
    if (outcome === 'store_credit' && options?.storeCreditEnabled === false) setOutcome('refund');
  }, [status, eligStatus]); // eslint-disable-line
  const [reasonNote, setReasonNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  // Account page renders one of these per order — ids must not repeat,
  // or every label points at the first order's field.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  async function loadCases() {
    try {
      const r = await fetch(`/api/s/${slug}/returns`, { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}) }) });
      if (!r.ok) throw new Error('load');
      const d = await r.json(); setCases(d.cases || []); setLoadErr('');
    } catch {
      // Silent failure hid an existing request — shopper sends a duplicate.
      setLoadErr('Purani return request ki list load nahi hui. Nayi request bhejne se pehle dobara check karein, taake duplicate na bane.');
    }
  }
  useEffect(() => { if (!initialCases) loadCases(); }, [number]); // eslint-disable-line
  if (['cancelled', 'refunded', 'returned', 'draft', 'failed', 'awaiting_payment'].includes(status) && !cases.length) return null; // dec29-next46: unpaid/failed order par cancel/return request ka jhoot nahi

  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    // Cancel is whole-order on the server — send every line in full,
    // never a partial quantity that looks like a partial cancel.
    const chosen = kind === 'cancel_request' ? items : items.filter(i => (qty[i.id] || 0) > 0);
    if (kind === 'exchange' && chosen.some(i => !i.productId)) {
      setErr('In cheezon ka exchange online nahi ho sakta — Return chunein ya store se baat karein.'); return; }
    const lines = chosen.map(i => kind === 'cancel_request'
      ? { orderItemId: i.id, qty: i.quantity }
      : kind === 'exchange'
        ? { orderItemId: i.id, qty: qty[i.id], exchangeProductId: i.productId,
            exchangeVariant: exchangeVariant[i.id] || (i.variantOptions?.includes(i.variant) ? i.variant : i.variantOptions?.[0] || ''), exchangeQty: qty[i.id] }
        : { orderItemId: i.id, qty: qty[i.id] });
    if (!lines.length) { setErr('Kam az kam ek cheez ki quantity + dabakar chunein.'); return; }
    setBusy(true); setMsg(''); setErr('');
    try {
      const r = await fetch(`/api/s/${slug}/returns`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}), kind, outcome: kind === 'exchange' ? 'exchange' : kind === 'cancel_request' ? 'refund' : outcome, reasonCode, reasonNote, photoUrl: photoUrl.trim() && !/^https?:\/\//i.test(photoUrl.trim()) ? `https://${photoUrl.trim()}` : photoUrl.trim(), lines }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(r.status === 409 ? 'Is order ki request pehle se mojood lagti hai — upar list check karein, dobara na bhejein.'
        : r.status === 429 ? 'Bohat zyada try ho gaya hai — thodi dair ruk kar dobara try karein. Request abhi save nahi hui.'
        : r.status === 404 ? 'Order nahi mila — order number aur mobile number check karke dobara try karein.'
        : 'Request nahi bheji ja saki — details check karke dobara try karein. Kuch save nahi hua.'); return; }
      setMsg(`Request ${d.case?.number ? d.case.number + ' ' : ''}bhej di gayi hai. Store check karke call / WhatsApp / email (jo diya tha) par bata dega${noShip ? '.' : ' — parcel abhi wapas na bhejein, pehle store ki hidayat ka intezar karein.'}`);
      setOpen(false); await loadCases();
    } catch { setErr('Internet ka masla hai — dobara try karein. Request dobara bhejne se duplicate nahi banega, pehle list check kar lein.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="sv-ret" style={{ marginTop: 22, borderTop: '1px solid rgba(100,116,139,.25)', paddingTop: 16 }}>
      <style>{`.sv-ret .sv-select-btn{min-height:52px;font-size:16px}`}</style>
      <h3 style={{ margin: '0 0 8px' }}>{noShip ? 'Refund / cancel' : 'Wapsi / exchange / refund'}</h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>{noShip ? 'Download / membership mein masla hai ya ghalat order ho gaya? Yahan refund ki request bhejein — parcel wapas bhejna nahi hai, store check karke bata dega.' : 'Cheez kharab, ghalat ya size ka masla hai? Yahan request bhejein — store approve kare to wapas bhejne ka tareeqa bata dega.'} COD order ka refund cash wapas nahi hota; store aap se bank / JazzCash / EasyPaisa number maangega, yahan number na likhein.</p>
      {cases.map((c: any) => (
        <p key={c.number} className="muted" style={{ margin: '6px 0', fontSize: 14 }}>
          <b>{c.number}</b> · {KIND_ROMAN[c.kind]||String(c.kind).replace('_',' ')} · <b>{STATUS_ROMAN[c.status]||c.status}</b>
          {c.instructions && c.status === 'approved' ? <><br />{c.instructions}</> : null}
          {c.declineReason ? <><br />{c.declineReason}</> : null}
          {(c.refunds || []).map((r: any, i: number) => (
            <span key={i}><br />Refund {/^(rs|pkr)$/i.test(String(r.currency||'')) ? 'Rs' : r.currency} {minorToMajor(r.amountMinor||0, r.currency||'PKR').toLocaleString(undefined,{maximumFractionDigits:currencyExponent(r.currency||'PKR')})} · {METHOD_ROMAN[r.method]||String(r.method).replace('_',' ')} · {REFUND_STATUS_ROMAN[r.status]||STATUS_ROMAN[r.status]||r.status}
              {r.storeCreditCode ? ` · code ${r.storeCreditCode} (checkout ke ek hi code box mein likhein — discount/gift wala box)` : ''}</span>
          ))}
        </p>
      ))}
      {msg && <div className="success" role="status">{msg}</div>}
      {loadErr && <div className="error" role="alert">{loadErr}{' '}
        <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={loadCases}>Dobara check karein</button></div>}
      {options?.enabled === false || options?.selfServe === false ? (
        <p className="muted" style={{ fontSize: 14 }}>Return ke liye store se rabta karein — online request is store par band hai. Order number <b>{number}</b> bata dein.</p>
      ) : !kinds.length ? (
        <p className="muted" style={{ fontSize: 14 }}>Is order ki halat mein abhi return / cancel ki request nahi bhej sakte. Masla hai to store ko order number <b>{number}</b> bata kar rabta karein — dobara order ya dobara payment na karein.</p>
      ) : !open ? (
        <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={() => setOpen(true)}>
          {preShip ? 'Order cancel ki request bhejein' : noShip ? 'Refund ki request bhejein' : 'Return / exchange ki request bhejein'}</button>
      ) : (
        <form onSubmit={submit}>
          {err && <div className="error" role="alert">{err}</div>}
          <div className="form-grid">
            <div><label htmlFor={`ret-kind-${uid}`}>Kya karna hai?</label>
              <CustomSelect id={`ret-kind-${uid}`} className="input" value={kind} onChange={e => { setKind(e.target.value); setOutcome('refund'); if (!reasonsFor(e.target.value).includes(reasonCode)) setReasonCode(reasonsFor(e.target.value)[0]); }}>
                {kinds.map(k => <option key={k} value={k}>{KIND_ROMAN[k]}</option>)}
              </CustomSelect>
              {preShip && <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{eligStatus==='ready_for_pickup'?'Parcel pickup ke liye tayyar hai, abhi aapko mila nahi — is liye cancel ki request ho sakti hai.':'Order abhi bheja nahi gaya — is liye sirf cancel ki request ho sakti hai. Return / exchange milne ke baad hoga.'}</p>}
              {postShip && <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{noShip ? 'Order bhej diya gaya hai — ab cancel nahi, sirf refund ki request ho sakti hai.' : 'Parcel nikal chuka hai — ab cancel nahi, return / exchange / refund hoga.'}</p>}
            </div>
            {(kind === 'return' || kind === 'refund_only') && <div><label htmlFor={`ret-outcome-${uid}`}>Badlay mein kya chahiye?</label>
              <CustomSelect id={`ret-outcome-${uid}`} className="input" value={outcome} onChange={e => setOutcome(e.target.value)}>
                <option value="refund">Paisay wapas (refund)</option>
                {options?.storeCreditEnabled !== false && <option value="store_credit">Store credit (agli shopping ke liye)</option>}
              </CustomSelect></div>}
            {kind === 'exchange' && <div><label>Badlay mein</label>
              <p style={{ margin: '6px 0 0', fontSize: 14 }}>Wahi cheez, doosra size / variant — neeche har cheez ke saath chunein. Doosri cheez chahiye to tafseel mein likh dein, store confirm karega.</p></div>}
            <div><label htmlFor={`ret-reason-${uid}`}>Wajah</label>
              <CustomSelect id={`ret-reason-${uid}`} className="input" value={reasonCode} onChange={e => setReasonCode(e.target.value)}>
                {RETURN_REASONS.filter(([code]) => reasonsFor(kind).includes(code))
                  .map(([code, label]) => <option key={code} value={code}>{REASON_ROMAN[code]||label}</option>)}
              </CustomSelect></div>
          </div>
          {kind === 'cancel_request' && <p className="muted" style={{ fontSize: 14 }}>Poora order cancel hoga — ye sab cheezein:</p>}
          {items.map(i => (
            <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '8px 0', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.quantity}</span>
              {kind === 'exchange' && (qty[i.id] || 0) > 0 && (i.variantOptions?.length || 0) > 1 && (
                <CustomSelect className="input" aria-label={`${i.title} ke badlay mein konsa option`}
                  style={{ width: 'auto', maxWidth: '100%', minHeight: 52 }}
                  value={exchangeVariant[i.id] || (i.variantOptions!.includes(i.variant) ? i.variant : i.variantOptions![0])}
                  onChange={e => setExchangeVariant(v => ({ ...v, [i.id]: e.target.value }))}>
                  {i.variantOptions!.map(t => <option key={t} value={t}>Badlay mein: {t}{t === i.variant ? ' (wahi — kharab cheez ki jagah nayi)' : ''}</option>)}
                </CustomSelect>)}
              {kind !== 'cancel_request' && <span className="row" style={{ gap: 0, flex: 'none' }}>
                <button type="button" className="btn secondary small" style={{ minWidth: 52, minHeight: 52 }}
                  aria-label={`Kam karein: ${i.title}`} disabled={!(qty[i.id] > 0)}
                  onClick={() => setQty(q => ({ ...q, [i.id]: Math.max(0, (q[i.id] || 0) - 1) }))}>−</button>
                <input className="input" type="number" inputMode="numeric" min={0} max={i.quantity} style={{ width: 60, minHeight: 52, textAlign: 'center', fontSize: 16 }}
                  aria-label={`${i.title} ki return quantity`} value={qty[i.id] || 0}
                  onChange={e => setQty(q => ({ ...q, [i.id]: Math.max(0, Math.min(i.quantity, Number(e.target.value) || 0)) }))} />
                <button type="button" className="btn secondary small" style={{ minWidth: 52, minHeight: 52 }}
                  aria-label={`Zyada karein: ${i.title}`} disabled={(qty[i.id] || 0) >= i.quantity}
                  onClick={() => setQty(q => ({ ...q, [i.id]: Math.min(i.quantity, (q[i.id] || 0) + 1) }))}>+</button>
              </span>}
            </div>
          ))}
          <label htmlFor={`ret-note-${uid}`}>Tafseel (optional) — exchange hai to konsa size / cheez chahiye, ye bhi likhein</label>
          <textarea id={`ret-note-${uid}`} className="input" rows={3} maxLength={500} style={{ fontSize: 16 }} value={reasonNote} onChange={e => setReasonNote(e.target.value)} />
          <label htmlFor={`ret-photo-${uid}`}>Photo link (optional)</label>
          <input id={`ret-photo-${uid}`} className="input" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={500} style={{ fontSize: 16, minHeight: 52 }} placeholder="Photo ka link yahan paste karein (https://…)" value={photoUrl} onChange={e => setPhotoUrl(e.target.value)} />
          <p className="muted" style={{fontSize:13,margin:'6px 0 0'}}>Photo ka link nahi hai? Koi baat nahi — request bhej dein, phir store ko WhatsApp par photo bhej dein aur order number <b>{number}</b> likh dein. Parcel / product ki saaf photo se case jaldi approve hota hai.</p>
          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            <button className="btn small" style={{ minHeight: 52 }} disabled={busy}>{busy ? 'Bhej rahe hain…' : 'Request bhejein'}</button>
            <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={() => setOpen(false)}>Wapas</button>
          </div>
        </form>
      )}
    </div>
  );
}
