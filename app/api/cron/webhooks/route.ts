// Retry due outbound-webhook deliveries. CRON_SECRET-gated via lib/cron-auth
// (strong, constant-time, fail closed in prod).
import {NextResponse} from 'next/server';
import {retryDueWebhooks} from '@/lib/webhooks-out';
import {cronAuthError} from '@/lib/cron-auth';
import {jsonRoute} from '@/lib/api-error';
import {recordCron,runCronJob} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
async function GETHandler(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 return runCronJob('webhooks',async()=>{
 const r=await retryDueWebhooks(50);
 let partial=!!(r.listFailed||r.pruneFailed||r.attemptFailed||r.deadlineExceeded);
 if(!await recordCron('webhooks',partial?'partial':'ok',r))partial=true;
 return NextResponse.json({ok:!partial,...r},{status:partial?500:200});
});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
