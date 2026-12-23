import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { runMarketingFlows } from '@/lib/marketing';
import { processDueCampaigns } from '@/lib/newsletter-campaigns';

export const dynamic = 'force-dynamic';

/**
 * Marketing sweep: abandoned-checkout series + win-back + post-purchase
 * flows, plus due owner campaigns (previously lazy — only sent when the
 * owner opened Campaigns). Vercel Cron calls GET with
 * Authorization: Bearer $CRON_SECRET; external schedulers may POST every
 * 15 min for tighter abandoned timing. Fail closed in production when
 * CRON_SECRET is missing/short (same pattern as cron/abandoned-cart).
 */
const MIN_CRON_SECRET_LENGTH = 16;

function bearerMatches(header: string | null, secret: string): boolean {
  const given = createHash('sha256').update(header ?? '').digest();
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < MIN_CRON_SECRET_LENGTH) {
    if (process.env.NODE_ENV === 'production')
      return NextResponse.json(
        { error: 'Cron endpoint disabled: set a strong CRON_SECRET (16+ characters).' },
        { status: 503 },
      );
  } else if (!bearerMatches(req.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const flows = await runMarketingFlows();
  const ownerCampaigns = await processDueCampaigns('cron').catch(() => 0);
  return NextResponse.json({ ok: true, flows, ownerCampaigns });
}

export const GET = handle;
export const POST = handle;
