// Subscription renewals + preorder releases + membership expiry.
// CRON_SECRET-gated via lib/cron-auth (strong, constant-time, fail closed).
import {NextResponse} from 'next/server';
import {runProductTypeSweeps} from '@/lib/product-types-server';
import {cronAuthError} from '@/lib/cron-auth';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const authError = cronAuthError(req);
  if (authError) return authError;
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  return NextResponse.json({ok: true, ...(await runProductTypeSweeps(100, origin))});
}
