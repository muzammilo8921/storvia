'use client';
// DiscountApply (improve100 r1-026) — live coupon preview for checkout.
// The checkout form previously took a code blind ("final total shown after
// placing order"); this calls the existing tamper-proof preview endpoint
// POST /api/s/[slug]/discount so the customer sees the saving BEFORE ordering.
// Preview only: checkout still re-validates and consumes the use server-side.
// Wiring: see improve100/r1-026.md (3 lines in components/storefront.tsx).
import { useEffect, useRef, useState } from 'react';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
// normalizeCode inlined (same logic as lib/discounts) — that lib pulls node:crypto, unusable in client bundle
const normalizeCode=(c:unknown)=>String(c??'').trim().toUpperCase().replace(/\s+/g,'');
import s from './discount-apply.module.css';

export type AppliedDiscount = {
  code: string; label: string; discount: number;
  subtotal: number; discountedSubtotal: number; message: string;
  automatic?: boolean; title?: string; shippingDiscount?: number;
  memberDiscount?: number; memberTitle?: string;
  applied?: { code: string; title: string; label: string; automatic: boolean; amount: number; shippingAmount: number }[];
};
export const discountStorageKey = (slug: string) => `storvia-discount-${slug}`;
export type DiscountCartItem = { productId: string; variantId?: string; sellingPlanId?: string; quantity: number };

export function DiscountApply({ slug, currency, items, subtotal, value, onChange, onApplied, email, shippingFee, country }: {
  slug: string; currency: string; country?: string;
  /** Preferred: cart lines — server recomputes subtotal from DB prices. */
  items?: DiscountCartItem[];
  /** Fallback when cart lines are unavailable (preview only). */
  subtotal?: number;
  value: string; onChange: (code: string) => void; email?: string; shippingFee?: number;
  onApplied?: (d: AppliedDiscount | null) => void;
}) {
  const [state, setState] = useState<'idle' | 'checking' | 'applied' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [applied, setApplied] = useState<AppliedDiscount | null>(null);
  const seq = useRef(0); // stale-response guard (fast typing / cart changes)
  const cartKey = JSON.stringify(items ?? subtotal ?? 0) + '|' + (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '') ? email : '') + '|' + (shippingFee || 0) + '|' + (country || '');

  const clear = (code = '') => {
    seq.current++; setApplied(null); setState('idle'); setMsg('');
    if (!code) try { localStorage.removeItem(discountStorageKey(slug)); } catch {}
    onChange(code); onApplied?.(null);
  };

  async function apply(codeRaw: string, quiet = false) {
    const codes = [...new Set(String(codeRaw || '').split(',').map(normalizeCode).filter(Boolean))].slice(0, 5);
    const code = codes[0] || '';
    if (code && code.length < 2) { if (!quiet) { setState('error'); setMsg('Enter a discount code.'); } return; }
    const my = ++seq.current;
    setState('checking'); setMsg('');
    try {
      const r = await fetch(`/api/s/${slug}/discount`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, codes, shippingFee, country: country || undefined, email: email && email.includes('@') ? email : undefined, ...(items?.length ? { items } : { subtotal: subtotal ?? 0 }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer check/clear superseded this one
      if (r.ok && d.ok) {
        const a: AppliedDiscount = { code: d.code || '', label: d.label, discount: d.discount,
          subtotal: d.subtotal, discountedSubtotal: d.discountedSubtotal, message: d.message,
          automatic: !!d.automatic, title: d.title, shippingDiscount: d.shippingDiscount || 0, applied: d.applied || [], memberDiscount: d.memberDiscount || 0, memberTitle: d.memberTitle || '' };
        setApplied(a); setState('applied'); if (codes.length) onChange(codes.join(',')); onApplied?.(a);
      } else if (quiet && !code) {
        // Automatic probe found nothing eligible — stay silent, no ticket.
        setApplied(null); setState('idle'); setMsg(''); onApplied?.(null);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        const base = d.error || 'Discount code is not valid.';
        // Min-order shortfall from the preview endpoint: say exactly how
        // much more to add, so the code feels reachable, not rejected.
        setMsg(d.reason === 'min_order' && d.shortfall > 0
          ? `${base} Add ${/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(d.shortfall||0)).toLocaleString()}`:`${currency} ${Number(d.shortfall).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`} more to use it.`
          : base);
      }
    } catch {
      if (my === seq.current) { setState('error'); setMsg('Could not check the code. Try again.'); }
    }
  }

  // Live re-check: if the cart changes while a code is applied, refresh the
  // saving (or surface min-order/usage errors) instead of showing a stale one.
  const appliedCode = applied?.code;
  const appliedAuto = applied?.automatic;
  useEffect(() => {
    if (!applied) return;
    // 900ms: email/shipping-fee edits change cartKey repeatedly and the
    // preview endpoint is rate-limited; don't burn it per pause in typing.
    const t = setTimeout(() => { void apply(appliedAuto && !appliedCode ? '' : (appliedCode || ''), !!appliedAuto); }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);
  // Share link / ?discount=CODE auto-apply, else probe automatic discounts.
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current || !(items?.length || subtotal)) return;
    booted.current = true;
    let shared = '';
    try {
      shared = normalizeCode(new URLSearchParams(window.location.search).get('discount') || '')
        || normalizeCode(localStorage.getItem(discountStorageKey(slug)) || '');
      if (shared) localStorage.setItem(discountStorageKey(slug), shared);
    } catch {}
    if (shared && shared.length >= 2) { onChange(shared); void apply(shared); }
    else if (!normalizeCode(value)) void apply('', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items?.length, subtotal]);

  const fmt = (n: number) => /^(rs|pkr)$/i.test(String(currency||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString()}` : `${currency} ${Number(n||0).toLocaleString(undefined, { maximumFractionDigits: currencyExponent(currency) })}`;
  return (
    <div className={s.wrap}>
      <label htmlFor={`discount-${slug}`}>Discount code</label>
      <div className={s.row}>
        <input id={`discount-${slug}`} className={s.input} autoComplete="off"
          spellCheck={false} maxLength={260} placeholder="Apna discount / gift code likhein" value={value}
          aria-invalid={state === 'error'} aria-describedby={`discount-msg-${slug}`}
          onChange={e => { const v = e.target.value.toUpperCase(); onChange(v);
            if (applied && v.split(',').map(normalizeCode).filter(Boolean).join(',') !== (applied.applied?.filter(x => x.code).map(x => x.code).join(',') || applied.code)) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking' || normalizeCode(value).length < 2}
          onClick={() => void apply(value)}>
          {state === 'checking' ? 'Checking…' : applied ? 'Applied ✓' : 'Apply'}
        </button>
      </div>
      <div id={`discount-msg-${slug}`} aria-live="polite">
        {applied && state !== 'error' ? (
          <div className={s.ticket} role="status">
            <b>{applied.code || applied.title || 'Discount'}</b>
            <span>{applied.label}</span>
            <span className={s.saving}>− {fmt(applied.discount + (applied.shippingDiscount || 0))}</span>
            {applied.code ? <button type="button" className={s.remove} aria-label={`Remove discount ${applied.code}`}
              onClick={() => clear()}>×</button> : null}
          </div>
        ) : msg ? (
          <p className={`${s.msg} ${s.err}`} role="alert">{msg}</p>
        ) : (
          <p className={`${s.msg} ${s.hint}`}>Have a code? Apply it to see your saving before you order.</p>
        )}
      </div>
    </div>
  );
}
export default DiscountApply;
