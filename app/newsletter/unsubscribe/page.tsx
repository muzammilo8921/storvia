import { MarketingConsent } from '@/components/marketing-consent';
import { privatePageMetadata } from '@/lib/seo';
// Transactional/tokenised page: never index (was inheriting the
// indexable homepage metadata + canonical from the root layout).
export const metadata = privatePageMetadata('Unsubscribe');
export default function Page() {
  return <MarketingConsent mode="unsubscribe" apiUrl="/api/newsletter/unsubscribe" backHref="/" backLabel="Back to Storvia" brand />;
}
