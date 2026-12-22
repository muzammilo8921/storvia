'use client';
// DiscountApply (improve100 r1-026) — live coupon preview for checkout.
// The checkout form previously took a code blind ("final total shown after
// placing order"); this calls the existing tamper-proof preview endpoint
// POST /api/s/[slug]/discount so the customer sees the saving BEFORE ordering.
// Preview only: checkout still re-validates and consumes the use server-side.
// Wiring: see improve100/r1-026.md (3 lines in components/storefront.tsx).
import { useEffect, useRef, useState } from 'react';
// normalizeCode inlined (same logic as lib/discounts) — that lib pulls node:crypto, unusable in client bundle
const normalizeCode=(c:unknown)=>String(c??'').trim().toUpperCase().replace(/\s+/g,'');
import s from './discount-apply.module.css';

export type AppliedDiscount = {
  code: string; label: string; discount: number;
  subtotal: number; discountedSubtotal: number; message: string;
};
export type DiscountCartItem = { productId: string; variantId?: string; quantity: number };

export function DiscountApply({ slug, currency, items, subtotal, value, onChange, onApplied }: {
  slug: string; currency: string;
  /** Preferred: cart lines — server recomputes subtotal from DB prices. */
  items?: DiscountCartItem[];
  /** Fallback when cart lines are unavailable (preview only). */
  subtotal?: number;
  value: string; onChange: (code: string) => void;
  onApplied?: (d: AppliedDiscount | null) => void;
}) {
  const [state, setState] = useState<'idle' | 'checking' | 'applied' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [applied, setApplied] = useState<AppliedDiscount | null>(null);
  const seq = useRef(0); // stale-response guard (fast typing / cart changes)
  const cartKey = JSON.stringify(items ?? subtotal ?? 0);

  const clear = (code = '') => {
    seq.current++; setApplied(null); setState('idle'); setMsg('');
    onChange(code); onApplied?.(null);
  };

  async function apply(codeRaw: string) {
    const code = normalizeCode(codeRaw);
    if (code.length < 2) { setState('error'); setMsg('Enter a discount code.'); return; }
    const my = ++seq.current;
    setState('checking'); setMsg('');
    try {
      const r = await fetch(`/api/s/${slug}/discount`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items?.length ? { code, items } : { code, subtotal: subtotal ?? 0 }),
      });
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer check/clear superseded this one
      if (r.ok && d.ok) {
        const a: AppliedDiscount = { code: d.code, label: d.label, discount: d.discount,
          subtotal: d.subtotal, discountedSubtotal: d.discountedSubtotal, message: d.message };
        setApplied(a); setState('applied'); onChange(d.code); onApplied?.(a);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        const base = d.error || 'Discount code is not valid.';
        // Min-order shortfall from the preview endpoint: say exactly how
        // much more to add, so the code feels reachable, not rejected.
        setMsg(d.reason === 'min_order' && d.shortfall > 0
          ? `${base} Add ${currency} ${Number(d.shortfall).toLocaleString(undefined, { maximumFractionDigits: 2 })} more to use it.`
          : base);
      }
    } catch {
      if (my === seq.current) { setState('error'); setMsg('Could not check the code. Try again.'); }
    }
  }

  // Live re-check: if the cart changes while a code is applied, refresh the
  // saving (or surface min-order/usage errors) instead of showing a stale one.
  const appliedCode = applied?.code;
  useEffect(() => {
    if (!appliedCode) return;
    const t = setTimeout(() => { void apply(appliedCode); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  const fmt = (n: number) => `${currency} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return (
    <div className={s.wrap}>
      <label htmlFor={`discount-${slug}`}>Discount code</label>
      <div className={s.row}>
        <input id={`discount-${slug}`} className={s.input} placeholder="WELCOME10" autoComplete="off"
          spellCheck={false} maxLength={50} value={value}
          aria-invalid={state === 'error'} aria-describedby={`discount-msg-${slug}`}
          onChange={e => { const v = e.target.value.toUpperCase(); onChange(v);
            if (applied && normalizeCode(v) !== applied.code) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking' || normalizeCode(value).length < 2}
          onClick={() => void apply(value)}>
          {state === 'checking' ? 'Checking…' : applied ? 'Applied ✓' : 'Apply'}
        </button>
      </div>
      <div id={`discount-msg-${slug}`} aria-live="polite">
        {applied && state !== 'error' ? (
          <div className={s.ticket} role="status">
            <span aria-hidden="true">🎟️</span><b>{applied.code}</b>
            <span>{applied.label}</span>
            <span className={s.saving}>− {fmt(applied.discount)}</span>
            <button type="button" className={s.remove} aria-label={`Remove discount code ${applied.code}`}
              onClick={() => clear()}>×</button>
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
