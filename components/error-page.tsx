'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Shared light-glass error surface for Storvia (404 / 500 / segment errors).
 * Inline styles only, so it renders correctly even if global CSS fails and
 * never collides with concurrent theme/panel work. Light warm background,
 * frosted white glass card, lime accent, dark text (per owner instruction).
 */
/**
 * Scoped styles rendered with the component (not globals.css) so hover,
 * focus and entrance motion still work if global CSS fails to load.
 * All motion is disabled under prefers-reduced-motion.
 */
const scopedCss = `
.sv-err-card{animation:sv-err-rise .55s cubic-bezier(.22,1,.36,1) both}
.sv-err-icon{animation:sv-err-float 3.2s ease-in-out infinite}
.sv-err-btn,.sv-err-card button{transition:transform .18s ease,box-shadow .18s ease,background .18s ease;min-height:52px}
.sv-err-btn:hover,.sv-err-card button:hover{transform:translateY(-2px)}
.sv-err-btn:active,.sv-err-card button:active{transform:translateY(0) scale(.98)}
.sv-err-link{transition:color .18s ease;display:inline-flex;align-items:center;min-height:45px;padding:0 4px}
.sv-err-link:hover{color:#3f6212;text-decoration:underline}
.sv-err-card a:focus-visible,.sv-err-card button:focus-visible{outline:3px solid #65a30d;outline-offset:3px}
@keyframes sv-err-rise{from{opacity:0;transform:translateY(18px) scale(.985)}to{opacity:1;transform:none}}
@keyframes sv-err-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@media (max-width:480px){
  .sv-err-card{padding:32px 20px 28px !important;border-radius:22px !important}
  .sv-err-btn,.sv-err-card button{min-height:48px;justify-content:center}
}
@media (prefers-reduced-motion:reduce){
  .sv-err-card,.sv-err-icon{animation:none}
  .sv-err-btn,.sv-err-card button,.sv-err-link{transition:none}
  .sv-err-btn:hover,.sv-err-card button:hover{transform:none}
}
`;

