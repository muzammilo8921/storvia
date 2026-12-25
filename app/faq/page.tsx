import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { Logo } from '@/components/ui';
import { FaqSection } from '@/components/faq-section';
import { faqJsonLd } from '@/lib/faq';
import { safeJsonLd } from '@/lib/sanitize';

// Static marketing page: no auth/DB before first paint.
export const revalidate = 3600;
// buildMetadata adds canonical + OG/Twitter (previously missing, unlike
// docs/blog); title omits the brand — root template appends '· Storvia'.
export const metadata = buildMetadata({
  title: 'FAQ',
  description: 'Answers about creating a store on Storvia: free first month, plans and billing, themes, payments, discounts, staff, domains and support.',
  path: '/faq',
  keywords: ['Storvia FAQ', 'create a store', 'COD orders', 'store plans', 'custom domain'],
});

export default function FaqPage() {
  const user = false;
  return <div>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd()) }} />
    <header className="header"><div className="container header-in">
      <Logo />
      <nav className="nav"><Link href="/#features">Features</Link><Link href="/#pricing">Pricing</Link><Link href="/support">Support</Link><Link href="/docs">Developers</Link><Link href="/blog">Blog</Link></nav>
      <div className="row">{user
        ? <Link className="btn" href="/dashboard">Dashboard</Link>
        : <><Link className="btn secondary" href="/login">Login</Link><Link className="btn" href="/signup">Start free month</Link></>}</div>
    </div></header>
    <FaqSection headingAs="h1" signedIn={!!user} />
    <footer className="footer"><div className="container">
      <div className="row between"><Logo dark /><div className="row">
        <Link href="/login">Login</Link><Link href="/signup">Sign up</Link><Link href="/#pricing">Pricing</Link>
        <Link href="/faq">FAQ</Link><Link href="/support">Support</Link><Link href="/docs">Developer docs</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/accessibility">Accessibility</Link></div></div>
      <p style={{ marginTop: 30 }}>© {new Date().getFullYear()} Storvia. Build your store, own your future.</p>
    </div></footer>
  </div>;
}
