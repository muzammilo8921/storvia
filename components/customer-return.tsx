'use client';
// Customer self-serve return / exchange / cancel request from the track page.
// Verified server-side by order number + checkout mobile or email
// (same as tracking; email-optional COD orders use their phone).
import { useEffect, useId, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {useShopperBfcache} from '@/lib/shopper-bfcache'; // dec30-next98
import {shopperOffline} from '@/lib/shopper-offline'; // dec30-next99
import CustomSelect from './custom-select';
import { RETURN_REASONS } from '@/lib/returns';
import { minorToMajor, currencyExponent } from '@/lib/markets';
import { isOffValue } from '@/lib/validation';
import { latinDigits } from '@/lib/shopper-digits';
import { blockEnterSubmit } from '@/lib/shopper-enter';
import { cleanText, overLongReturnText } from '@/lib/shopper-blank'; // dec31-next137 tafseel/photo link maxLength se khamoshi se kat jata tha
import { cleanPhotoLinkPaste } from '@/lib/shopper-paste'; // dec31-next131 WhatsApp paste wala photo link khamoshi se gir jata tha
import { focusShopperField } from '@/lib/shopper-form'; // dec31-next137
import '@/app/next131-shopper.css'; // dec31-next131
import '@/app/next137-shopper.css'; // dec31-next137
import { revealShopperResult } from '@/lib/shopper-result';
import { loadShopperDraft, saveShopperDraft, clearShopperDraft, draftText } from '@/lib/shopper-draft'; // dec30-next93 likhi request reload par gum thi // dec30-next91 natija form ke upar, button neeche tha // dec30-next89 spaces-only wajah store ko khaali note jata tha // dec30-next88 qty Enter = request thi // dec30-next87 Urdu digits // dec30-next83: options/noShip 'false' string ulta chalta tha // dec29-next54: refund minor units — JPY/KWD par /100 jhoot tha (next53 residual)
// Shopper-facing Roman labels (seller dashboard keeps its own English).
const REASON_ROMAN:Record<string,string>={damaged:'Kharab / tooti hui cheez',wrong_item:'Ghalat cheez bheji gayi',wrong_size:'Size / fit ghalat hai',not_as_described:'Photo / tafseel jaisi nahi hai',changed_mind:'Irada badal gaya',late_delivery:'Bohat dair se mili',quality:'Quality achi nahi hai',duplicate:'Ghalti se / duplicate order ho gaya',other:'Koi aur wajah'};
const KIND_ROMAN:Record<string,string>={return:'Return — cheez wapas',exchange:'Exchange — doosri cheez / size',refund_only:'Sirf refund',cancel_request:'Order cancel'};
const STATUS_ROMAN:Record<string,string>={requested:'Request bhej di — store check karega',approved:'Manzoor ho gayi',declined:'Manzoor nahi hui',in_transit:'Parcel wapas ja raha hai',received:'Store ko parcel mil gaya',inspected:'Check ho raha hai',completed:'Mukammal ho gaya',cancelled:'Cancel ho gayi'};
const REFUND_STATUS_ROMAN:Record<string,string>={pending:'abhi baqi hai',processing:'ho raha hai',completed:'mil gaya',paid:'mil gaya',cancelled:'cancel ho gaya',failed:'nahi ho saka — store se pooch lein'}; // dec29-next43: server refund status is 'paid', raw English showed
const METHOD_ROMAN:Record<string,string>={provider:'Online payment wapas',cod_payout:'COD refund',bank:'Bank transfer',wallet:'JazzCash / EasyPaisa',store_credit:'Store credit',gift_card:'Gift card',manual:'Store khud dega'};

// dec29-next73: corrupt case echo (number object, refunds string,
// negative refund) poora track/account page gira deta tha.
const cleanCases=(raw:any)=>{const list=Array.isArray(raw)?raw:[];
 const cases=list.filter((c:any)=>c&&typeof c==='object'&&typeof c.number==='string'&&c.number
   &&typeof c.kind==='string'&&typeof c.status==='string')
  .map((c:any)=>({...c,
   instructions:typeof c.instructions==='string'?c.instructions:'',
   declineReason:typeof c.declineReason==='string'?c.declineReason:'',
   refunds:(Array.isArray(c.refunds)?c.refunds:[]).filter((r:any)=>r&&typeof r==='object'
     &&typeof r.amountMinor==='number'&&Number.isFinite(r.amountMinor)&&r.amountMinor>=0)
    .map((r:any)=>({...r,currency:typeof r.currency==='string'?r.currency:'PKR',
     method:typeof r.method==='string'?r.method:'manual',status:typeof r.status==='string'?r.status:'pending',
     storeCreditCode:typeof r.storeCreditCode==='string'?r.storeCreditCode:''}))}));
 return {cases,dropped:list.length-cases.length+(Array.isArray(raw)?0:1)}};
export type ReturnOptions = { enabled?: boolean; selfServe?: boolean; storeCreditEnabled?: boolean; exchangeEnabled?: boolean };
export function CustomerReturn({ slug: rawSlug, number: rawNumber, email: rawEmail = '', phone: rawPhone = '', items: rawItems, status: rawStatusProp, rawStatus, initialCases, options, noShip: rawNoShip = false, paymentMethod: rawPaymentMethod = '' }: {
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
  /** dec29-next62: COD refund wala jumla online-paid order par jhoot tha. */
  paymentMethod?: string;
}) {
  // Only choices the server will accept for THIS order status:
  // pre-ship = cancel only (return/exchange need shipped/delivered);
  // shipped/delivered = return/exchange/refund (cancel is too late).
  // dec30-next83: 'false' string par band return khula, physical parcel
  // digital ban jata tha; object title/quantity page girata ya negative
  // cancel bhejta tha; slug fetch mein raw tha.
  const slug = typeof rawSlug === 'string' ? rawSlug : '';
  const number = typeof rawNumber === 'string' ? rawNumber : '';
  const email = typeof rawEmail === 'string' ? rawEmail : '';
  const phone = typeof rawPhone === 'string' ? rawPhone : '';
  const status = typeof rawStatusProp === 'string' ? rawStatusProp : '';
  const paymentMethod = typeof rawPaymentMethod === 'string' ? rawPaymentMethod : '';
  const noShip = rawNoShip === true;
  const opts = { enabled: !isOffValue(options?.enabled), selfServe: !isOffValue(options?.selfServe),
    storeCreditEnabled: !isOffValue(options?.storeCreditEnabled), exchangeEnabled: !isOffValue(options?.exchangeEnabled) };
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .filter((i: any) => i && typeof i.id === 'string' && i.id && typeof i.title === 'string' && i.title
      && Number.isInteger(i.quantity) && i.quantity > 0)
    .map((i: any) => ({ ...i, title: i.title.slice(0, 160),
      variant: typeof i.variant === 'string' ? i.variant.slice(0, 80) : '',
      productId: typeof i.productId === 'string' && i.productId ? i.productId : undefined,
      variantOptions: Array.isArray(i.variantOptions) ? i.variantOptions.filter((v: any) => typeof v === 'string' && v).slice(0, 30) : undefined }));
  const eligStatus = (typeof rawStatus === 'string' && rawStatus) || status;
  // ready_for_pickup: parcel abhi mila nahi — cancel request ho sakti hai.
  const preShip = ['pending', 'confirmed', 'processing', 'ready_for_pickup'].includes(eligStatus);
  const postShip = ['shipped', 'delivered', 'partially_refunded'].includes(eligStatus);
  const canExchange = !noShip && postShip && opts.exchangeEnabled && items.some(i => i.productId);
  const kinds = preShip ? ['cancel_request']
    : postShip ? (noShip ? ['refund_only'] : ['return', ...(canExchange ? ['exchange'] : []), 'refund_only']) : [];
  const reasonsFor = (k: string) => k === 'cancel_request'
    ? ['duplicate', 'changed_mind', 'other']
    : k === 'refund_only'
      ? (noShip ? ['wrong_item', 'not_as_described', 'quality', 'duplicate', 'other']
        : ['damaged', 'wrong_item', 'not_as_described', 'quality', 'late_delivery', 'duplicate', 'other'])
      : ['damaged', 'wrong_item', 'wrong_size', 'not_as_described', 'quality', 'changed_mind', 'late_delivery', 'other'];
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<any[]>(() => cleanCases(initialCases || []).cases);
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
    if (outcome === 'store_credit' && !opts.storeCreditEnabled) setOutcome('refund');
  }, [status, eligStatus]); // eslint-disable-line
  const [reasonNote, setReasonNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
 useShopperBfcache(()=>setBusy(false)); // dec30-next98
  const [loadErr, setLoadErr] = useState(() => initialCases && cleanCases(initialCases).dropped ? 'Purani return request ki list theek se load nahi hui. Nayi request bhejne se pehle dobara check karein, taake duplicate na bane.' : '');
  // Account page renders one of these per order — ids must not repeat,
  // or every label points at the first order's field.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  // dec30-next93: quantity chun kar tafseel likhne ke baad call/
  // app-switch/tab-reload ho jaye to poori request dobara bharni
  // parti thi. Draft is phone par, order ke hisaab se, 7 din had;
  // photo link save nahi hota.
  const draftKey = `storvia-return-draft-${slug}-${number}`;
  const [draftNote, setDraftNote] = useState(''); const [draftErr, setDraftErr] = useState('');
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => { const d = loadShopperDraft(draftKey, (raw: any) => {
      if (!raw || typeof raw !== 'object') return null;
      const k = kinds.includes(raw.kind) ? raw.kind : kinds[0];
      const qtyClean: Record<string, number> = {};
      if (raw.qty && typeof raw.qty === 'object' && !Array.isArray(raw.qty))
        for (const i of items) { const q = raw.qty[i.id];
          if (Number.isInteger(q) && q > 0) qtyClean[i.id] = Math.min(i.quantity, q); }
      return { reasonNote: draftText(raw.reasonNote, 10000), qty: qtyClean, kind: k || '', // dec31-next137 reload par lambi tafseel khamoshi se kat-ti thi, ab warning dikhegi
        outcome: raw.outcome === 'store_credit' && opts.storeCreditEnabled ? 'store_credit' : 'refund',
        reasonCode: reasonsFor(k || '').includes(raw.reasonCode) ? raw.reasonCode : (reasonsFor(k || '')[0] || '') };
    });
    if (d && (d.reasonNote.trim() || Object.keys(d.qty).length)) {
      if (d.kind) setKind(d.kind); setOutcome(d.outcome);
      if (d.reasonCode) setReasonCode(d.reasonCode);
      setQty(d.qty); setReasonNote(d.reasonNote);
      setDraftNote('Aapki pichli likhi request wapas aa gayi hai — is phone par saved thi. Photo link save nahi hota.');
    }
    setDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => { if (!draftReady) return;
    const t = setTimeout(() => {
      if (!(reasonNote.trim() || Object.values(qty).some(q => q > 0))) { clearShopperDraft(draftKey); setDraftErr(''); return; }
      setDraftErr(saveShopperDraft(draftKey, { reasonNote, qty, kind, outcome, reasonCode }) ? ''
        : 'Likhi hui request is browser mein save nahi ho rahi — page band ya app switch ho gaya to request dobara bharni hogi. Request yahin mukammal kar lein.');
    }, 500);
    return () => clearTimeout(t);
  }, [draftReady, draftKey, reasonNote, qty, kind, outcome, reasonCode]);
  const showErr=(m:string)=>{setErr(m);revealShopperResult(`ret-err-${uid}`)}; // dec30-next91
  const showMsg=(m:string)=>{setMsg(m);revealShopperResult(`ret-msg-${uid}`)};
  // dec31-next137: tafseel/photo link maxLength=500 se khamoshi se kat
  // jata tha — paste pura aaye, had se zyada ho to yahin naam se
  // warning, submit par request rukay (0 POST). Photo ki bheji jane
  // wali shakal naapein (saaf link + bare domain par https jod kar).
  const photoSentOf=(raw:string)=>{const p=cleanPhotoLinkPaste(raw);
    return p&&!/^https:\/\//i.test(p)&&!/^\//.test(p)&&/^[^\s]+\.[^\s]+$/.test(p)?`https://${p}`:p;};
  const overReturn=overLongReturnText(reasonNote,photoSentOf(photoUrl));
  const overReturnMsg=(o:NonNullable<typeof overReturn>)=>`${o.label} bohat ${o.id==='note'?'lambi':'lamba'} hai — ${o.len} harf likhe hain, had ${o.max} hai, ${o.len-o.max} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega. ${o.hint[0].toUpperCase()+o.hint.slice(1)}.`;

  async function loadCases() {
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/returns`, { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}) }) });
      if (!r.ok) throw new Error('load');
      const d = await r.json(); if(d?.ok!==true)throw new Error('load'); // dec30-next83: ok:'false' purani list ki jagah jhooti list lagata tha
      const cleaned = cleanCases(d.cases); // dec30-next78
      setCases(cleaned.cases); setLoadErr(cleaned.dropped ? 'Purani return request ki list theek se load nahi hui. Nayi request bhejne se pehle dobara check karein, taake duplicate na bane.' : '');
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
      showErr('In cheezon ka exchange online nahi ho sakta — Return chunein ya store se baat karein.'); return; }
    const lines = chosen.map(i => kind === 'cancel_request'
      ? { orderItemId: i.id, qty: i.quantity }
      : kind === 'exchange'
        ? { orderItemId: i.id, qty: qty[i.id], exchangeProductId: i.productId,
            exchangeVariant: exchangeVariant[i.id] || (i.variantOptions?.includes(i.variant) ? i.variant : i.variantOptions?.[0] || ''), exchangeQty: qty[i.id] }
        : { orderItemId: i.id, qty: qty[i.id] });
    if (!lines.length) { showErr('Kam az kam ek cheez ki quantity + dabakar chunein.'); return; }
    // dec31-next131: WhatsApp paste ('"https://…".' / jumlay mein link)
    // poora kachra bhejta tha, server khamoshi se photo gira deta tha.
    // Asal link nikaal kar box mein bhi wahi dikhayein.
    const photo = cleanPhotoLinkPaste(photoUrl);
    if (photo !== photoUrl) setPhotoUrl(photo);
    // dec31-next137: had se lambi tafseel / photo link naam se rokain —
    // pehle maxLength aakhir kaat kar request "bhej di" kar deta tha.
    const overRet = overLongReturnText(reasonNote, photoSentOf(photoUrl));
    if (overRet) { setErr(`${overReturnMsg(overRet)} Request nahi bheji gayi, paisay nahi katay.`);
      focusShopperField(overRet.id === 'note' ? `ret-note-${uid}` : `ret-photo-${uid}`); return; }
    // dec29-next73: javascript:/data: photo link store ko jata tha.
    if (photo && /^[a-z][a-z0-9+.-]*:/i.test(photo) && !/^https:\/\//i.test(photo)) { // dec30-next83: http link bhi jata tha, wada https ka tha
      showErr(`Photo ka link theek nahi hai — "${photo.slice(0, 60)}" https:// se shuru honay wala link nahi hai. Sahi link likhein, ya link khaali chhor kar request bhej dein aur photo WhatsApp par bhej dein. Request nahi bheji gayi, paisay nahi katay.`); return; }
    if (photo && !/^https:\/\//i.test(photo) && !/^\/[^/\\]/.test(photo) && !/^[^\s]+\.[^\s]+$/.test(photo)) {
      showErr(`"${photo.slice(0, 60)}" photo ka link nahi lagta — https:// wala link paste karein, ya link khaali chhor kar request bhej dein aur photo WhatsApp par bhej dein. Request nahi bheji gayi, paisay nahi katay.`); return; }
    if (shopperOffline()) { showErr('Internet band hai — request nahi bheji gayi, likha hua yahin hai, paisay nahi katay. Internet on karke dobara bhejein; parcel abhi wapas na bhejein.'); return; } // dec30-next99
    setBusy(true); setMsg(''); showErr('');
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/returns`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number, ...(email ? { email } : {}), ...(phone ? { phone } : {}), kind, outcome: kind === 'exchange' ? 'exchange' : kind === 'cancel_request' ? 'refund' : outcome, reasonCode, reasonNote: cleanText(reasonNote), photoUrl: photo && !/^https:\/\//i.test(photo) && !/^\//.test(photo) ? `https://${photo}` : photo, lines }) });
      const d = await r.json().catch(() => ({}));
      // dec29-next61: 403 store-band/5xx generic dobara-try loop tha
      if (!r.ok) { showErr(r.status === 409 ? 'Is order ki request pehle se mojood lagti hai — upar list check karein, dobara na bhejein.'
        : r.status === 429 ? 'Bohat zyada try ho gaya hai — thodi dair ruk kar dobara try karein. Request abhi save nahi hui.'
        : r.status === 403 ? 'Store abhi request nahi le raha — online request nahi gayi, dobara dabane se bhi nahi jayegi. Store se rabta karke order number bata dein. Paisay nahi katay.'
        : r.status >= 500 ? `Store ki taraf se masla hai — request abhi save nahi hui. Thodi dair baad dobara try karein${noShip ? ', dobara request na bhejein jab tak ye clear na ho' : ', parcel abhi wapas na bhejein'}. Paisay nahi katay.`
        : r.status === 404 ? 'Order nahi mila — order number aur mobile number check karke dobara try karein.'
        : 'Request nahi bheji ja saki — details check karke dobara try karein. Kuch save nahi hua.'); return; }
      // dec30-next78: ok:false / case-gayab echo par bhi "bhej di" jhoot tha
      if(d?.ok!==true||!d?.case||typeof d.case.number!=='string'||!d.case.number){showErr('Request tay nahi hui — save ho bhi sakti hai aur nahi bhi, paisay nahi katay. Dobara bhejne se pehle upar wali list dobara check karein, taake duplicate na bane; parcel abhi wapas na bhejein.');await loadCases();return;}
      clearShopperDraft(draftKey); setDraftNote(''); setDraftErr(''); setReasonNote(''); setQty({});
      showMsg(`Request ${d.case.number + ' '}bhej di gayi hai. Store check karke call / WhatsApp / email (jo diya tha) par bata dega${noShip ? '.' : ' — parcel abhi wapas na bhejein, pehle store ki hidayat ka intezar karein.'}`);
      setOpen(false); await loadCases();
    } catch { showErr('Internet ka masla hai — dobara try karein. Request dobara bhejne se duplicate nahi banega, pehle list check kar lein.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="sv-ret" style={{ marginTop: 22, borderTop: '1px solid rgba(100,116,139,.25)', paddingTop: 16 }}>
      <style>{`.sv-ret .sv-select-btn{min-height:52px;font-size:16px}`}</style>
      <h3 style={{ margin: '0 0 8px' }}>{noShip ? 'Refund / cancel' : 'Wapsi / exchange / refund'}</h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 14 }}>{noShip ? 'Download / membership mein masla hai ya ghalat order ho gaya? Yahan refund ki request bhejein — parcel wapas bhejna nahi hai, store check karke bata dega.' : 'Cheez kharab, ghalat ya size ka masla hai? Yahan request bhejein — store approve kare to wapas bhejne ka tareeqa bata dega.'} {paymentMethod==='cod' ? 'COD order ka refund cash wapas nahi hota; store aap se bank / JazzCash / EasyPaisa number maangega, yahan number na likhein.' : paymentMethod ? 'Refund store ke tareeqay se wapas hoga — yahan bank/card number na likhein, store khud bata dega.' : 'Refund ka tareeqa store bata dega — yahan bank/card number na likhein.'}</p>
      {cases.map((c: any) => (
        <p key={c.number} className="muted" style={{ margin: '6px 0', fontSize: 14 }}>
          <b>{c.number}</b> · {KIND_ROMAN[c.kind]||'Request'} · <b>{noShip&&c.status==='in_transit'?'Wapas ja raha hai':noShip&&c.status==='received'?'Store ko mil gaya hai':STATUS_ROMAN[c.status]||'halat store se pooch lein'}</b> {/* dec29-next62 digital parcel nahi */}
          {c.instructions && c.status === 'approved' ? <><br />{c.instructions}</> : null}
          {c.declineReason ? <><br />{c.declineReason}</> : null}
          {(c.refunds || []).map((r: any, i: number) => (
            <span key={i}><br />Refund {/^(rs|pkr)$/i.test(String(r.currency||'')) ? 'Rs' : r.currency} {minorToMajor(r.amountMinor||0, r.currency||'PKR').toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(r.currency||'PKR')})} · {METHOD_ROMAN[r.method]||'tareeqa store bata dega'} · {REFUND_STATUS_ROMAN[r.status]||STATUS_ROMAN[r.status]||'halat store se pooch lein'}
              {r.storeCreditCode ? ` · code ${r.storeCreditCode} (checkout ke ek hi code box mein likhein — discount/gift wala box)` : ''}</span>
          ))}
        </p>
      ))}
      {msg && <div className="success" id={`ret-msg-${uid}`} tabIndex={-1} role="status">{msg}</div>}
      {loadErr && <div className="error" role="alert">{loadErr}{' '}
        <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={loadCases}>Dobara check karein</button></div>}
      {draftNote && <p className="muted" role="status" style={{ margin: '0 0 8px', fontSize: 14 }}>{draftNote}{' '}
        <button type="button" style={{ background: 'none', border: 0, color: '#b91c1c', fontWeight: 700, cursor: 'pointer', minHeight: 52, padding: '0 6px', textDecoration: 'underline' }}
          onClick={() => { clearShopperDraft(draftKey); setDraftNote(''); setReasonNote(''); setQty({}); }}>likha saaf karein</button></p>}
      {draftErr && <p role="alert" style={{ margin: '0 0 8px', color: '#b91c1c', fontWeight: 600, fontSize: 14 }}>{draftErr}</p>}
      {!opts.enabled || !opts.selfServe ? (
        <p className="muted" style={{ fontSize: 14 }}>Return ke liye store se rabta karein — online request is store par band hai. Order number <b>{number}</b> bata dein.</p>
      ) : !kinds.length ? (
        <p className="muted" style={{ fontSize: 14 }}>Is order ki halat mein abhi return / cancel ki request nahi bhej sakte. Masla hai to store ko order number <b>{number}</b> bata kar rabta karein — dobara order ya dobara payment na karein.</p>
      ) : !open ? (
        <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={() => setOpen(true)}>
          {preShip ? 'Order cancel ki request bhejein' : noShip ? 'Refund ki request bhejein' : 'Return / exchange ki request bhejein'}</button>
      ) : (
        <form onSubmit={submit} onKeyDown={blockEnterSubmit}>
          {err && <div className="error sv131-photo-msg" id={`ret-err-${uid}`} tabIndex={-1} role="alert">{err}</div>}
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
                {opts.storeCreditEnabled && <option value="store_credit">Store credit (agli shopping ke liye)</option>}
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
                  {i.variantOptions!.map((t: string) => <option key={t} value={t}>Badlay mein: {t}{t === i.variant ? ' (wahi — kharab cheez ki jagah nayi)' : ''}</option>)}
                </CustomSelect>)}
              {kind !== 'cancel_request' && <span className="row" style={{ gap: 0, flex: 'none' }}>
                <button type="button" className="btn secondary small" style={{ minWidth: 52, minHeight: 52, ...(!(qty[i.id] > 0) ? { opacity: .55 } : {}) }}
                  aria-label={`Kam karein: ${i.title}`} aria-disabled={!(qty[i.id] > 0)}
                  onClick={() => { if (!(qty[i.id] > 0)) { showErr(`"${i.title}" ki return quantity abhi 0 hai — kam nahi ho sakti. Wapas karna hai to pehle + dabakar quantity chunein. Request abhi nahi bheji gayi, paisay nahi katay.`); return; } setQty(q => ({ ...q, [i.id]: Math.max(0, (q[i.id] || 0) - 1) })); }}>−</button> {/* dec31-next121 had par khamosh band thay */}
                <input dir="auto" className="input" type="text" inputMode="numeric" pattern="[0-9]*" style={{ width: 60, minHeight: 52, textAlign: 'center', fontSize: 16 }}
                  aria-label={`${i.title} ki return quantity`} value={qty[i.id] || 0}
                  onChange={e => setQty(q => ({ ...q, [i.id]: Math.max(0, Math.min(i.quantity, Math.floor(Number(latinDigits(e.target.value).replace(/\D/g,'')) || 0))) }))} />
                <button type="button" className="btn secondary small" style={{ minWidth: 52, minHeight: 52, ...((qty[i.id] || 0) >= i.quantity ? { opacity: .55 } : {}) }}
                  aria-label={`Zyada karein: ${i.title}`} aria-disabled={(qty[i.id] || 0) >= i.quantity}
                  onClick={() => { if ((qty[i.id] || 0) >= i.quantity) { showErr(`"${i.title}" is order mein sirf ${i.quantity} thay — is se zyada return nahi ho sakte, quantity ${qty[i.id] || 0} hi hai. Request abhi nahi bheji gayi, paisay nahi katay.`); return; } setQty(q => ({ ...q, [i.id]: Math.min(i.quantity, (q[i.id] || 0) + 1) })); }}>+</button>
              </span>}
            </div>
          ))}
          <label htmlFor={`ret-note-${uid}`}>Tafseel (optional) — exchange hai to konsa size / cheez chahiye, ye bhi likhein</label>
          <textarea id={`ret-note-${uid}`} className="input sv137-long-input" rows={3} style={{ fontSize: 16 }} value={reasonNote} onChange={e => setReasonNote(e.target.value)} />
          {overReturn?.id === 'note' && <p role="alert" className="sv137-long-warn" style={{ margin: '6px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{overReturnMsg(overReturn)} Paisay nahi katay.</p>}
          <label htmlFor={`ret-photo-${uid}`}>Photo link (optional)</label>
          <input id={`ret-photo-${uid}`} className="input sv131-photo-input sv137-long-input" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ fontSize: 16, minHeight: 52 }} placeholder="Photo ka link yahan paste karein (https://…)" value={photoUrl} onChange={e => setPhotoUrl(e.target.value)} onBlur={e => setPhotoUrl(cleanPhotoLinkPaste(e.target.value))} />
          {overReturn?.id === 'photo' && <p role="alert" className="sv137-long-warn" style={{ margin: '6px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{overReturnMsg(overReturn)} Paisay nahi katay.</p>}
          <p className="muted" style={{fontSize:13,margin:'6px 0 0'}}>{noShip ? <>Screenshot ka link nahi hai? Koi baat nahi — request bhej dein, phir store ko WhatsApp par screenshot bhej dein aur order number <b>{number}</b> likh dein.</> : <>Photo ka link nahi hai? Koi baat nahi — request bhej dein, phir store ko WhatsApp par photo bhej dein aur order number <b>{number}</b> likh dein. Parcel / product ki saaf photo se case jaldi approve hota hai.</>}</p>
          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            <button className="btn small" style={{ minHeight: 52 }} disabled={busy}>{busy ? 'Bhej rahe hain…' : 'Request bhejein'}</button>
            <button type="button" className="btn secondary small" style={{ minHeight: 52 }} onClick={() => setOpen(false)}>Wapas</button>
          </div>
        </form>
      )}
    </div>
  );
}
