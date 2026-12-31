import type { Metadata } from 'next';
import Link from 'next/link';
import './home.css';
import './home-mobile.css';
import { HomeNav } from '@/components/home-client';
import { HomeFooter } from '@/components/home-footer';

export const metadata: Metadata = {
  // No "Storvia" suffix: the root layout template appends "· Storvia".
  title: 'Page not found',
  description: 'The page you are looking for does not exist on Storvia.',
  robots: { index: false, follow: false },
};

// Unknown URL gets the homepage shell: Storvia wordmark nav, footer
// (incl. Refund), and a Create CTA — never a bare/empty first paint.
export default function NotFound() {
  return (
    <div className="sv-home" id="top">
      <HomeNav user={false} base="/" />
      <main><section aria-labelledby="nf-title">
        <div className="sv-wrap" style={{ textAlign: 'center' }}>
          <span className="sv-eyebrow"><i aria-hidden="true" />404</span>
          <h1 id="nf-title" style={{ fontSize: 'clamp(34px,6vw,54px)', margin: '14px 0 10px' }}>
            Page not found
          </h1>
          <p className="sv-sub" style={{ margin: '0 auto' }}>
            That link doesn’t exist — check the address.
          </p>
          <div className="sv-ctas" style={{ justifyContent: 'center', marginTop: 28 }}>
            <Link className="sv-btn" href="/">Back to home</Link>
          </div>
          {/* dec27-silent4: a mistyped link should not dead-end at home
              only — the pages visitors usually wanted, one tap each. */}
          <nav aria-label="Popular pages" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 18 }}>
            {[['Pricing', '/#pricing'], ['Themes', '/#themes'], ['FAQ', '/faq'], ['Support', '/support']].map(([label, href]) => (
              <Link key={href} className="sv-btn ghost" href={href}
                style={{ minHeight: 44, padding: '10px 20px' }}>{label}</Link>
            ))}
          </nav>
        </div>
      </section></main>
      <HomeFooter user={false} base="/" />
    </div>
  );
}
