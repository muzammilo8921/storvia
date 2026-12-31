'use client';
// DiscountApply (improve100 r1-026) — live coupon preview for checkout.
// The checkout form previously took a code blind ("final total shown after
// placing order"); this calls the existing tamper-proof preview endpoint
// POST /api/s/[slug]/discount so the customer sees the saving BEFORE ordering.
// Preview only: checkout still re-validates and consumes the use server-side.
// Wiring: see improve100/r1-026.md (3 lines in components/storefront.tsx).
import { useEffect, useRef, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import {isImeKey} from '@/lib/shopper-enter'; // dec30-next97 IME Enter par aadha code apply na ho
import {overLongCode,CODE_MAX} from '@/lib/shopper-paste'; // dec31-next144 lamba code spelling ilzaam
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

export function DiscountApply({ slug: rawSlug, currency: rawCurrency, items, subtotal, value: rawValue, onChange, onApplied, email, shippingFee, country }: {
  slug: string; currency: string; country?: string;
  /** Preferred: cart lines — server recomputes subtotal from DB prices. */
  items?: DiscountCartItem[];
  /** Fallback when cart lines are unavailable (preview only). */
  subtotal?: number;
  value: string; onChange: (code: string) => void; email?: string; shippingFee?: number;
  onApplied?: (d: AppliedDiscount | null) => void;
}) {
  const slug=typeof rawSlug==='string'?rawSlug:'';
  const currency=typeof rawCurrency==='string'&&rawCurrency.trim()?rawCurrency.trim():'Rs'; // dec30-next81
  const value=typeof rawValue==='string'?rawValue:'';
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
    const allCodes = [...new Set(String(codeRaw || '').split(',').map(normalizeCode).filter(Boolean))];
    const codes = allCodes.slice(0, 5);
    const code = codes[0] || '';
    if (code && code.length < 2) { if (!quiet) { setState('error'); setMsg('Discount code likhein — paisay nahi katay.'); } return; }
    // dec31-next144: 50 harf se lamba code POST par zod 400 kha kar
    // spelling ka ilzaam deta tha — naam se rokein, POST nahi.
    const tooLong = overLongCode(allCodes);
    if (tooLong) { if (!quiet) { setState('error'); setMsg(`"${tooLong.slice(0, 24)}…" wala code ${tooLong.length} harf ka hai — code ki had ${CODE_MAX} harf hai, itna lamba code check nahi hoga, spelling ka masla nahi hai. Sirf asal code rakhein, ya ye code hata kar baaki codes lagayein. Code laga nahi hai, paisay nahi katay.`); } return; }
    const my = ++seq.current;
    setState('checking'); setMsg('');
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/discount`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, codes, shippingFee, country: country || undefined, email: email && email.includes('@') ? email : undefined, ...(items?.length ? { items } : { subtotal: subtotal ?? 0 }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer check/clear superseded this one
      const saneAmt=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
      if (r.ok && d.ok===true && saneAmt(d.discount) && saneAmt(d.subtotal) && saneAmt(d.discountedSubtotal) && d.discount<=d.subtotal+0.01) { // dec30-next81 ok:'false'/negative chip jhoot
        const a: AppliedDiscount = { code: typeof d.code==='string'?d.code:'', label: typeof d.label==='string'?d.label:'Discount lag gaya', discount: d.discount,
          subtotal: d.subtotal, discountedSubtotal: d.discountedSubtotal, message: typeof d.message==='string'?d.message:'',
          automatic: d.automatic===true, title: typeof d.title==='string'?d.title:undefined, shippingDiscount: saneAmt(d.shippingDiscount)?d.shippingDiscount:0, applied: Array.isArray(d.applied)?d.applied.filter((x:any)=>x&&typeof x.code==='string'&&saneAmt(x.amount)):[], memberDiscount: saneAmt(d.memberDiscount)?d.memberDiscount:0, memberTitle: typeof d.memberTitle==='string'?d.memberTitle:'' };
        setApplied(a); setState('applied'); if (codes.length) onChange(codes.join(',')); onApplied?.(a);
      } else if (quiet && !code) {
        // Automatic probe found nothing eligible — stay silent, no ticket.
        setApplied(null); setState('idle'); setMsg(''); onApplied?.(null);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        const base = r.ok ? 'Code check tay nahi hua — store se sahi jawab nahi aaya, paisay nahi katay. Thodi dair baad phir dekhein.'
          : /too many/i.test(String(d.error||'')) ? 'Bohat zyada koshish ho gayi — kuch dair baad phir dekhein, paisay nahi katay.'
          : 'Ye code nahi chala — spelling check karein, ya code ki muddat / shartein poori nahi hain. Paisay nahi katay.'; // dec30-next81 Roman, raw English nahi
        // Min-order shortfall from the preview endpoint: say exactly how
        // much more to add, so the code feels reachable, not rejected.
        setMsg(d.reason === 'min_order' && d.shortfall > 0
          ? `${base} Is code ke liye ${/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(d.shortfall||0)).toLocaleString('en-PK')}`:`${currency} ${Number(d.shortfall).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`} ki aur cheezein add karein.` // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
          : base);
      }
    } catch {
      if (my === seq.current) { setState('error'); setMsg('Internet masla hai — code check tay nahi hua, paisay nahi katay. Dobara koshish karein.'); }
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

  const fmt = (n: number) => /^(rs|pkr)$/i.test(String(currency||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}` : `${currency} ${Number(n||0).toLocaleString('en-PK', { maximumFractionDigits: currencyExponent(currency) })}`;
  return (
    <div className={s.wrap}>
      <label htmlFor={`discount-${slug}`}>Discount code (code likhein)</label>
      <div className={s.row}>
        <input id={`discount-${slug}`} className={s.input} autoComplete="off"
          spellCheck={false} maxLength={260} placeholder="Apna discount / gift code likhein" value={value}
          aria-invalid={state === 'error'} aria-describedby={`discount-msg-${slug}`}
          onChange={e => { const v = e.target.value.toUpperCase(); onChange(v);
            if (applied && v.split(',').map(normalizeCode).filter(Boolean).join(',') !== (applied.applied?.filter(x => x.code).map(x => x.code).join(',') || applied.code)) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter' && !isImeKey(e)) { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking' || normalizeCode(value).length < 2}
          onClick={() => void apply(value)}>
          {state === 'checking' ? 'Check ho raha hai…' : applied ? 'Lag gaya ✓' : 'Lagayein'}
        </button>
      </div>
      <div id={`discount-msg-${slug}`} aria-live="polite">
        {applied && state !== 'error' ? (
          <div className={s.ticket} role="status">
            <b>{applied.code || applied.title || 'Discount'}</b>
            <span>{applied.label}</span>
            <span className={s.saving}>− {fmt(applied.discount + (applied.shippingDiscount || 0))}</span>
            {applied.code ? <button type="button" className={s.remove} aria-label={`Discount ${applied.code} hataein`}
              onClick={() => clear()}>×</button> : null}
          </div>
        ) : msg ? (
          <p className={`${s.msg} ${s.err}`} role="alert">{msg}</p>
        ) : (
          <p className={`${s.msg} ${s.hint}`}>Code hai to lagayein — order se pehle bachat nazar aa jayegi, paisay nahi katay.</p>
        )}
      </div>
    </div>
  );
}
export default DiscountApply;
