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
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import {isImeKey} from '@/lib/shopper-enter'; // dec30-next97 IME Enter par aadha code check na ho
import {cleanCodePaste,overLongCode,CODE_MAX} from '@/lib/shopper-paste'; // dec31-next144 lamba code spelling ilzaam // dec31-next118: unified box Urdu digits / paste nishan saaf karta tha, balance page nahi — sahi code spelling ghalat lagta tha
import {latinDigits} from '@/lib/shopper-digits';
// normalizeGiftCode inlined (same logic as lib/gift-cards) — that lib pulls node:crypto, unusable in client bundle
const normalizeGiftCode = (c: unknown) => cleanCodePaste(c);
import s from './gift-card-apply.module.css';

export type AppliedGiftCard = {
  code: string; balance: number; applied: number;
  remainingBalance: number; expiresAt: string | null; message: string;
  cards?: { code: string; balance: number; applied: number; remainingBalance: number; expiresAt?: string | null }[];
  truncated?: number;
};

export function GiftCardApply({ slug: rawSlug, currency: rawCurrency, totalDue: rawTotalDue, value: rawValue, onChange, onApplied }: {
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
  const slug=typeof rawSlug==='string'?rawSlug:'';
  const currency=typeof rawCurrency==='string'&&rawCurrency.trim()?rawCurrency.trim():'Rs'; // dec30-next81 object currency
  const totalDue=typeof rawTotalDue==='number'&&Number.isFinite(rawTotalDue)?rawTotalDue:undefined;
  const value=typeof rawValue==='string'?rawValue:'';
  const seq = useRef(0); // stale-response guard (fast typing / total changes)
  const balanceOnlyEarly = totalDue == null;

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
    // dec31-next120: button khaali/1-2 harf par khamosh disabled tha —
    // tap par kuch nahi hota tha, wajah bhi nahi. Ab button tappable
    // hai, wajah Roman mein naam ke sath, koi POST nahi jata.
    if (code.length < 3) { setState('error');
      setMsg(!code ? 'Gift card ka code khaali hai — pehle code likhein, phir Balance dekhein dabayein. Sirf check karne se paisay nahi katte.'
        : `Code sirf ${code.length} harf ka likha hai ("${code}") — poora gift card code likhein, phir Balance dekhein dabayein. Sirf check karne se paisay nahi katte.`);
      document.getElementById(`giftcard-${slug}`)?.focus(); return; }
    // dec31-next144: 50 harf se lamba gift code POST par zod 400
    // kha kar spelling ka ilzaam deta tha — naam se rokein, POST nahi.
    const tooLong = overLongCode(allCodes);
    if (tooLong) { setState('error');
      setMsg(`"${tooLong.slice(0, 24)}…" wala code ${tooLong.length} harf ka hai — code ki had ${CODE_MAX} harf hai, itna lamba code check nahi hoga, spelling ka masla nahi hai. Sirf asal gift card code rakhein (saath ki tafseel hata dein). Balance check nahi hua, paisay nahi katay.`);
      document.getElementById(`giftcard-${slug}`)?.focus(); return; }
    const my = ++seq.current;
    setState('checking'); setMsg('');
    try {
      const r = await shopperFetch(`/api/s/${encodeURIComponent(slug)}/gift-card`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(totalDue == null ? { code, codes } : { code, codes, total: Math.max(0, totalDue) }),
      });
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer check/clear superseded this one
      // dec29-next74: corrupt echo (code object / negative balance)
      // page girata ya "Rs -500 balance" dikhata tha — tay-nahi sach.
      const saneAmt=(v:any)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
      const saneExpiry=(v:any)=>v==null||(typeof v==='string'&&Number.isFinite(new Date(v).getTime())&&new Date(v).getFullYear()<=2100);
      const cardsOk=d.cards==null||(Array.isArray(d.cards)&&d.cards.every((c:any)=>c&&typeof c.code==='string'&&saneAmt(c.balance)&&saneAmt(c.applied)&&saneAmt(c.remainingBalance)&&saneExpiry(c.expiresAt)));
      const expiredEcho=[d.expiresAt,...(Array.isArray(d.cards)?d.cards.map((c:any)=>c?.expiresAt):[])].some((v:any)=>typeof v==='string'&&Number.isFinite(new Date(v).getTime())&&new Date(v).getTime()<Date.now());
      const sumsOk=!Array.isArray(d.cards)||!d.cards.length||(Math.abs(d.cards.reduce((a:number,c:any)=>a+(saneAmt(c?.balance)?c.balance:0),0)-d.balance)<0.01&&Math.abs(d.balance-d.applied-d.remainingBalance)<0.01); // dec30-next78 kul jhoot
      if (r.ok && d.ok===true && typeof d.code==='string' /* dec30-next81: ok:'false' balance chip jhoot tha */ && saneAmt(d.balance) && saneAmt(d.applied) && saneAmt(d.remainingBalance) && d.applied<=d.balance+0.001 && saneExpiry(d.expiresAt) && cardsOk && sumsOk && !expiredEcho && (balanceOnlyEarly||d.applied>0)) {
        const a: AppliedGiftCard = { code: d.code, balance: d.balance, applied: d.applied,
          remainingBalance: d.remainingBalance, expiresAt: d.expiresAt ?? null, message: typeof d.message==='string'?d.message:'', cards: d.cards || [], truncated };
        setApplied(a); setState('applied'); onChange(codes.join(',')); onApplied?.(a);
      } else {
        setApplied(null); setState('error'); onApplied?.(null);
        // Server errors are English; map the known ones, never show raw.
        const raw = String(d.error || '');
        // dec29-next60: expired/empty/inactive uniform hai (oracle
        // band) — spelling akeli wajah kehna jhoot tha; store band /
        // store masla alag naam se.
        setMsg(r.ok&&expiredEcho ? 'Is gift card ki muddat khatam ho gayi hai — ye code ab nahi chalega, paisay nahi katay. Doosra code hai to wo likhein, warna baghair gift card ke order kar dein.'
          : r.ok&&!balanceOnlyEarly&&saneAmt(d.applied)&&d.applied<=0 ? 'Is gift card mein is order ke liye balance nahi hai — code nahi laga, paisay nahi katay. Doosra code hai to wo likhein, warna baghair gift card ke order kar dein.'
          : r.ok ? 'Balance check tay nahi hua — store se sahi jawab nahi aaya. Thodi dair baad phir dekhein, paisay nahi katay.'
          : r.status===404 ? 'Store abhi band hai — balance check nahi ho saka, code ka masla nahi hai.'
          : r.status>=500 ? 'Store ki taraf se masla hai — balance abhi check nahi ho saka. Thodi dair baad phir dekhein.'
          : /too many/i.test(raw) ? 'Bohat zyada koshish ho gayi — kuch dair baad phir dekhein.'
          : /not accepted/i.test(raw) ? 'Is store par gift card nahi chalta.'
          : 'Ye code nahi chala — spelling check karke dobara likhein, ya code ki muddat / balance khatam ho sakta hai.');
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
    const due = Math.max(0, Math.round(totalDue * 10 ** currencyExponent(currency)) / 10 ** currencyExponent(currency)); // dec29-next57 KWD exponent
    const nextApplied = Math.min(applied.balance, due);
    if (nextApplied === applied.applied) return;
    const next = { ...applied, applied: nextApplied,
      remainingBalance: Math.round((applied.balance - nextApplied) * 10 ** currencyExponent(currency)) / 10 ** currencyExponent(currency) };
    setApplied(next); onApplied?.(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalDue, appliedBalance]);

  const fmt = (n: number) => /^(rs|pkr)$/i.test(String(currency||'').trim()) ? `Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}` : `${currency} ${Number(n||0).toLocaleString('en-PK', { maximumFractionDigits: currencyExponent(currency) })}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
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
        <input id={`giftcard-${slug}`} name="gift-card-code" className={s.input} placeholder="GIFT-XXXX-XXXX-XXXX (zyada hon to comma lagayein)" autoComplete="off" autoCapitalize="characters" autoCorrect="off"
          spellCheck={false} enterKeyHint="done" maxLength={520} value={value}
          aria-invalid={state === 'error'} aria-describedby={`giftcard-msg-${slug}`}
          onChange={e => { const v = latinDigits(e.target.value).toUpperCase(); onChange(v);
            // dec29-next74: check ke dauran edit — purana jawab naye
            // code ko overwrite karke purana balance dikha deta tha.
            if (state === 'checking') { seq.current++; setState('idle'); setMsg('Code badal gaya hai — naye code par phir check karein. Paisay nahi katay.'); }
            else if (applied && v.split(',').map(normalizeGiftCode).filter(Boolean).join(',') !== (applied.cards?.map(c => c.code).join(',') || applied.code)) clear(v); else if (state === 'error') { setState('idle'); setMsg(''); } }}
          onKeyDown={e => { if (e.key === 'Enter' && !isImeKey(e)) { e.preventDefault(); void apply(value); } }} />
        <button type="button" className={s.apply} disabled={state === 'checking'} aria-disabled={normalizeGiftCode(value).length < 3}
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
