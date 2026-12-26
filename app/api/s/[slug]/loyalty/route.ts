import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/auth';
import { loyaltyEnabled, loyaltyConfig, loyaltyBalance, quoteRedemption, pointsForAmount, loyaltyHistory } from '@/lib/loyalty';
import { getCustomerSession } from '@/lib/customer-account';
import {jsonRoute} from '@/lib/api-error';

/** Storefront loyalty: balance lookup + redemption quote (no deduction here;
 *  points are spent atomically inside checkout — see complete100/059.md). */
async function storeOr404(slug: string) {
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store || store.status !== 'active' || !loyaltyEnabled(store as any)) return null;
  return store;
}
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await storeOr404(slug);
  if (!store) return NextResponse.json({ error: 'Loyalty is not enabled for this store.' }, { status: 404 });
  const email = (new URL(req.url).searchParams.get('email') || '').toLowerCase().trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email.' }, { status: 400 });
  if (!rateLimit('loyalty:' + slug + ':' + email, 20, 3600_000))
    return NextResponse.json({ error: 'Too many lookups. Try later.' }, { status: 429 });
  // Balance is spendable value: a bare email proves nothing, so balance,
  // tier and history are only shown to the signed-in owner of that email
  // (same rule checkout enforces when spending). No email-alone lookup.
  const session = await getCustomerSession(store.id).catch(() => null);
  if (!session || session.email.toLowerCase() !== email)
    return NextResponse.json({ error: 'Sign in with your account to see and spend loyalty points.', signInRequired: true }, { status: 401 });
  const cfg = loyaltyConfig(store as any);
  const bal = await loyaltyBalance(store.id, email);
  const history = bal ? await loyaltyHistory(store.id, bal.customerId) : undefined;
  return NextResponse.json({ ok: true, config: cfg, points: bal?.points ?? 0, tier: bal?.tier ?? 'Member',
    progress: bal?.progress ?? null, history,
    value: (bal?.points ?? 0) * cfg.pointValue });
}
const S = z.object({ email: z.string().email(), points: z.number().int().min(1).max(1_000_000),
  subtotal: z.number().min(0).max(100_000_000) });
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await storeOr404(slug);
  if (!store) return NextResponse.json({ error: 'Loyalty is not enabled for this store.' }, { status: 404 });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Check loyalty details.' }, { status: 400 });
  if (!rateLimit('loyalty-quote:' + slug + ':' + p.data.email.toLowerCase(), 30, 3600_000))
    return NextResponse.json({ error: 'Too many requests. Try later.' }, { status: 429 });
  const session = await getCustomerSession(store.id).catch(() => null);
  if (!session || session.email.toLowerCase() !== p.data.email.toLowerCase())
    return NextResponse.json({ error: 'Sign in with your account to spend loyalty points.', signInRequired: true }, { status: 401 });
  const cfg = loyaltyConfig(store as any);
  const bal = await loyaltyBalance(store.id, p.data.email);
  const q = quoteRedemption(bal?.points ?? 0, p.data.points, p.data.subtotal, cfg);
  if (!q.ok) return NextResponse.json({ error: q.error, balance: bal?.points ?? 0 }, { status: 400 });
  return NextResponse.json({ ok: true, points: q.points, discount: q.value, balance: bal?.points ?? 0,
    earnOnThisOrder: pointsForAmount(Math.max(0, p.data.subtotal - q.value), cfg) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
