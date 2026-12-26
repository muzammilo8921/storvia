import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { requestDoubleOptIn } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

// Platform newsletter: same double opt-in as store lists — pending row +
// confirmation mail only; owner campaigns skip pending/unsubscribed.
// The response is uniform whether the address is new, pending, already
// subscribed or suppressed: `alreadySubscribed` was a subscription-status
// oracle for any email address.
async function POSTHandler(req: Request) {
  const p = z.object({ email: z.string().email() }).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  const uniform = NextResponse.json({ ok: true, pending: true });
  if (!rateLimit('newsletter-ip:' + clientIp(req.headers), 30, 3600_000)) return uniform;
  if (!rateLimit('newsletter:' + email, 5, 3600_000)) return uniform;
  try {
    await requestDoubleOptIn({ store: null, email });
    return uniform;
  } catch {
    return NextResponse.json(
      { error: 'We could not send the confirmation email right now. Please try again later.' }, { status: 502 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
