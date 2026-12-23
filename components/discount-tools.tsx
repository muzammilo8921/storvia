'use client';
// DiscountTools — generate a code + copy shareable auto-apply links.
// Glass/minimal: reuses the dashboard .card/.btn glass styles, no new CSS.
import { useState } from 'react';

function randomCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return 'SAVE-' + [...buf].map(b => alphabet[b % alphabet.length]).join('');
}

export function DiscountTools({ slug, codes }: { slug: string; codes: string[] }) {
  const [generated, setGenerated] = useState('');
  const [copied, setCopied] = useState('');
  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1600); } catch { /* clipboard blocked */ }
  };
  const shareUrl = (code: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/s/${slug}/discount/${encodeURIComponent(code)}`;
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <b>Generate code</b>
        <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {generated && <code className="pill">{generated}</code>}
          <button type="button" className="btn secondary small" onClick={() => setGenerated(randomCode())}>Generate</button>
          {generated && (
            <button type="button" className="btn secondary small" onClick={() => copy(generated, 'gen')}>
              {copied === 'gen' ? 'Copied ✓' : 'Copy'}
            </button>
          )}
        </span>
      </div>
      {codes.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={{ margin: '0 0 8px' }}>Share link — code applies itself at checkout</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {codes.map(code => (
              <button key={code} type="button" className="btn secondary small" onClick={() => copy(shareUrl(code), code)}>
                {copied === code ? 'Copied ✓' : `Copy ${code} link`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
export default DiscountTools;
