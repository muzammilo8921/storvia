import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { sendDueRecoveryEmails } from '@/lib/abandoned-cart';
import { cronAuthError } from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';

export const dynamic = 'force-dynamic';

/**
 * Auto recovery sweep. Call on a schedule (e.g. every 15 min):
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" /api/cron/abandoned-cart
 * Optional JSON body: { olderThanMinutes?: number, limit?: number }.
 *
 * Security: this endpoint is exempt from the per-IP API rate limit
 * (lib/rate-limit.ts classifyApiRateLimit) because it is secret-gated, so the
 * gate must fail closed. In production a missing/short CRON_SECRET disables
 * the sweep (503) instead of leaving an unauthenticated, unthrottled
 * "send recovery emails" trigger open to anyone. Local/dev without a secret
 * stays open for testing, matching the session-secret fail-closed pattern.
 */
async function handle(req: Request) {
  const authError = cronAuthError(req);
  if (authError) return authError;
 return runCronJob('abandoned-cart',async()=>{
  const body: any = (await readJsonCapped(req,16384))??{};
  const result = await sendDueRecoveryEmails({
    olderThanMinutes: Number(body?.olderThanMinutes) || undefined,
    limit: Number(body?.limit) || undefined,
  });
  let partial=result.failed>0||result.deadlineExceeded;
  if(!await recordCron('abandoned-cart',partial?'partial':'ok',result))partial=true;
  return NextResponse.json({ ok: !partial, ...result },{status:partial?500:200});
});
}

export const GET=jsonRoute(handle);
export const POST=jsonRoute(handle);
