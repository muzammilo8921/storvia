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
  title: 'Store nahi mili',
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
            Yeh store nahi mili
          </h1>
          <p className="sv-sub" style={{ margin: '0 auto' }}>
            Yeh store link purana hai ya ghalat likha gaya hai. Harf ba harf dobara check kar lein — milta-julta naam kisi aur ki store ho sakti hai, wahan order ya payment na karein. Link bhejne walay se sahi link maang lein.
          </p>
          <div className="sv-ctas" style={{ justifyContent: 'center', marginTop: 28 }}>
            <Link className="sv-btn" href="/" style={{minHeight:52}}>Storvia home par jayein</Link>
            <Link className="sv-btn ghost" href="/signup" style={{minHeight:52}}>Apni store banayein</Link>
          </div>
        </div>
      </section>
      <HomeFooter user={false} base="/" />
    </div>
  );
}
