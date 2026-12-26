import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { confirmSubscription } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

async function POSTHandler(req: Request) {
  const p = z.object({ token: z.string().min(10).max(2000) }).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid confirmation link.' }, { status: 400 });
  if (!rateLimit('newsletter-confirm:' + clientIp(req.headers), 30, 3600_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  // Single scope: platform tokens only (expectedStoreId ''). Failure is
  // one canned message — invalid vs expired vs unsubscribed is not
  // distinguished for the caller.
  const r = await confirmSubscription(p.data.token, '');
  if (!r.ok) return NextResponse.json({ error: 'This confirmation link is invalid or expired. Subscribe again to get a new one.' }, { status: 400 });
  return NextResponse.json({ ok: true, already: r.already });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
