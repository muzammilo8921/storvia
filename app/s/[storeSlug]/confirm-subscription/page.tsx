import { MarketingConsent } from '@/components/marketing-consent';
import { privatePageMetadata } from '@/lib/seo';
// Transactional/tokenised page: never index (was inheriting the store
// homepage metadata + canonical from the storefront layout).
export const metadata = privatePageMetadata('Subscription confirm karein');
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  // dec30-next86: slug raw (space/backslash) consent guard se reject ho kar link murda tha
  const enc=encodeURIComponent(storeSlug);
  return <MarketingConsent roman mode="confirm" apiUrl={`/api/s/${enc}/subscribe/confirm`}
    backHref={`/s/${enc}`} backLabel="Store par wapas jayein" />;
}
