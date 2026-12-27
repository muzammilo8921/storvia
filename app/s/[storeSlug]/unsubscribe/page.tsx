'use client';
// Unsubscribe landing: signed footer link (?t=) POSTs to the API via the
// shared consent component after an explicit tap. No bare-email form.
import { useParams } from 'next/navigation';
import { MarketingConsent } from '@/components/marketing-consent';
export default function Page() {
  const params = useParams();
  const slug = String(params.storeSlug || '');
  return <MarketingConsent roman mode="unsubscribe" apiUrl={`/api/s/${slug}/unsubscribe`}
    backHref={`/s/${slug}`} backLabel="Store par wapas jayein" />;
}
