import { MarketingConsent } from '@/components/marketing-consent';
export default function Page() {
  return <MarketingConsent mode="confirm" apiUrl="/api/newsletter/confirm" backHref="/" backLabel="Back to Storvia" />;
}