export default function ErrorPage({
  code,
  title,
  message,
  digest,
  compact = false,
  children,
  homeHref = '/',
  homeLabel = 'Back to home',
  secondaryHref = '/faq',
  secondaryLabel = 'Help & FAQ',
  showPlatformLinks = true,
  roman = false,
}: {
  code: string;
  title: string;
  message: string;
  digest?: string;
  compact?: boolean;
  children?: ReactNode;
  /** Storefront shoppers must land back in THEIR store, not on the
   * Storvia platform home / seller dashboard / signup. */
  homeHref?: string;
  homeLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  showPlatformLinks?: boolean;
  roman?: boolean;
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
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
    } catch {
      return; // Clipboard unavailable (permissions/insecure context): leave the code visible to copy by hand.
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main
      style={{
        minHeight: compact ? '60vh' : '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '32px 20px 96px',
        background:
          'radial-gradient(760px 420px at 15% 0%, #ecfccb 0%, transparent 55%), radial-gradient(700px 460px at 90% 10%, #fef3c7 0%, transparent 55%), linear-gradient(160deg, #fffdf5 0%, #f7fee7 55%, #ffffff 100%)',
        color: '#1a2e05',
        fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <style>{scopedCss}</style>
      <section
        role="alert"
        className="sv-err-card"
        style={{
          width: '100%',
          maxWidth: 560,
          textAlign: 'center',
          background: 'rgba(255,255,255,.72)',
          backdropFilter: 'blur(18px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(18px) saturate(1.4)',
          border: '1px solid rgba(255,255,255,.9)',
          borderRadius: 28,
          boxShadow: '0 24px 60px rgba(63,98,18,.14), inset 0 1px 0 #fff',
          padding: '44px 36px 36px',
        }}
      >
        <div
          aria-hidden
          className="sv-err-icon"
          style={{
            width: 72, height: 72, margin: '0 auto 18px', borderRadius: 22,
            display: 'grid', placeItems: 'center', fontSize: 32,
            background: 'linear-gradient(145deg,#d9f99d,#a3e635)',
            boxShadow: '0 12px 28px rgba(132,204,22,.35), inset 0 1px 0 rgba(255,255,255,.8)',
          }}
        >
          {code === '404' ? '🧭' : '⚠️'}
        </div>
        <p style={{ margin: 0, fontWeight: 800, letterSpacing: '.22em', fontSize: 13, color: '#4d7c0f' }}>
          {roman ? `Masla ${code}` : `ERROR ${code}`}
        </p>
        <h1 style={{ margin: '10px 0 10px', fontSize: 'clamp(28px,5vw,40px)', lineHeight: 1.1, letterSpacing: '-.02em' }}>
          {title}
        </h1>
        <p style={{ margin: '0 auto', maxWidth: 440, color: '#3f6212', fontSize: 16, lineHeight: 1.6 }}>
          {message}
        </p>
        {digest ? (
          <p style={{ margin: '16px auto 0', fontSize: 12, color: '#78716c', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
            <span>
              {roman ? 'Hawala number:' : 'Reference:'} <code style={{ background: 'rgba(255,255,255,.8)', padding: '2px 8px', borderRadius: 999 }}>{digest}</code>
            </span>
            <button
              type="button"
              onClick={copyDigest}
              aria-live="polite"
              style={{
                padding: '3px 12px', minHeight: 45, borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 12, fontWeight: 700, color: '#3f6212',
                background: 'rgba(255,255,255,.85)', border: '1px solid #d9f99d',
              }}
            >
              {copied ? (roman ? 'Copy ho gaya ✓' : 'Copied ✓') : (roman ? 'Copy karein' : 'Copy')}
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
            📴 {roman ? 'Lagta hai internet band hai. Internet chala kar dobara koshish karein — aapka kuch bhi zaya nahi hua.' : 'You appear to be offline. Reconnect to the internet, then try again — nothing on your store is lost.'}
          </p>
        ) : null}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 28 }}>
          {children ? (
            // Retry is pointless while offline (it just re-fails silently):
            // dim it and take it out of tab/click order until reconnected.
            <span
              inert={!online}
              style={{ display: 'inline-flex', opacity: online ? 1 : 0.5, transition: 'opacity .2s ease' }}
            >
              {children}
            </span>
          ) : null}
          <Link
            href={homeHref}
            className="sv-err-btn"
            style={{
              display: 'inline-flex', alignItems: 'center', padding: '12px 22px', borderRadius: 999,
              background: '#1a2e05', color: '#ecfccb', fontWeight: 700, fontSize: 15, textDecoration: 'none',
              boxShadow: '0 10px 24px rgba(26,46,5,.25)',
            }}
          >
            {homeLabel}
          </Link>
          {/* /support requires login (redirects anonymous visitors), so the
              public error surface links to the public FAQ instead. */}
          <Link
            href={secondaryHref}
            className="sv-err-btn"
            style={{
              display: 'inline-flex', alignItems: 'center', padding: '12px 22px', borderRadius: 999,
              background: 'rgba(255,255,255,.85)', color: '#1a2e05', fontWeight: 700, fontSize: 15,
              textDecoration: 'none', border: '1px solid #d9f99d',
            }}
          >
            {secondaryLabel}
          </Link>
        </div>
        {showPlatformLinks ? <p style={{ margin: '22px 0 0', fontSize: 13, color: '#78716c' }}>
          <Link href="/dashboard" className="sv-err-link" style={{ color: '#4d7c0f', fontWeight: 600 }}>Go to your dashboard</Link>
          {' · '}
          <Link href="/signup" className="sv-err-link" style={{ color: '#4d7c0f', fontWeight: 600 }}>Create a store</Link>
        </p> : null}
      </section>
    </main>
  );
}

export const retryButtonStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: '12px 22px', borderRadius: 999,
  background: 'linear-gradient(145deg,#bef264,#84cc16)', color: '#1a2e05', fontWeight: 800,
  fontSize: 15, border: 0, cursor: 'pointer', boxShadow: '0 10px 24px rgba(132,204,22,.4)',
  fontFamily: 'inherit',
};
