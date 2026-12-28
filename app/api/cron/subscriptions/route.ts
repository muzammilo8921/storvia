// Subscription renewals + preorder releases + membership expiry.
// CRON_SECRET-gated via lib/cron-auth (strong, constant-time, fail closed).
import {NextResponse} from 'next/server';
import {runProductTypeSweeps} from '@/lib/product-types-server';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
import {siteUrl} from '@/lib/site-url';
export const dynamic = 'force-dynamic';
async function GETHandler(req: Request) {
  const authError = cronAuthError(req);
  if (authError) return authError;
 return runCronJob('subscriptions',async()=>{
  // Canonical origin (owner/cron already did): raw env / request host
  // rode into emailed track/subscription links unsanitised.
  const origin = siteUrl();
  const r=await runProductTypeSweeps(100, origin);
  let partial=(r.failed||0)>0||!!r.deadlineExceeded;
  if(!await recordCron('subscriptions',partial?'partial':'ok',r))partial=true;
  return NextResponse.json({ok: !partial, ...r},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
