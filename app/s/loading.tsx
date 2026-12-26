import '../home.css';
import '../home-mobile.css';
import { HomeNav } from '@/components/home-client';
import { Skeleton } from '@/components/loading';

/** Store segment loading shell: cream Storvia shell with wordmark and a
 * storefront skeleton from the first paint — never an empty white page
 * while the store lookup runs (unknown slugs resolve to the not-found
 * shell). Nav CTA hidden: the one solid CTA below is the only ask. */
const skel = { background: '#eef3d8' } as const;
export default function StoreLoading() {
  return (
    <div className="sv-home" id="top" style={{ minHeight: '100vh', background: '#fffdf6' }}>
      <HomeNav user={false} base="/" hideCta />
      <section aria-busy="true" aria-label="Opening store">
        <div className="sv-wrap" style={{ textAlign: 'center' }}>
          <span className="sv-eyebrow"><i aria-hidden="true" />Storvia</span>
          <h1 style={{ fontSize: 'clamp(32px,6vw,50px)', margin: '14px 0 10px' }}>Opening store…</h1>
          <p className="sv-sub" style={{ margin: '0 auto' }}>One moment.</p>
          <div aria-hidden="true" style={{ maxWidth: 860, margin: '34px auto 0', display: 'grid', gap: 16 }}>
            <Skeleton height={180} radius={26} style={skel} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 16 }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ display: 'grid', gap: 10 }}>
                  <Skeleton height={120} radius={20} style={skel} />
                  <Skeleton height={14} width="70%" style={{ ...skel, margin: '0 auto' }} />
                  <Skeleton height={14} width="45%" style={{ ...skel, margin: '0 auto' }} />
                </div>
              ))}
            </div>
          </div>
          <div className="sv-ctas" style={{ justifyContent: 'center', marginTop: 32 }}>
            <a className="sv-btn" href="/signup">Create your store <span aria-hidden="true">→</span></a>
            <a className="sv-btn ghost" href="/">Storvia home</a>
          </div>
        </div>
      </section>
    </div>
  );
}
