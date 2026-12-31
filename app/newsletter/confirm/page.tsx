import { MarketingConsent } from '@/components/marketing-consent';
import { privatePageMetadata } from '@/lib/seo';
// Transactional/tokenised page: never index (was inheriting the
// indexable homepage metadata + canonical from the root layout).
export const metadata = privatePageMetadata('Confirm subscription');
export default function Page() {
  // next141 zohaib: last public pages with no <main> landmark (main=0;
  // skip link fell back to the #main-content wrapper). Store variants
  // already sit inside the store layout's <main>, so wrap only here —
  // changing the shared component would nest landmarks there.
  return <main><MarketingConsent mode="confirm" apiUrl="/api/newsletter/confirm" backHref="/" backLabel="Back to Storvia" brand /></main>;
}
