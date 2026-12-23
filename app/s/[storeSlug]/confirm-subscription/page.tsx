import { MarketingConsent } from '@/components/marketing-consent';
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  return <MarketingConsent mode="confirm" apiUrl={`/api/s/${storeSlug}/subscribe/confirm`}
    backHref={`/s/${storeSlug}`} backLabel="Back to store" />;
}
