import '../home.css';
import '../home-mobile.css';
import { HomeNav } from '@/components/home-client';

/** Store segment loading shell: cream Storvia shell with wordmark and a
 * solid CTA from the first paint — never an empty white page while the
 * store lookup runs (unknown slugs resolve to the not-found shell). */
export default function StoreLoading() {
  return (
    <div className="sv-home" id="top" style={{ minHeight: '100vh', background: '#fffdf6' }}>
      <HomeNav user={false} base="/" />
      <section aria-busy="true" aria-label="Opening store">
        <div className="sv-wrap" style={{ textAlign: 'center' }}>
          <span className="sv-eyebrow"><i aria-hidden="true" />Storvia</span>
          <h1 style={{ fontSize: 'clamp(32px,6vw,50px)', margin: '14px 0 10px' }}>Opening store…</h1>
          <p className="sv-sub" style={{ margin: '0 auto' }}>One moment.</p>
          <div className="sv-ctas" style={{ justifyContent: 'center', marginTop: 28 }}>
            <a className="sv-btn" href="/signup">Create your store <span aria-hidden="true">→</span></a>
            <a className="sv-btn ghost" href="/">Storvia home</a>
          </div>
        </div>
      </section>
    </div>
  );
}
