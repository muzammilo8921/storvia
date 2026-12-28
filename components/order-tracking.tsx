'use client';
// Order tracking (agent 88): glass card, status timeline, itemised totals.
// Reuses /api/s/[slug]/track (order number + mobile number ya email).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { TrackedOrder } from '@/lib/order-tracking';
import { CustomerReturn } from './customer-return';
import { emailTypoFix, phoneReadback } from './storefront';
import { whatsappChatLink } from '@/lib/whatsapp';
import { shopperError } from '@/lib/shopper-error';

const glass: React.CSSProperties = {
  background: 'rgba(255,255,255,.72)', backdropFilter: 'blur(18px) saturate(1.4)',
  WebkitBackdropFilter: 'blur(18px) saturate(1.4)', border: '1px solid rgba(255,255,255,.65)',
  borderRadius: 24, boxShadow: '0 24px 60px rgba(30,27,75,.14)', padding: 'clamp(18px,5vw,28px)',
};
const fmt = (c: string, n: number) => /^(rs|pkr)$/i.test(String(c||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString()}` : `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const STATUS_ROMAN:Record<string,string>={pending:'Order mil gaya — store confirm karega',confirmed:'Confirm ho gaya',processing:'Pack ho raha hai',shipped:'Parcel nikal gaya hai',delivered:'Mil gaya',cancelled:'Cancel ho gaya',refunded:'Paisay wapas ho gaye',partially_refunded:'Kuch paisay wapas hue',returned:'Wapas ho gaya',awaiting_payment:'Payment ka intezar hai',failed:'Payment nahi hui',draft:'Order confirm nahi hua'};
const STEP_ROMAN:Record<string,string>={pending:'Order mila',confirmed:'Confirm',processing:'Packing',shipped:'Nikal gaya',delivered:'Mil gaya',cancelled:'Cancel'};
const COURIER_ROMAN:Record<string,string>={booked:'Courier book ho gaya hai',picked_up:'Courier ne parcel utha liya hai',in_transit:'Parcel raste mein hai',out_for_delivery:'Rider aaj delivery ke liye nikla hai',delivered:'Courier ke mutabiq mil gaya hai',returned:'Parcel store ko wapas ja raha hai'};
const when = (iso: string) => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };

