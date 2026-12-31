'use client';
// dec30-next108: bank transfer par shopper ko IBAN / account number,
// rakam aur order-number reference bank app mein HAATH se type karna
// padta tha — 24-hindson ka IBAN ghalat type ho to paisay galat jagah
// ya transfer fail. Copy button har cheez alag deta hai; rakam saadi
// (24250 — "Rs 24,250" bank app paste par aksar reject hota hai).
// Checkout par sirf details copy hoti hain: wahan kul rakam code/qty
// se badal sakti hai, purani copy ki hui rakam stale ho jayegi.
// Confirmation par rakam refund ke baad wali due hai, kul nahi.
import { useEffect, useRef, useState } from 'react';
import { currencyExponent } from '@/lib/markets'; // dec30-next75b KWD/BHD 3-decimal rakam 1.23 copy ho jati thi

type Item = { key: string; label: string; doneLabel: string; value: string; multi?: boolean };

export function BankCopy({ details, amount, currency, orderNumber }: {
  details?: string; amount?: number; currency?: string; orderNumber?: string;
}) {
  const [done, setDone] = useState('');
  const [failed, setFailed] = useState<Item | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copySeq = useRef(0); // dec30-next75b: purana slow copy naye ka natija na dabaye
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // dec30-next75b: rakam/details badal jayein to purana done/failed box
  // purani rakam copy karne ko kehta rehta tha.
  useEffect(() => { copySeq.current++; setDone(''); setFailed(null); }, [details, amount, currency, orderNumber]);

  const cleanDetails = typeof details === 'string' ? details.trim().slice(0, 1000) : '';
  const cleanOrder = typeof orderNumber === 'string' ? orderNumber.trim().slice(0, 40) : '';
  const amt = Number(amount);
  // dec30-next75b: har currency 2-decimal nahi hoti — KWD 1.234 ka
  // copy 1.23 ban jata tha (kam transfer), USD 0.004 ka copy 0.
  // Exponent ke hisaab se saadi rakam; round hokar 0 bane to button hi nahi.
  const exp = currencyExponent(typeof currency === 'string' && currency.trim() ? currency.trim() : 'Rs');
  const rounded = Number.isFinite(amt) && amt > 0 ? Number(amt.toFixed(exp)) : 0;
  const plainAmount = rounded > 0
    ? (exp > 0 ? rounded.toFixed(exp).replace(/\.?0+$/, '') : String(rounded)) : ''; // JPY 1500 ka 15 na bane

  const items: Item[] = [
    ...(cleanDetails ? [{ key: 'details', label: 'Account details copy karein', doneLabel: '✓ Details copy ho gayi', value: cleanDetails, multi: true }] : []),
    ...(plainAmount ? [{ key: 'amount', label: `Rakam copy karein (${plainAmount})`, doneLabel: '✓ Rakam copy ho gayi', value: plainAmount }] : []),
    ...(cleanOrder ? [{ key: 'ref', label: `Reference copy karein (${cleanOrder})`, doneLabel: '✓ Reference copy ho gaya', value: cleanOrder }] : []),
  ];
  if (!items.length) return null;

  async function copy(item: Item) {
    const seq = ++copySeq.current;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(item.value);
      else {
        // WhatsApp/Facebook in-app browser: clipboard API aksar nahi hoti.
        const ta = document.createElement('textarea');
        ta.value = item.value; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy'); ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      if (seq !== copySeq.current) return;
      setFailed(null); setDone(item.key);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(''), 2200);
    } catch { if (seq === copySeq.current) { setDone(''); setFailed(item); } }
  }

  return (
    <span style={{ display: 'block', marginTop: 10, whiteSpace: 'normal' }}>
      <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {items.map(item => (
          <button key={item.key} type="button" className="btn secondary small"
            style={{ minHeight: 52 }} aria-live="polite" onClick={() => copy(item)}>
            {done === item.key ? item.doneLabel : item.label}
          </button>
        ))}
      </span>
      {failed && (
        <span role="alert" style={{ display: 'block', marginTop: 10 }}>
          <span style={{ display: 'block', fontSize: 14, color: '#b45309', fontWeight: 600, marginBottom: 6 }}>
            Copy nahi ho saka — paisay nahi katay. Neeche wali cheez par long-press karke copy kar lein, phir bank app mein paste karein.
          </span>
          {failed.multi
            ? <textarea readOnly rows={3} value={failed.value} aria-label="Account details — long-press karke copy karein"
                onFocus={e => e.currentTarget.select()}
                style={{ width: '100%', minHeight: 52, fontSize: 16, padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(17,24,39,.18)', background: '#fff', color: '#111827' }} />
            : <input readOnly value={failed.value} aria-label={`${failed.label} — long-press karke copy karein`}
                onFocus={e => e.currentTarget.select()}
                style={{ width: '100%', minHeight: 52, fontSize: 16, padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(17,24,39,.18)', background: '#fff', color: '#111827' }} />}
        </span>
      )}
    </span>
  );
}
