import '../auth-glass.css';
import Link from 'next/link';
import { Logo } from '@/components/ui';
import { buildMetadata } from '@/lib/seo';

// buildMetadata adds canonical + OG/Twitter; title omits the brand —
// the root layout template appends '· Storvia'.
export const metadata = buildMetadata({
  title: 'Accessibility',
  description: 'Effective 26 December 2026. How Storvia supports keyboard, screen-reader, Urdu right-to-left and reduced-motion access, and how to report a barrier.',
  path: '/accessibility',
});

/* Accessibility statement (parity 24-C14). Honest scope: platform chrome
   aims at WCAG 2.2 AA; seller-entered content (product photos, theme
   colours, page text) is the seller's, with checker + warnings in
   Settings → Languages and the theme editor. */
export default function Page() {
  // Same shell as Privacy/Terms/Refund: header + legal footer, so a
  // visitor is never stranded on a bare page (mobile included).
  return <div className="auth-glass inner-shell">
   <header className="inner-header"><div className="inner-container inner-header-in"><Logo/>
    <div className="row">
     <Link className="btn secondary small" href="/login">Login</Link>
     <Link className="btn small" href="/signup">Start free month</Link>
    </div></div></header>
   <main className="inner-container inner-main">
    <section className="inner-panel legal-body" style={{ maxWidth: 820, margin: '0 auto' }}>
    <h1 className="inner-title">Accessibility</h1>
    <p className="inner-sub">Access for every seller and shopper. Effective <time dateTime="2026-12-26">26 December 2026</time>.</p>
    <p>Storvia aims to meet <b>WCAG 2.2 AA</b> for the platform itself — storefront,
      checkout, dashboard and owner panel — on phone and desktop, in English and
      <span lang="ur"> اردو</span> (right-to-left).</p>
    <h2>Built in</h2>
    <ul style={{ paddingLeft: 20, lineHeight: 1.7, margin: '8px 0 0' }}>
      <li>Skip-to-content link, landmarks, and a visible keyboard focus ring on every control.</li>
      <li>Full keyboard operation: menus, dropdowns, dialogs (Escape closes, focus returns), cart and checkout.</li>
      <li>Labelled forms with text errors (never colour alone), autocomplete for name, email, phone and address, and one-time-code autofill.</li>
      <li>44px touch targets on public pages; no zoom lock — pages reflow at 200%.</li>
      <li>Reduced-motion and forced-colours (Windows High Contrast) support; glass surfaces go solid when reduced transparency is requested.</li>
      <li>Urdu storefront and checkout with mirrored layout; prices, phone numbers and order numbers stay readable left-to-right.</li>
      <li>Theme colour checker for sellers (Settings → Languages) against the 4.5:1 text contrast minimum.</li>
    </ul>
    <h2>Known limits</h2>
    <ul style={{ paddingLeft: 20, lineHeight: 1.7, margin: '8px 0 0' }}>
      <li>Product photos and page content are added by each seller; alt text depends on what they write. Product images fall back to the product title.</li>
      <li>Seller-chosen theme colours can still fail contrast — the checker warns, but the seller decides.</li>
      <li>Third-party payment and courier pages follow their own accessibility.</li>
    </ul>
    <h2>Report a barrier</h2>
    <p>Tell us the page and what blocked you via <Link href="/support">Support</Link> and
      we will fix the platform side or help the seller fix their content.</p>
    </section>
    <p className="inner-foot"><Link href="/terms">Terms</Link>{' '}<Link href="/privacy">Privacy</Link>{' '}<Link href="/refund">Refund</Link>{' '}<Link href="/support">Support</Link>{' '}<Link href="/accessibility" aria-current="page">Accessibility</Link></p>
   </main>
  </div>;
}
