// Retry due outbound-webhook deliveries. CRON_SECRET-gated, fail closed in prod.
import {NextResponse} from 'next/server';
import {retryDueWebhooks} from '@/lib/webhooks-out';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const secret=process.env.CRON_SECRET||'';
 if(process.env.NODE_ENV==='production'&&secret.length<16)
  return NextResponse.json({error:'Cron not configured'},{status:503});
 if(secret&&req.headers.get('authorization')!==`Bearer ${secret}`)
  return NextResponse.json({error:'Unauthorized'},{status:401});
 return NextResponse.json({ok:true,...await retryDueWebhooks(50)});
}
