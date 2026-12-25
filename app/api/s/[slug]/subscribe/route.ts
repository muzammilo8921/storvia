import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/auth';
import { requestDoubleOptIn } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

// Double opt-in (parity §13 #4): subscribing creates a PENDING row and sends
// only a confirmation mail. Campaigns/flows send to status='subscribed'
// only, so an unconfirmed (or someone else's) address gets no marketing.
// Confirming clears an unsubscribe suppression (never bounce/complaint) —
// see confirmSubscription in lib/marketing.ts.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store || store.status === 'suspended') return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const p = z.object({ email: z.string().email() }).safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  if (!rateLimit('subscribe:' + slug + ':' + email, 5, 3600_000)) return NextResponse.json({ ok: true, pending: true });
  try {
    const r = await requestDoubleOptIn({ store: store as any, email });
    return NextResponse.json({ ok: true, pending: r.pending, alreadySubscribed: r.alreadySubscribed });
  } catch {
    return NextResponse.json(
      { error: 'We could not send the confirmation email right now. Please try again later.' }, { status: 502 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
