import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/auth';
import { applyUnsubscribe } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

// Unsubscribe: signed token (footer link + RFC 8058 one-click POST from mail
// clients, token in ?t=) or bare email from the storefront form. Marks the
// Subscriber unsubscribed + adds a suppression row; campaigns/flows honour
// both. Always ok for bare-email probing; invalid token is a plain 400.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!store || store.status === 'suspended') return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const queryToken = new URL(req.url).searchParams.get('t') || '';
  const body: any = await req.json().catch(() => ({}));
  const token = String(body?.token || queryToken || '');
  if (token) {
    if (!rateLimit('unsubscribe-token:' + slug, 60, 3600_000)) return NextResponse.json({ ok: true });
    const r = await applyUnsubscribe({ storeId: store.id, token });
    if (!r.ok) return NextResponse.json({ error: 'This unsubscribe link is invalid or expired.' }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  const p = z.object({ email: z.string().email() }).safeParse(body);
  if (!p.success) return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  // Bare-email unsubscribe is unauthenticated by design (storefront form);
  // cap per IP so one caller cannot bulk-unsubscribe a whole list.
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (!rateLimit('unsubscribe-ip:' + ip, 20, 3600_000)) return NextResponse.json({ ok: true });
  if (!rateLimit('unsubscribe:' + slug + ':' + email, 5, 3600_000)) return NextResponse.json({ ok: true });
  await applyUnsubscribe({ storeId: store.id, email });
  return NextResponse.json({ ok: true });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
