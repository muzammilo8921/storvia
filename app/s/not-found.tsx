import type { Metadata } from 'next';
import Link from 'next/link';

/**
 * Invalid store slug (layout throws notFound() before any store chrome
 * can render, so this parent-segment boundary is the one that answers).
 * Server-rendered, minimal, no search/shop links into a store that does
 * not exist — a clean 404, never a stuck loading shell.
 */
export const metadata: Metadata = {
  title: 'Store not found',
  robots: { index: false, follow: false },
};

export default function StoreSlugNotFound() {
  return (
    <main style={{ width: '100%', maxWidth: 640, margin: '0 auto', padding: '72px 16px', textAlign: 'center' }}>
      <p className="muted" style={{ fontSize: 14, letterSpacing: 2, margin: 0 }}>404</p>
      <h1>Store not found</h1>
      <p className="muted">This store link may be old or mistyped. Check the address, or start your own store on Storvia.</p>
      <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link className="btn" href="/signup" style={{ minHeight: 48, padding: '12px 22px', justifyContent: 'center' }}>Create your store</Link>
        <Link className="btn secondary" href="/" style={{ minHeight: 48, padding: '12px 22px', justifyContent: 'center' }}>Storvia home</Link>
      </div>
    </main>
  );
}
