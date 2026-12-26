import '../home.css';
import '../home-mobile.css';
import '../scroll-spy.css';
import { buildMetadata } from '@/lib/seo';
import { FaqSection } from '@/components/faq-section';
import { HomeNav } from '@/components/home-client';
import { HomeFooter } from '@/components/home-footer';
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

// Same shell as the homepage: nav + footer (incl. Refund link).
export default function FaqPage() {
  const user = false;
  return <div className="sv-home" id="top">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd()) }} />
    <HomeNav user={!!user} base="/" />
    <FaqSection headingAs="h1" signedIn={!!user} />
    <HomeFooter user={!!user} base="/" />
  </div>;
}
