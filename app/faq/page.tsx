import '../home.css';
import '../home-mobile.css';
import '../scroll-spy.css';
import { buildMetadata } from '@/lib/seo';
import { FaqSection } from '@/components/faq-section';
import { HomeNav } from '@/components/home-client';
import { HomeFooter } from '@/components/home-footer';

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
  // Signed-in nav/footer resolve client-side (useSignedIn), not hardcoded.
  return <div className="sv-home" id="top">
    <HomeNav user={false} base="/" />
    <main><FaqSection headingAs="h1" /></main>
    <HomeFooter user={false} base="/" />
  </div>;
}
