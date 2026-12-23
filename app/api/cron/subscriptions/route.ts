// Subscription renewals + preorder releases + membership expiry.
// CRON_SECRET-gated, fail closed in prod (same pattern as webhooks cron).
import {NextResponse} from 'next/server';
import {runProductTypeSweeps} from '@/lib/product-types-server';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || '';
  if (process.env.NODE_ENV === 'production' && secret.length < 16)
    return NextResponse.json({error: 'Cron not configured'}, {status: 503});
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`)
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  return NextResponse.json({ok: true, ...(await runProductTypeSweeps(100, origin))});
}
