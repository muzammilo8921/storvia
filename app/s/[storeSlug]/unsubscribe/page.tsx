'use client';
// Unsubscribe landing: signed footer links (?t=) and bare-email form both
// POST to the API via the shared consent component.
import { useParams } from 'next/navigation';
import { MarketingConsent } from '@/components/marketing-consent';
export default function Page() {
  const params = useParams();
  const slug = String(params.storeSlug || '');
  return <MarketingConsent mode="unsubscribe" apiUrl={`/api/s/${slug}/unsubscribe`}
    backHref={`/s/${slug}`} backLabel="Back to store" />;
}
