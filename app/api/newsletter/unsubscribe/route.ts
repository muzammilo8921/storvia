import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { applyUnsubscribe } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

// Platform unsubscribe: signed token (owner-campaign footer + RFC 8058
// one-click ?t=) or bare email. Creates a suppression row so owner campaigns
// to registered-user audiences honour it too.
async function POSTHandler(req: Request) {
  const queryToken = new URL(req.url).searchParams.get('t') || '';
  const body: any = await req.json().catch(() => ({}));
  const token = String(body?.token || queryToken || '');
  if (token) {
    if (!rateLimit('newsletter-unsubscribe-token:' + clientIp(req.headers), 60, 3600_000)) return NextResponse.json({ ok: true });
    const r = await applyUnsubscribe({ storeId: null, token });
    if (!r.ok) return NextResponse.json({ error: 'This unsubscribe link is invalid or expired.' }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  const p = z.object({ email: z.string().email() }).safeParse(body);
  if (!p.success) return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  // Bare-email unsubscribe is unauthenticated by design (storefront form);
  // cap per IP so one caller cannot bulk-unsubscribe a whole list.
  const ip = clientIp(req.headers);
  if (!rateLimit('newsletter-unsubscribe-ip:' + ip, 20, 3600_000)) return NextResponse.json({ ok: true });
  if (!rateLimit('newsletter-unsubscribe:' + email, 5, 3600_000)) return NextResponse.json({ ok: true });
  await applyUnsubscribe({ storeId: null, email });
  return NextResponse.json({ ok: true });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
