// Retry due outbound-webhook deliveries. CRON_SECRET-gated via lib/cron-auth
// (strong, constant-time, fail closed in prod).
import {NextResponse} from 'next/server';
import {retryDueWebhooks} from '@/lib/webhooks-out';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 const r=await retryDueWebhooks(50);await recordCron('webhooks','ok',r);return NextResponse.json({ok:true,...r});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
