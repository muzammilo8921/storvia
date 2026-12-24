// Retry due outbound-webhook deliveries. CRON_SECRET-gated via lib/cron-auth
// (strong, constant-time, fail closed in prod).
import {NextResponse} from 'next/server';
import {retryDueWebhooks} from '@/lib/webhooks-out';
import {cronAuthError} from '@/lib/cron-auth';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 return NextResponse.json({ok:true,...await retryDueWebhooks(50)});
}
