import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';

// buildMetadata adds canonical + OG/Twitter; title omits the brand —
// the root layout template appends '· Storvia'.
export const metadata = buildMetadata({
  title: 'Accessibility',
  description: 'How Storvia supports keyboard, screen-reader, Urdu right-to-left and reduced-motion access, and how to report a barrier.',
  path: '/accessibility',
});

/* Accessibility statement (parity 24-C14). Honest scope: platform chrome
   aims at WCAG 2.2 AA; seller-entered content (product photos, theme
   colours, page text) is the seller's, with checker + warnings in
   Settings → Languages and the theme editor. */
export default function Page() {
  return <main className="container" style={{ maxWidth: 820, paddingTop: 48, paddingBottom: 64 }}>
    <h1>Accessibility</h1>
    <p>Storvia aims to meet <b>WCAG 2.2 AA</b> for the platform itself — storefront,
      checkout, dashboard and owner panel — on phone and desktop, in English and
      <span lang="ur"> اردو</span> (right-to-left).</p>
    <h2>Built in</h2>
    <ul>
      <li>Skip-to-content link, landmarks, and a visible keyboard focus ring on every control.</li>
      <li>Full keyboard operation: menus, dropdowns, dialogs (Escape closes, focus returns), cart and checkout.</li>
      <li>Labelled forms with text errors (never colour alone), autocomplete for name, email, phone and address, and one-time-code autofill.</li>
      <li>Touch targets at least 24px, usually 40px+; no zoom lock — pages reflow at 200%.</li>
      <li>Reduced-motion and forced-colours (Windows High Contrast) support; glass surfaces go solid when reduced transparency is requested.</li>
      <li>Urdu storefront and checkout with mirrored layout; prices, phone numbers and order numbers stay readable left-to-right.</li>
      <li>Theme colour checker for sellers (Settings → Languages) against the 4.5:1 text contrast minimum.</li>
    </ul>
    <h2>Known limits</h2>
    <ul>
      <li>Product photos and page content are added by each seller; alt text depends on what they write. Product images fall back to the product title.</li>
      <li>Seller-chosen theme colours can still fail contrast — the checker warns, but the seller decides.</li>
      <li>Third-party payment and courier pages follow their own accessibility.</li>
    </ul>
    <h2>Report a barrier</h2>
    <p>Tell us the page and what blocked you via <Link href="/support">Support</Link> and
      we will fix the platform side or help the seller fix their content.</p>
    <p><Link href="/">← Storvia home</Link></p>
  </main>;
}
