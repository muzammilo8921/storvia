'use client';
// Confirmation proof link: the signed URL is the shopper's receipt when
// there is no email (COD). Let them copy/save it; warn not to share it.
import { useEffect, useRef, useState } from 'react';
export function ConfirmationActions({ orderNumber: rawNumber }: { orderNumber: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copySeq = useRef(0); // dec30-next75b: slow purana fail nayi kamyabi na dabaye
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // dec29-next71: a blank/corrupt order number rendered "Order number
  //  note kar lein" with nothing to note, and a second copy tap was
  // cleared early by the first tap's timer.
  const orderNumber = typeof rawNumber === 'string' ? rawNumber.trim().slice(0, 40) : '';
  async function copy() {
    const seq = ++copySeq.current;
    try {
      await navigator.clipboard.writeText(window.location.href);
      if (seq !== copySeq.current) return;
      setCopied(true); setCopyFailed(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { if (seq === copySeq.current) { setCopied(false); setCopyFailed(true); } }
  }
  return (
    <div className="sv-no-print" style={{ margin: '16px auto 0', maxWidth: 440, border: '1px dashed #cbd5b5', borderRadius: 14, padding: '12px 14px', textAlign: 'start' }}>
      <b>{orderNumber ? `Order number ${orderNumber} note kar lein` : 'Apna order number note kar lein'}</b>
      <p className="muted" style={{ margin: '6px 0', fontSize: 14 }}>
        Is page ka screenshot le lein ya link copy karke apne paas save kar lein — yehi aapki raseed hai,
        khaas taur par jab email nahi diya. Ye link kisi aur ko na bhejein; tracking ke liye
        order number + email ya mobile number hi kaafi hai.
      </p>
      <button type="button" className="btn secondary" style={{ minHeight: 52 }} onClick={copy}>
        {copied ? '✓ Link copy ho gaya' : 'Confirmation link copy karein'}
      </button>
      {copyFailed && <div role="alert" style={{ marginTop: 10 }}>
        <p style={{ margin: '0 0 6px', fontSize: 14, color: '#b45309', fontWeight: 600 }}>
          Copy nahi ho saka — neeche wala link dabaa kar rakhein (long-press) aur copy kar lein, ya is page ka screenshot le lein.{orderNumber ? <> Order number <b>{orderNumber}</b> note karna sab se zaroori hai.</> : ' Is page ka screenshot sab se zaroori hai.'}
        </p>
        <input className="input" readOnly value={typeof window !== 'undefined' ? window.location.href : ''}
          aria-label="Confirmation link" onFocus={(e) => e.target.select()}
          style={{ width: '100%', minHeight: 52, fontSize: 16 }} />
      </div>}
    </div>
  );
}
