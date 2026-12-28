// Subscription renewals + preorder releases + membership expiry.
// CRON_SECRET-gated via lib/cron-auth (strong, constant-time, fail closed).
import {NextResponse} from 'next/server';
import {runProductTypeSweeps} from '@/lib/product-types-server';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron} from '@/lib/cron-jobs';
export const dynamic = 'force-dynamic';
async function GETHandler(req: Request) {
  const authError = cronAuthError(req);
  if (authError) return authError;
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const r=await runProductTypeSweeps(100, origin);
  const partial=(r.failed||0)>0;
  await recordCron('subscriptions',partial?'partial':'ok',r);
  return NextResponse.json({ok: !partial, ...r},{status:partial?500:200});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
