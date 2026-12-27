import { MarketingConsent } from '@/components/marketing-consent';
import { privatePageMetadata } from '@/lib/seo';
// Transactional/tokenised page: never index (was inheriting the store
// homepage metadata + canonical from the storefront layout).
export const metadata = privatePageMetadata('Subscription confirm karein');
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  return <MarketingConsent roman mode="confirm" apiUrl={`/api/s/${storeSlug}/subscribe/confirm`}
    backHref={`/s/${storeSlug}`} backLabel="Store par wapas jayein" />;
}
