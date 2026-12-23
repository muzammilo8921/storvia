import { MarketingConsent } from '@/components/marketing-consent';
export default function Page() {
  return <MarketingConsent mode="unsubscribe" apiUrl="/api/newsletter/unsubscribe" backHref="/" backLabel="Back to Storvia" />;
}
