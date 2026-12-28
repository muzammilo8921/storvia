import { NextResponse } from 'next/server';
import { runMarketingFlows } from '@/lib/marketing';
import { processDueCampaigns } from '@/lib/newsletter-campaigns';
import { cronAuthError } from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron} from '@/lib/cron-jobs';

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
  // Each half runs even if the other throws, and failure is reported
  // honestly (ok:false + 500 so the scheduler retries) — the old code
  // returned {ok:true} when campaigns failed, and a flows throw meant
  // due campaigns never ran at all. Both halves are idempotent.
  let flows:any=null, flowError=false;
  try { flows = await runMarketingFlows(); }
  catch (e:any) { flowError=true;console.error('[cron/marketing] flows failed:',e?.code||'',e instanceof Error?e.message:e); }
  let campaignError=false;const ownerCampaigns = await processDueCampaigns('cron')
   .catch((e:any) => {campaignError=true;console.error('[cron/marketing] campaigns failed:',e?.code||'',e instanceof Error?e.message:e);return 0;});
  const failed=flowError||campaignError;
  await recordCron('marketing',failed?'partial':'ok',{flows,ownerCampaigns,flowError,campaignError});
  return NextResponse.json({ ok: !failed, flows, ownerCampaigns,
    ...(flowError?{flowError:'Marketing flows failed. See server logs.'}:{}),
    ...(campaignError?{campaignError:'Owner campaigns failed. See server logs.'}:{}) },
    { status: failed?500:200, headers:{'Cache-Control':'no-store'} });
}

export const GET=jsonRoute(handle);
export const POST=jsonRoute(handle);
