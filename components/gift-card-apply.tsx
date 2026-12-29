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
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
// normalizeGiftCode inlined (same logic as lib/gift-cards) — that lib pulls node:crypto, unusable in client bundle
const normalizeGiftCode = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/\s+/g, '');
import s from './gift-card-apply.module.css';

export type AppliedGiftCard = {
  code: string; balance: number; applied: number;
  remainingBalance: number; expiresAt: string | null; message: string;
  cards?: { code: string; balance: number; applied: number; remainingBalance: number; expiresAt?: string | null }[];
  truncated?: number;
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
    const allCodes = [...new Set(String(codeRaw || '').split(',').map(normalizeGiftCode).filter(Boolean))];
    const codes = allCodes.slice(0, 10);
    // dec29-next52: codes past 10 were silently dropped — the kul
    // balance looked complete while an 11th card was never checked.
    const truncated = allCodes.length - codes.length;
    const code = codes[0] || '';
    if (code.length < 3) { setState('error'); setMsg('Gift card ka code likhein.'); return; }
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
          remainingBalance: d.remainingBalance, expiresAt: d.expiresAt ?? null, message: d.message, cards: d.cards || [], truncated };
        setApplied(a); setState('applied'); onChange(codes.join(',')); onApplied?.(a);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        // Server errors are English; map the known ones, never show raw.
        const raw = String(d.error || '');
        setMsg(/too many/i.test(raw) ? 'Bohat zyada koshish ho gayi — kuch dair baad phir dekhein.'
          : /not accepted/i.test(raw) ? 'Is store par gift card nahi chalta.'
          : /expired/i.test(raw) ? 'Is gift card ki muddat khatam ho gayi hai.'
          : 'Ye code nahi mila — code dobara check karke likhein.');
      }
    } catch {
      if (my === seq.current) { setState('error'); setMsg('Internet ka masla lagta hai — code yahin hai, phir koshish karein.'); }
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

  const fmt = (n: number) => /^(rs|pkr)$/i.test(String(currency||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString()}` : `${currency} ${Number(n||0).toLocaleString(undefined, { maximumFractionDigits: currencyExponent(currency) })}`;
  const balanceOnly = totalDue == null; // balance page: checking must not look like spending
  const last4 = applied ? applied.code.slice(-4) : '';
  // dec29-next52: multi-card expiry showed the FIRST card's date as
  // "Aakhri tareekh" — a second card expiring sooner was hidden.
  // Show the earliest expiry across cards, named as such.
  const expiries = (applied?.cards?.length ? applied.cards.map(c => c.expiresAt) : [applied?.expiresAt])
    .filter(Boolean).map(v => new Date(v as string).getTime()).filter(Number.isFinite);
  const earliestExpiry = expiries.length ? Math.min(...expiries) : null;
  const usedPct = applied && applied.balance > 0
    ? Math.min(100, Math.round((applied.applied / applied.balance) * 100)) : 0;
  return (
    <div className={s.wrap}>
      <label htmlFor={`giftcard-${slug}`}>{balanceOnly ? 'Gift card ka code' : 'Gift card'}</label>
      <div className={s.row}>
        <input id={`giftcard-${slug}`} className={s.input} placeholder="GIFT-XXXX-XXXX-XXXX (zyada hon to comma lagayein)" autoComplete="off"
          spellCheck={false} maxLength={520} value={value}
          aria-invalid={state === 'error'} aria-describedby={`giftcard-msg-${slug}`}
          onChange={e => { const v = e.target.value.toUpperCase(); onChange(v);
            if (applied && v.split(',').map(normalizeGiftCode).filter(Boolean).join(',') !== (applied.cards?.map(c => c.code).join(',') || applied.code)) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking' || normalizeGiftCode(value).length < 3}
          onClick={() => void apply(value)}>
          {state === 'checking' ? 'Dekh rahe hain…' : applied ? (balanceOnly ? 'Balance mil gaya ✓' : 'Lag gaya ✓') : (balanceOnly ? 'Balance dekhein' : 'Check karein')}
        </button>
      </div>
      <div id={`giftcard-msg-${slug}`} aria-live="polite">
        {applied && state !== 'error' ? (
          <div className={s.card} role="status">
            <div className={s.cardTop}>
              <b>••{last4}</b>
              <span className={s.saving}>{balanceOnly ? fmt(applied.balance) : `− ${fmt(applied.applied)}`}</span>
              <button type="button" className={s.remove} aria-label="Gift card hataein"
                onClick={() => clear()}>×</button>
            </div>
            {!balanceOnly && <div className={s.bar} aria-hidden="true"><span style={{ width: `${usedPct}%` }} /></div>}
            <p className={s.detail}>
              {balanceOnly
                ? <>Itna balance hai — sirf check karne se paisay nahi katte. Checkout par code lagayein ge to kam hoga.{(applied.cards?.length || 0) > 1 ? ` (${applied.cards!.length} cards ka kul)` : ''}</>
                : <>Balance {fmt(applied.balance)} · order ke baad {fmt(applied.remainingBalance)} bache ga{(applied.cards?.length || 0) > 1 ? ` · ${applied.cards!.length} cards` : ''}</>}
              {earliestExpiry ? ` · ${(applied.cards?.length || 0) > 1 ? 'Sab se pehli aakhri tareekh' : 'Aakhri tareekh'}: ${new Date(earliestExpiry).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
              {applied.truncated ? ` · Sirf pehle 10 codes check hue hain — baaki ${applied.truncated} alag se check karein.` : ''}
            </p>
          </div>
        ) : msg ? (
          <p className={`${s.msg} ${s.err}`} role="alert">{msg}</p>
        ) : (
          <p className={`${s.msg} ${s.hint}`}>{balanceOnly ? 'Code likh kar balance dekhein — check karne se paisay nahi katte.' : 'Gift card hai? Order se pehle balance check kar lein.'}</p>
        )}
      </div>
    </div>
  );
}
export default GiftCardApply;