export default function OrderTracking({ slug, storeName, initialNumber = '', whatsappNumber = '' }: { slug: string; storeName?: string; initialNumber?: string; whatsappNumber?: string }) {
  const [form, setForm] = useState({ number: initialNumber, contact: '' });
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [statusFlash, setStatusFlash] = useState('');
  const [stale, setStale] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [retryIn, setRetryIn] = useState(0); // 429 countdown (manual lookup)
  // After a 429 the 90s auto-refresh must back off, not keep hammering the
  // 20-lookups/15-min limit (two open tabs alone can exhaust it).
  const backoffUntil = useRef(0);
  const [copied, setCopied] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);
  const [copyFail, setCopyFail] = useState('');
  const [remember, setRemember] = useState(false);
  // Shared phones are common: saving the email is opt-in only.
  useEffect(() => { try {
    const d = JSON.parse(localStorage.getItem(`storvia-track-${slug}`) || 'null');
    if (d?.contact || d?.email) { setRemember(true);
      setForm(f => ({ number: f.number || d.number || '', contact: d.contact || d.email })); }
  } catch { /* ignore */ } }, [slug]);
  const prevStatus = useRef('');
  const lastFetch = useRef(0);
  // Only the newest lookup may touch state: a slow auto-refresh started
  // before a manual lookup must not overwrite the newer result (or clear
  // its busy state), and a silent tick never supersedes a manual lookup.
  const reqSeq = useRef(0);
  const busyRef = useRef(false);
  // Credentials that actually matched an order. Auto-refresh / Refresh must
  // reuse these, not whatever the user has since typed into the form —
  // otherwise editing a field silently swaps (or loses) the tracked order.
  const creds = useRef<{ number: string; contact: string } | null>(null);

  async function lookup(e?: React.FormEvent, silent = false, useSaved = false) {
    e?.preventDefault();
    if (silent && busyRef.current) return; // manual lookup in flight wins
    const seq = ++reqSeq.current;
    // Refresh/auto-refresh failures keep the last known status on screen
    // (flagged stale) instead of wiping the tracked order on a network
    // blip or a 429; only a fresh form submit clears it.
    const keepOnFail = silent || useSaved;
    if (!silent) { busyRef.current = true; setBusy(true); setErr(''); if (!useSaved) setStatusFlash(''); }
    lastFetch.current = Date.now();
    try {
      const r = await fetch(`/api/s/${slug}/track`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(useSaved || silent ? (creds.current ?? { number: form.number.trim(), contact: form.contact.trim() }) : { number: form.number.trim(), contact: form.contact.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (seq === reqSeq.current) { // a newer lookup supersedes this one
        if (r.ok && d.order) {
          if (prevStatus.current && prevStatus.current !== d.order.status)
            setStatusFlash(`Khushkhabri — order ki halat badal gayi: ${STATUS_ROMAN[d.order.status]||d.order.statusLabel}.`);
          prevStatus.current = d.order.status;
          if (!silent && !useSaved) { creds.current = { number: form.number.trim(), contact: form.contact.trim() };
            try { if (remember) localStorage.setItem(`storvia-track-${slug}`,
              JSON.stringify({ number: form.number.trim(), contact: form.contact.trim() }));
              else localStorage.removeItem(`storvia-track-${slug}`); } catch { /* ignore */ } }
          setOrder(d.order); setLastChecked(new Date()); setErr(''); setStale(false); setRateLimited(false); setRetryIn(0); backoffUntil.current = 0;
        } else if (keepOnFail) {
          setStale(true);
          if (r.status === 429) { setRateLimited(true); backoffUntil.current = Date.now() + 5 * 60_000; }
        }
        else if (r.status === 429) {
          // 429 is not "order not found": keep the typed details, count
          // down, and point at WhatsApp help instead of hammering retry.
          setRateLimited(true); backoffUntil.current = Date.now() + 5 * 60_000;
          setRetryIn(Math.min(900, Math.max(30, Number(r.headers.get('Retry-After')) || 60)));
          setErr('Bohat zyada koshishein ho gayi hain — kuch minute ruk kar dobara try karein. Order number aur number yahin likha rahega, dobara likhna nahi parega.');
        }
        else { setOrder(null); prevStatus.current = ''; setStale(false); setErr(shopperError(d.error, 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.')); }
      }
    } catch {
      if (seq === reqSeq.current) {
        if (keepOnFail) setStale(true); else setErr('Internet ka masla hai — dobara try karein. Order number aur number yahin likha rahega.');
      }
    }
    if (seq === reqSeq.current) { busyRef.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (retryIn <= 0) return;
    const id = setInterval(() => setRetryIn(v => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [retryIn > 0]); // eslint-disable-line

  // Status-change banner is a moment, not a permanent fixture.
  useEffect(() => {
    if (!statusFlash) return;
    const id = setTimeout(() => setStatusFlash(''), 9000);
    return () => clearTimeout(id);
  }, [statusFlash]);

  // Live status: gentle auto-refresh while the order is still moving.
  // 90s keeps us well under the API's 20-lookups/15-min rate limit, pauses
  // in background tabs, and stops for good once delivered/cancelled.
  const live = !!order && order.status !== 'delivered' && order.status !== 'cancelled';
  useEffect(() => {
    if (!live) return;
    const tick = () => { if (document.visibilityState === 'visible' && Date.now() >= backoffUntil.current) lookup(undefined, true); };
    const id = setInterval(tick, 90_000);
    const onVis = () => { if (document.visibilityState === 'visible' && Date.now() - lastFetch.current > 45_000) tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  // Start over cleanly: without this, checking a second order meant editing
  // both fields over the first order's details (and its pinned credentials).
  function trackAnother() {
    reqSeq.current++; // any in-flight lookup must not resurrect the old order
    creds.current = null; prevStatus.current = ''; backoffUntil.current = 0;
    setOrder(null); setForm({ number: '', contact: '' }); setErr('');
    setStatusFlash(''); setStale(false); setRateLimited(false); setLastChecked(null);
    document.getElementById('sv-track-number')?.focus();
  }

  async function copyNumber() {
    if (!order) return;
    try { await navigator.clipboard.writeText(order.number); setCopied(true); setCopyFail(''); setTimeout(() => setCopied(false), 1800); } catch { setCopyFail(`Copy nahi ho saka — order number ${order.number} yahin se note kar lein.`); }
  }

  const cancelled = order?.status === 'cancelled';
  // Stages reached (done + current) of total: Placed 25% … Shipped 75%,
  // Delivered 100% — counting only 'done' showed an empty bar once placed.
  const progress = order ? Math.round((order.timeline.filter((s) => s.state === 'done' || s.state === 'current').length / Math.max(1, order.timeline.length)) * 100) : 0;
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '8px 4px 40px' }}>
      <style>{`
        @keyframes svTrackIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        @keyframes svTrackFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes svTrackPulse{0%,100%{box-shadow:0 0 0 0 rgba(22,163,74,.45)}50%{box-shadow:0 0 0 6px rgba(22,163,74,0)}}
        .sv-track-in{animation:svTrackIn .55s cubic-bezier(.22,1,.36,1) both}
        .sv-track-fill{transform-origin:left;animation:svTrackFill .8s cubic-bezier(.22,1,.36,1) both}
        .sv-track-dot{animation:svTrackPulse 2s ease-in-out infinite}
        .sv-track-item{border-radius:12px;padding:6px 10px;margin:2px -10px!important;transition:background .25s ease,transform .25s ease}
        .sv-track-item:hover{background:rgba(255,255,255,.75);transform:translateX(3px)}
        @media (prefers-reduced-motion:reduce){.sv-track-in,.sv-track-fill,.sv-track-dot{animation:none}.sv-track-item{transition:none}}
      `}</style>
      <div style={glass}>
        <h1 style={{ textAlign: 'center', margin: '4px 0 6px' }}>Order track karein</h1>
        <p className="muted" style={{ textAlign: 'center', marginTop: 0 }}>
          {storeName ? `${storeName} · ` : ''}Order number aur checkout wala mobile number likhein — email diya tha to wo bhi chalega.
        </p>
        <form onSubmit={lookup}>
          {err && <div className="error" role="alert">{err}</div>}
          <label htmlFor="sv-track-number">Order number</label>
          <input id="sv-track-number" name="number" className="input" required placeholder="SV-…" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus={!initialNumber} value={form.number}
            onChange={(e) => setForm({ ...form, number: e.target.value.replace(/\s+/g, '').toUpperCase() })} />
          <label htmlFor="sv-track-contact">Mobile number ya email</label>
          <input id="sv-track-contact" name="contact" className="input" required autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus={!!initialNumber} placeholder="0300 1234567 ya name@gmail.com" value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value })} />
          {emailTypoFix(form.contact) && <p role="status" style={{ margin: '6px 0 0', fontSize: 14 }}>Kya aapka matlab{' '}
            <button type="button" style={{ background: 'none', border: 0, padding: '10px 2px', minHeight: 52, color: '#4d7c0f', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}
              onClick={() => setForm({ ...form, contact: emailTypoFix(form.contact) })}>{emailTypoFix(form.contact)}</button> tha? Tap karke theek kar lein.</p>}
          {/^[+0-9][0-9\s().-]*$/.test(form.contact.trim()) && form.contact.replace(/\D/g, '').length >= 4 && (() => { const rb = phoneReadback(form.contact); return rb.warn
            ? <p role="alert" style={{ margin: '6px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{rb.warn}</p>
            : form.contact.replace(/\D/g, '').length >= 10
              ? <p role="status" style={{ margin: '6px 0 0', fontSize: 14 }}>Number check kar lein: <b dir="ltr">{rb.display}</b></p> : null; })()}
          <label className="row" style={{ gap: 8, alignItems: 'center', minHeight: 52, cursor: 'pointer', flexWrap: 'nowrap' }}>
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}
              style={{ width: 20, height: 20, flex: 'none' }} />
            <span>Is phone par yaad rakhein <span className="muted">(shared phone hai to tick na karein)</span></span>
          </label>
          <button className="btn" disabled={busy || retryIn > 0} style={{ marginTop: 10, width: '100%', justifyContent: 'center', minHeight: 56, fontSize: 16 }}>
            {busy ? 'Dhoond rahe hain…' : retryIn > 0 ? `Dobara try karein ${Math.floor(retryIn / 60)}:${String(retryIn % 60).padStart(2, '0')} baad` : 'Order track karein'}
          </button>
          <p className="muted" style={{ fontSize: 13 }}>
            Email nahi diya tha (COD)? Koi baat nahi — order number + wahi mobile number likhein jo checkout par diya tha.
            Order number yaad nahi? Confirmation message (email diya tha to email, warna store ki call / WhatsApp) check karein.
            {whatsappChatLink(whatsappNumber,`Assalamualaikum, mera order track nahi ho raha. Order number: ${form.number || '-'} (tracking nahi ho rahi). Mera phone number yehi hai.`) && <> {' '}<a href={whatsappChatLink(whatsappNumber,`Assalamualaikum, mera order track nahi ho raha. Order number: ${form.number || '-'} (tracking nahi ho rahi). Mera phone number yehi hai.`)!}
              target="_blank" rel="noreferrer" style={{ fontWeight: 800, color: '#15803d', display: 'inline-flex', alignItems: 'center', minHeight: 52 }}>WhatsApp par order number bhej kar pooch lein</a></>}
          </p>
        </form>
        <div style={{ marginTop: 18, border: '1px dashed rgba(100,116,139,.4)', borderRadius: 14, padding: '12px 14px' }}>
          <b>Order mein masla hai?</b>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>
            Address / number ghalat, paisay kat gaye lekin order pending, ya parcel nahi aaya —
            dobara order ya dobara payment na karein. Store ko order number
            {form.number ? <> <b>{form.number}</b></> : ''} aur masla bata dein
            {whatsappChatLink(whatsappNumber,`Assalamualaikum, mere order ${form.number || '-'} mein masla hai: `) ? <>: <a href={whatsappChatLink(whatsappNumber,`Assalamualaikum, mere order ${form.number || '-'} mein masla hai: `)!}
              target="_blank" rel="noreferrer" style={{ fontWeight: 800, color: '#15803d', display: 'inline-flex', alignItems: 'center', minHeight: 52 }}>WhatsApp par order help lein</a></>
            : ' — store ke contact page / confirmation message se rabta karein'}.
            {whatsappChatLink(whatsappNumber,'x')
              ? 'Payment ka screenshot hai to woh bhi WhatsApp par bhej dein, card number kabhi na bhejein.'
              : 'Payment ka screenshot apne paas rakhein aur store se rabta karke dikhayein, card number kabhi na bhejein.'}
          </p>
        </div>

        {order && (
          <div className="sv-track-in" style={{ marginTop: 26 }} aria-live="polite">
            {statusFlash && <div role="status" style={{ background: 'rgba(220,252,231,.85)', border: '1px solid rgba(22,163,74,.35)', color: '#166534', borderRadius: 14, padding: '10px 14px', marginBottom: 14, fontWeight: 600 }}>{statusFlash}</div>}
            <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                <b>Order {order.number}</b>
                <button type="button" onClick={copyNumber} aria-label="Order number copy karein"
                  style={{ border: '1px solid rgba(100,116,139,.35)', background: 'rgba(255,255,255,.7)', borderRadius: 999, padding: '2px 12px', minHeight: 52, fontSize: 12, cursor: 'pointer', transition: 'all .2s ease' }}>
                  {copied ? '✓ Copy ho gaya' : 'Copy karein'}
                </button>
              </span>
              <span className="pill" style={cancelled ? { background: '#fee2e2', color: '#991b1b' } : undefined}>{STATUS_ROMAN[order.status]||order.statusLabel}</span>
            </div>
            {live && !stale && (
              <p className="muted" style={{ margin: '8px 0 0', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="sv-track-dot" aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
                Live hai — ye page khud refresh hota rahega{lastChecked ? ` · aakhri check ${lastChecked.toLocaleTimeString(undefined, { timeStyle: 'short' })}` : ''}
              </p>
            )}
            {stale && (
              <p role="status" style={{ margin: '8px 0 0', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7, color: '#92400e' }}>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706', display: 'inline-block', flex: '0 0 auto' }} />
                {rateLimited ? 'Bohat zyada check ho gaya — ' : 'Abhi refresh nahi ho saka — '}aakhri maloom halat dikha rahe hain{lastChecked ? ` (${lastChecked.toLocaleTimeString(undefined, { timeStyle: 'short' })})` : ''}. {live ? 'Khud dobara try karte rahenge.' : 'Kuch minute baad Refresh dabayein.'}
              </p>
            )}
            {copyFail && <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{copyFail}</p>}
            {order.statusHint && <p className="muted" style={{ margin: '6px 0 0' }}>{order.statusHint}</p>}
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Order diya: {when(order.createdAt)}{order.updatedAt !== order.createdAt ? ` · Aakhri tabdeeli: ${when(order.updatedAt)}` : ''}
              {order.city ? ` · Delivery: ${order.city}` : ''}
            </p>

            {/* Status timeline: Placed → Confirmed → Shipped → Delivered (or Cancelled) */}
            <ol style={{ display: 'flex', listStyle: 'none', padding: 0, margin: '26px 0 6px' }}>
              {order.timeline.map((s, i) => {
                const done = s.state === 'done', cur = s.state === 'current', bad = s.state === 'cancelled';
                const color = bad ? '#dc2626' : done || cur ? '#16a34a' : '#cbd5e1';
                return (
                  <li key={s.status} aria-current={cur ? 'step' : undefined} style={{ flex: 1, textAlign: 'center', position: 'relative' }}>
                    {i > 0 && <span aria-hidden className={done || cur || bad ? 'sv-track-fill' : undefined} style={{ position: 'absolute', top: 13, left: '-50%', width: '100%', height: 3, borderRadius: 3, background: done || cur || bad ? color : '#e2e8f0', animationDelay: `${i * 0.18}s` }} />}
                    <span aria-hidden style={{ position: 'relative', display: 'inline-flex', width: 28, height: 28, borderRadius: '50%', alignItems: 'center', justifyContent: 'center', background: done || bad ? color : '#fff', border: `3px solid ${color}`, color: '#fff', fontSize: 14, fontWeight: 800, boxShadow: cur ? `0 0 0 5px ${color}33` : undefined }}>
                      {done ? '✓' : bad ? '✕' : ''}
                    </span>
                    <div style={{ marginTop: 8, fontSize: 13, fontWeight: cur || done || bad ? 700 : 400, color: bad ? '#991b1b' : undefined, overflowWrap: 'anywhere' }}>{STEP_ROMAN[s.status]||s.label}</div>
                  </li>
                );
              })}
            </ol>
            {!cancelled && (
              <div aria-hidden style={{ height: 6, borderRadius: 6, background: 'rgba(226,232,240,.8)', overflow: 'hidden', margin: '10px 2px 2px' }}>
                <div style={{ height: '100%', width: `${progress}%`, borderRadius: 6, background: 'linear-gradient(90deg,#4ade80,#16a34a)', transition: 'width .9s cubic-bezier(.22,1,.36,1)' }} />
              </div>
            )}

            {order.courier ? (
              <div style={{ marginTop: 18, border: '1px solid rgba(22,163,74,.35)', background: 'rgba(220,252,231,.55)', borderRadius: 16, padding: '14px 16px' }}>
                <b>Courier: {order.courier.label}</b>
                <p style={{ margin: '6px 0 0' }}>{COURIER_ROMAN[order.courier.status] || 'Parcel courier ke paas hai'}.</p>
                {order.courier.trackingNumber && (
                  <p style={{ margin: '8px 0 0', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>Tracking number: <b dir="ltr" style={{ overflowWrap: 'anywhere' }}>{order.courier.trackingNumber}</b></span>
                    <button type="button" aria-label="Courier tracking number copy karein"
                      onClick={async () => { try { await navigator.clipboard.writeText(order.courier!.trackingNumber); setCopiedAwb(true); setCopyFail(''); setTimeout(() => setCopiedAwb(false), 1800); } catch { setCopyFail(`Copy nahi ho saka — tracking number ${order.courier!.trackingNumber} yahin se note kar lein.`); } }}
                      style={{ border: '1px solid rgba(100,116,139,.35)', background: 'rgba(255,255,255,.8)', borderRadius: 999, padding: '2px 12px', minHeight: 52, fontSize: 12, cursor: 'pointer' }}>
                      {copiedAwb ? '✓ Copy ho gaya' : 'Copy karein'}</button>
                  </p>)}
                {order.courier.trackingUrl && (
                  <a href={order.courier.trackingUrl} target="_blank" rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: 52, fontWeight: 800, color: '#15803d' }}>
                    {order.courier.label} ki website par parcel track karein{order.courier.trackingNumber ? ' — tracking number wahan likhein' : ''} ↗</a>)}
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 13 }}>Courier ki website par jo halat dikhe wahi aakhri hai — yahan store ki di hui maloomat hai.</p>
              </div>
            ) : (order.status === 'shipped' && (
              <p className="muted" style={{ marginTop: 16 }}>Parcel nikal gaya hai, lekin store ne courier ka tracking number abhi yahan nahi diya. Number chahiye to store se order number <b>{order.number}</b> bata kar pooch lein.</p>
            ))}

            <h3 style={{ marginBottom: 4 }}>Cheezein</h3>
            {order.items.map((i, idx) => (
              <p key={idx} className="row between sv-track-item sv-track-in" style={{ margin: '8px 0', animationDelay: `${0.15 + idx * 0.07}s` }}>
                <span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.quantity}</span>
                <span>{fmt(order.currency, i.lineTotal)}</span>
              </p>
            ))}
            <hr style={{ borderColor: 'rgba(100,116,139,.25)' }} />
            {order.subtotal > 0 && <p className="row between" style={{ margin: '6px 0' }}><span>Cheezon ki qeemat (subtotal)</span><span>{fmt(order.currency, order.subtotal)}</span></p>}
            {/* dec28-next35: split tenders + extras so lines sum to total;
                legacy orders (no split fields) keep the single row. */}
            {order.promoDiscount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</span><span>−{fmt(order.currency, order.promoDiscount)}</span></p>}
            {order.giftCardAmount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Gift card</span><span>−{fmt(order.currency, order.giftCardAmount)}</span></p>}
            {order.discount > 0 && !order.promoDiscount && !order.giftCardAmount && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</span><span>−{fmt(order.currency, order.discount)}</span></p>}
            {order.loyaltyDiscount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Loyalty points{order.loyaltyPointsRedeemed ? ` (${order.loyaltyPointsRedeemed})` : ''}</span><span>−{fmt(order.currency, order.loyaltyDiscount)}</span></p>}
            <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{order.shippingMethod === 'pickup' ? 'Khud le jayein (pickup)' : 'Delivery charges'}{order.shippingRate ? ` (${order.shippingRate})` : ''}{order.shippingDiscount > 0 && <span style={{ display: 'block', fontSize: 13, color: '#65a30d', fontWeight: 600 }}>Code se delivery ke {fmt(order.currency, order.shippingDiscount)} kam ho gaye hain</span>}</span><span>{order.shipping > 0 ? fmt(order.currency, order.shipping) : 'Muft (free)'}</span></p>
            {order.tax > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{order.taxLabel || 'Tax'}{order.taxRate ? ` (${order.taxRate}%)` : ''}{order.taxInclusive ? ' — qeemat mein shamil hai' : ''}</span><span>{fmt(order.currency, order.tax)}</span></p>}
            {order.codFee > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>COD fee</span><span>{fmt(order.currency, order.codFee)}</span></p>}
            {order.giftWrap && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Gift wrap (tohfa bandhna)</span><span>{order.giftWrapFee > 0 ? fmt(order.currency, order.giftWrapFee) : 'Muft (free)'}</span></p>}
            {order.tip > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Tip (extra khushi)</span><span>{fmt(order.currency, order.tip)}</span></p>}
            <p className="row between" style={{ margin: '8px 0', gap: 12, flexWrap: 'wrap' }}><b>Kul rakam — Total ({order.paymentLabel})</b><b>{fmt(order.currency, order.total)}</b></p>
            {order.preorderBalance > 0 && !cancelled &&
              <p className="row between" style={{ margin: '6px 0', gap: 12, flexWrap: 'wrap', color: '#b45309', fontWeight: 600 }}><span>Pre-order ke baaki paisay (release par dene honge{order.preorderReleaseAt ? ` — ${new Date(order.preorderReleaseAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''})</span><span>{fmt(order.currency, order.preorderBalance)}</span></p>}
            {order.paymentMethod === 'cod' && !cancelled && order.status !== 'delivered' &&
              <p className="muted">Parcel milne par rider ko {fmt(order.currency, order.total)} cash dein — khulay paisay ready rakhein{order.preorderBalance > 0 ? `, pre-order ke baaki ${fmt(order.currency, order.preorderBalance)} release par alag dene honge` : ', is se zyada nahi dena'}.</p>}

            <div className="row" style={{ marginTop: 18, flexWrap: 'wrap' }}>
              <button type="button" className="btn secondary small" style={{minHeight:52}} disabled={busy} onClick={() => lookup(undefined, false, true)}>Refresh karein</button>
              <button type="button" className="btn secondary small" style={{minHeight:52}} disabled={busy} onClick={trackAnother}>Doosra order track karein</button>
              <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/shop`}>Shopping jaari rakhein</Link>
            </div>
            <CustomerReturn slug={slug} number={order.number}
              email={(creds.current?.contact || form.contact).includes('@') ? (creds.current?.contact || form.contact) : ''}
              phone={(creds.current?.contact || form.contact).includes('@') ? '' : (creds.current?.contact || form.contact)}
              items={order.items} status={order.status} options={order.returnOptions} />
          </div>
        )}
      </div>
    </div>
  );
}
