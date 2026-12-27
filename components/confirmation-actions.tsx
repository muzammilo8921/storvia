'use client';
// Confirmation proof link: the signed URL is the shopper's receipt when
// there is no email (COD). Let them copy/save it; warn not to share it.
import { useState } from 'react';
export function ConfirmationActions({ orderNumber }: { orderNumber: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true); setCopyFailed(false); setTimeout(() => setCopied(false), 2000);
    } catch { setCopyFailed(true); }
  }
  return (
    <div style={{ margin: '16px auto 0', maxWidth: 440, border: '1px dashed #cbd5b5', borderRadius: 14, padding: '12px 14px', textAlign: 'start' }}>
      <b>Order number {orderNumber} note kar lein</b>
      <p className="muted" style={{ margin: '6px 0', fontSize: 14 }}>
        Is page ka screenshot le lein ya link copy karke apne paas save kar lein — yehi aapki raseed hai,
        khaas taur par jab email nahi diya. Ye link kisi aur ko na bhejein; tracking ke liye
        order number + email ya mobile number hi kaafi hai.
      </p>
      <button type="button" className="btn secondary small" style={{ minHeight: 48 }} onClick={copy}>
        {copied ? '✓ Link copy ho gaya' : 'Confirmation link copy karein'}
      </button>
      {copyFailed && <div role="alert" style={{ marginTop: 10 }}>
        <p style={{ margin: '0 0 6px', fontSize: 14, color: '#b45309', fontWeight: 600 }}>
          Copy nahi ho saka — neeche wala link dabaa kar rakhein (long-press) aur copy kar lein, ya is page ka screenshot le lein. Order number <b>{orderNumber}</b> note karna sab se zaroori hai.
        </p>
        <input className="input" readOnly value={typeof window !== 'undefined' ? window.location.href : ''}
          aria-label="Confirmation link" onFocus={(e) => e.target.select()}
          style={{ width: '100%', minHeight: 48, fontSize: 13 }} />
      </div>}
    </div>
  );
}
