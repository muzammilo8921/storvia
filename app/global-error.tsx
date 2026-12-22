'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Last-resort boundary: catches errors in the root layout itself.
 * Must render its own <html>/<body> and cannot rely on global CSS,
 * so everything here is self-contained inline styling. Only `react`
 * is imported — no app components/CSS — so it still works when the
 * rest of the app shell is broken. Mirrors components/error-page.tsx:
 * offline awareness (retry is pointless while disconnected), a
 * copyable error reference for support, visible keyboard focus,
 * hover lift, and reduced-motion support.
 */
const scopedCss = `
.sv-ge-card{animation:sv-ge-rise .55s cubic-bezier(.22,1,.36,1) both}
.sv-ge-btn{transition:transform .18s ease,box-shadow .18s ease,opacity .2s ease}
.sv-ge-btn:not(:disabled):hover{transform:translateY(-2px)}
.sv-ge-btn:not(:disabled):active{transform:translateY(0) scale(.98)}
.sv-ge-card a:focus-visible,.sv-ge-card button:focus-visible{outline:3px solid #65a30d;outline-offset:3px}
@keyframes sv-ge-rise{from{opacity:0;transform:translateY(18px) scale(.985)}to{opacity:1;transform:none}}
@media (max-width:480px){
  .sv-ge-card{padding:32px 20px 28px !important;border-radius:22px !important}
  .sv-ge-btn{min-height:48px}
}
@media (prefers-reduced-motion:reduce){
  .sv-ge-card{animation:none}
  .sv-ge-btn{transition:none}
  .sv-ge-btn:not(:disabled):hover{transform:none}
}
`;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Start optimistic (matches SSR markup, no hydration mismatch), then sync
  // to the real connection state and follow online/offline transitions.
  const [online, setOnline] = useState(true);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  async function copyDigest() {
    if (!error.digest) return;
    try {
      await navigator.clipboard.writeText(error.digest);
    } catch {
      return; // Clipboard unavailable: leave the code visible to copy by hand.
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <html lang="en">
      <body
        style={{
          margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center',
          padding: '32px 20px', boxSizing: 'border-box', color: '#1a2e05',
          fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          background:
            'radial-gradient(760px 420px at 15% 0%, #ecfccb 0%, transparent 55%), linear-gradient(160deg,#fffdf5,#f7fee7 55%,#ffffff)',
        }}
      >
        <style>{scopedCss}</style>
        <main
          role="alert"
          className="sv-ge-card"
          style={{
            width: '100%', maxWidth: 520, textAlign: 'center', boxSizing: 'border-box',
            background: 'rgba(255,255,255,.78)', border: '1px solid rgba(255,255,255,.9)',
            borderRadius: 28, boxShadow: '0 24px 60px rgba(63,98,18,.14)', padding: '44px 36px 36px',
          }}
        >
          <p style={{ margin: 0, fontWeight: 800, letterSpacing: '.22em', fontSize: 13, color: '#4d7c0f' }}>
            STORVIA · ERROR 500
          </p>
          <h1 style={{ margin: '12px 0 10px', fontSize: 34, lineHeight: 1.1 }}>Something went wrong</h1>
          <p style={{ margin: '0 auto', maxWidth: 420, color: '#3f6212', lineHeight: 1.6 }}>
            Storvia hit an unexpected error. Your account, store and orders are safe.
            Please try again in a moment.
          </p>
          {error.digest ? (
            <p style={{ margin: '16px auto 0', fontSize: 12, color: '#78716c', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
              <span>
                Reference: <code style={{ background: 'rgba(255,255,255,.8)', padding: '2px 8px', borderRadius: 999 }}>{error.digest}</code>
              </span>
              <button
                type="button"
                onClick={copyDigest}
                aria-live="polite"
                style={{
                  padding: '3px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                  fontSize: 12, fontWeight: 700, color: '#3f6212',
                  background: 'rgba(255,255,255,.85)', border: '1px solid #d9f99d',
                }}
              >
                {copied ? 'Copied ✓' : 'Copy'}
              </button>
            </p>
          ) : null}
          {!online ? (
            <p
              role="status"
              style={{
                margin: '20px auto 0', maxWidth: 440, padding: '10px 16px', borderRadius: 14,
                background: 'rgba(254,243,199,.85)', border: '1px solid #fde68a',
                color: '#92400e', fontSize: 14, fontWeight: 600, lineHeight: 1.5,
              }}
            >
              📴 You appear to be offline. Reconnect to the internet, then try again — nothing on your store is lost.
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 26 }}>
            <button
              type="button"
              className="sv-ge-btn"
              disabled={!online}
              onClick={() => reset()}
              style={{
                padding: '12px 24px', borderRadius: 999, border: 0,
                cursor: online ? 'pointer' : 'not-allowed', opacity: online ? 1 : 0.5,
                background: 'linear-gradient(145deg,#bef264,#84cc16)', color: '#1a2e05',
                fontWeight: 800, fontSize: 15, fontFamily: 'inherit',
                boxShadow: '0 10px 24px rgba(132,204,22,.4)',
              }}
            >
              Try again
            </button>
            <a
              href="/"
              className="sv-ge-btn"
              style={{
                display: 'inline-flex', alignItems: 'center', padding: '12px 24px', borderRadius: 999,
                background: '#1a2e05', color: '#ecfccb',
                fontWeight: 700, fontSize: 15, textDecoration: 'none',
              }}
            >
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
