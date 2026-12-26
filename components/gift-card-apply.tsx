'use client';
// GiftCardApply (improve100 r3-077) — live gift-card balance preview for checkout.
// Checkout previously took a gift-card code blind (plain input, no feedback until
// the order failed with "Gift card is not valid."); the preview endpoint
// POST /api/s/[slug]/gift-card already existed but had no UI caller. This mirrors
// DiscountApply: check before ordering, show balance / amount applied / balance
// left after this order. Preview only — checkout re-validates and decrements the
// balance inside its transaction, so nothing is spent by checking.
// Wiring: exact patch in improve100/r3-077.md (components/storefront.tsx).
import { useEffect, useRef, useState } from 'react';
// normalizeGiftCode inlined (same logic as lib/gift-cards) — that lib pulls node:crypto, unusable in client bundle
const normalizeGiftCode = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');
import s from './gift-card-apply.module.css';

export type AppliedGiftCard = {
  code: string; balance: number; applied: number;
  remainingBalance: number; expiresAt: string | null; message: string;
  cards?: { code: string; balance: number; applied: number; remainingBalance: number }[];
};

export function GiftCardApply({ slug, currency, totalDue, value, onChange, onApplied }: {
  slug: string; currency: string;
  /** Approx. amount due before gift card (subtotal − discount + COD fee).
   *  Shipping/tax are only known server-side, so `applied` is an estimate;
   *  checkout caps at the real total. Omit to just check the balance. */
  totalDue?: number;
  value: string; onChange: (code: string) => void;
  onApplied?: (g: AppliedGiftCard | null) => void;
}) {
  const [state, setState] = useState<'idle' | 'checking' | 'applied' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [applied, setApplied] = useState<AppliedGiftCard | null>(null);
  const seq = useRef(0); // stale-response guard (fast typing / total changes)

  const clear = (code = '') => {
    seq.current++; setApplied(null); setState('idle'); setMsg('');
    onChange(code); onApplied?.(null);
  };

  async function apply(codeRaw: string) {
    const codes = [...new Set(String(codeRaw || '').split(',').map(normalizeGiftCode).filter(Boolean))].slice(0, 10);
    const code = codes[0] || '';
    if (code.length < 3) { setState('error'); setMsg('Enter a gift card code.'); return; }
    const my = ++seq.current;
    setState('checking'); setMsg('');
    try {
      const r = await fetch(`/api/s/${slug}/gift-card`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(totalDue == null ? { code, codes } : { code, codes, total: Math.max(0, totalDue) }),
      });
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer check/clear superseded this one
      if (r.ok && d.ok) {
        const a: AppliedGiftCard = { code: d.code, balance: d.balance, applied: d.applied,
          remainingBalance: d.remainingBalance, expiresAt: d.expiresAt ?? null, message: d.message, cards: d.cards || [] };
        setApplied(a); setState('applied'); onChange(codes.join(',')); onApplied?.(a);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        setMsg(d.error || 'Gift card is not valid.');
      }
    } catch {
      if (my === seq.current) { setState('error'); setMsg('Could not check the gift card. Try again.'); }
    }
  }

  // If the amount due changes while a card is applied (tip/wrap/discount/
  // market toggle), recompute the applied/remaining split locally from the
  // known balance — refetching burned the 10/hr preview rate limit and then
  // cleared a valid card from the displayed total (checkout still took it).
  const appliedBalance = applied?.balance;
  useEffect(() => {
    if (!applied || totalDue == null) return;
    const due = Math.max(0, Math.round(totalDue * 100) / 100);
    const nextApplied = Math.min(applied.balance, due);
    if (nextApplied === applied.applied) return;
    const next = { ...applied, applied: nextApplied,
      remainingBalance: Math.round((applied.balance - nextApplied) * 100) / 100 };
    setApplied(next); onApplied?.(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalDue, appliedBalance]);

  const fmt = (n: number) => /^(rs|pkr)$/i.test(String(currency||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString()}` : `${currency} ${Number(n||0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const last4 = applied ? applied.code.slice(-4) : '';
  const usedPct = applied && applied.balance > 0
    ? Math.min(100, Math.round((applied.applied / applied.balance) * 100)) : 0;
  return (
    <div className={s.wrap}>
      <label htmlFor={`giftcard-${slug}`}>Gift card</label>
      <div className={s.row}>
        <input id={`giftcard-${slug}`} className={s.input} placeholder="GIFT-XXXX-XXXX-XXXX (comma for more)" autoComplete="off"
          spellCheck={false} maxLength={520} value={value}
          aria-invalid={state === 'error'} aria-describedby={`giftcard-msg-${slug}`}
          onChange={e => { const v = e.target.value.toUpperCase(); onChange(v);
            if (applied && v.split(',').map(normalizeGiftCode).filter(Boolean).join(',') !== (applied.cards?.map(c => c.code).join(',') || applied.code)) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking' || normalizeGiftCode(value).length < 3}
          onClick={() => void apply(value)}>
          {state === 'checking' ? 'Checking…' : applied ? 'Applied ✓' : 'Check'}
        </button>
      </div>
      <div id={`giftcard-msg-${slug}`} aria-live="polite">
        {applied && state !== 'error' ? (
          <div className={s.card} role="status">
            <div className={s.cardTop}>
              <b>••{last4}</b>
              <span className={s.saving}>− {fmt(applied.applied)}</span>
              <button type="button" className={s.remove} aria-label="Remove gift card"
                onClick={() => clear()}>×</button>
            </div>
            <div className={s.bar} aria-hidden="true"><span style={{ width: `${usedPct}%` }} /></div>
            <p className={s.detail}>
              Balance {fmt(applied.balance)} · {fmt(applied.remainingBalance)} left after this order{(applied.cards?.length || 0) > 1 ? ` · ${applied.cards!.length} cards` : ''}
              {applied.expiresAt ? ` · expires ${new Date(applied.expiresAt).toLocaleDateString()}` : ''}
            </p>
          </div>
        ) : msg ? (
          <p className={`${s.msg} ${s.err}`} role="alert">{msg}</p>
        ) : (
          <p className={`${s.msg} ${s.hint}`}>Have a gift card? Check its balance before you order.</p>
        )}
      </div>
    </div>
  );
}
export default GiftCardApply;
