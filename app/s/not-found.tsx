import type { Metadata } from 'next';
import Link from 'next/link';
import '../home.css';
import '../home-mobile.css';
import { HomeNav } from '@/components/home-client';
import { HomeFooter } from '@/components/home-footer';

/**
 * Unknown store slug (layout throws notFound() before any store chrome
 * can render, so this parent-segment boundary is the one that answers).
 * Homepage shell: Storvia wordmark nav + footer on cream/lime, all
 * server-rendered with no reveal/fade — never a bare or empty first
 * paint, and no links into a store that does not exist.
 */
export const metadata: Metadata = {
  title: 'Store not found',
  robots: { index: false, follow: false },
};

export default function StoreSlugNotFound() {
  return (
    <div className="sv-home" id="top">
      <HomeNav user={false} base="/" hideCta />
      <section aria-labelledby="store-nf-title">
        <div className="sv-wrap" style={{ textAlign: 'center' }}>
          <span className="sv-eyebrow"><i aria-hidden="true" />404</span>
          <h1 id="store-nf-title" style={{ fontSize: 'clamp(34px,6vw,54px)', margin: '14px 0 10px' }}>
            Store not found
          </h1>
          <p className="sv-sub" style={{ margin: '0 auto' }}>
            This store link may be old or mistyped. Check the spelling letter by letter — a similar-looking name is a different store, so do not order or pay there. Or start your own store on Storvia.
          </p>
          <div className="sv-ctas" style={{ justifyContent: 'center', marginTop: 28 }}>
            <Link className="sv-btn" href="/">Storvia home</Link>
            <Link className="sv-btn ghost" href="/signup">Create your store</Link>
          </div>
        </div>
      </section>
      <HomeFooter user={false} base="/" />
    </div>
  );
}
