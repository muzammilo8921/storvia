import { redirect } from 'next/navigation';
import { requireOwner } from '@/lib/auth';
import { smtpConfigured } from '@/lib/mailer';
import { AUDIENCES, audienceCounts, loadCampaigns, publicCampaign } from '@/lib/newsletter-campaigns';
import { NewsletterCampaigns } from '@/components/newsletter-campaigns';

export const dynamic = 'force-dynamic';
export const metadata={title:'Newsletter campaigns'}; // dec30-next99 own tab title (was layout default)
export default async function Page() {
  const owner = await requireOwner();
  if (!owner) redirect('/dashboard');
  // Read-only render: due campaigns send via cron, never on page open.
  const [campaigns, counts] = await Promise.all([loadCampaigns(), audienceCounts()]);
  return <NewsletterCampaigns initial={campaigns.map(publicCampaign)} counts={counts} audiences={AUDIENCES}
    smtpConfigured={smtpConfigured()} ownerEmail={owner.email} />;
}
