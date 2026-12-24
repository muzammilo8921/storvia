import { NextResponse } from 'next/server';
import { runMarketingFlows } from '@/lib/marketing';
import { processDueCampaigns } from '@/lib/newsletter-campaigns';
import { cronAuthError } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

/**
 * Marketing sweep: abandoned-checkout series + win-back + post-purchase
 * flows, plus due owner campaigns (previously lazy — only sent when the
 * owner opened Campaigns). Vercel Cron calls GET with
 * Authorization: Bearer $CRON_SECRET; external schedulers may POST every
 * 15 min for tighter abandoned timing. Auth: lib/cron-auth (strong,
 * constant-time, fail closed in production when CRON_SECRET is missing/short).
 */
async function handle(req: Request) {
  const authError = cronAuthError(req);
  if (authError) return authError;
  const flows = await runMarketingFlows();
  const ownerCampaigns = await processDueCampaigns('cron').catch(() => 0);
  return NextResponse.json({ ok: true, flows, ownerCampaigns });
}

export const GET = handle;
export const POST = handle;
