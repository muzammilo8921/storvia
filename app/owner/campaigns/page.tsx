import { redirect } from 'next/navigation';
import { requireOwner } from '@/lib/auth';
import { smtpConfigured } from '@/lib/mailer';
import { AUDIENCES, audienceCounts, loadCampaigns, processDueCampaigns, publicCampaign } from '@/lib/newsletter-campaigns';
import { NewsletterCampaigns } from '@/components/newsletter-campaigns';

export const dynamic = 'force-dynamic';
export default async function Page() {
  const owner = await requireOwner();
  if (!owner) redirect('/dashboard');
  await processDueCampaigns(owner.email).catch(() => 0);
  const [campaigns, counts] = await Promise.all([loadCampaigns(), audienceCounts()]);
  return <NewsletterCampaigns initial={campaigns.map(publicCampaign)} counts={counts} audiences={AUDIENCES}
    smtpConfigured={smtpConfigured()} ownerEmail={owner.email} />;
}
