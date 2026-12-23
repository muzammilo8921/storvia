import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sendDueRecoveryEmails } from '@/lib/abandoned-cart';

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
const MIN_CRON_SECRET_LENGTH = 16;

function bearerMatches(header: string | null, secret: string): boolean {
  // Hash both sides so timingSafeEqual always compares equal-length buffers
  // (no length leak, no early-exit string compare).
  const given = createHash('sha256').update(header ?? '').digest();
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < MIN_CRON_SECRET_LENGTH) {
    if (process.env.NODE_ENV === 'production')
      return NextResponse.json(
        { error: 'Cron endpoint disabled: set a strong CRON_SECRET (16+ characters).' },
        { status: 503 },
      );
    // dev only: fall through unauthenticated
  } else if (!bearerMatches(req.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body: any = await req.json().catch(() => ({}));
  const result = await sendDueRecoveryEmails({
    olderThanMinutes: Number(body?.olderThanMinutes) || undefined,
    limit: Number(body?.limit) || undefined,
  });
  return NextResponse.json({ ok: true, ...result });
}

export const GET = handle;
export const POST = handle;
