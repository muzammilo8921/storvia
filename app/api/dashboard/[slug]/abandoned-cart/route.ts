import {jsonRoute} from '@/lib/api-error';
import { NextResponse } from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { readTextCapped } from '@/lib/capped-body';
import { hasApp } from '@/lib/apps';
import { smtpConfigured } from '@/lib/mailer';
import {
  abandonedStats, parseCartItems, sendRecoveryEmail, dismissAbandonedCart,
} from '@/lib/abandoned-cart';

export const dynamic = 'force-dynamic';

/** Abandoned Cart app dashboard API. Static segment, sits beside [resource]. */
async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  // Cart rows carry shopper emails: owner/admin only, same as POST below
  // and the [resource] 'abandoned' GET. Plain staff must not list them.
  if (!['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const carts = await prisma.abandonedCart.findMany({
    where: { storeId: ctx.store.id }, orderBy: { createdAt: 'desc' }, take: 200,
  });
  return NextResponse.json({
    installed: hasApp(ctx.store as any, 'abandoned'),
    smtpConfigured: smtpConfigured(),
    stats: abandonedStats(carts),
    carts: carts.map((c) => ({ ...c, items: parseCartItems(c.cart) })),
  });
}

const Body = z.object({
  action: z.enum(['send', 'sendAll', 'dismiss']),
  id: z.string().trim().min(1).max(100).optional(),
  force: z.boolean().optional().default(false),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const __pw=assertStoreWritable(ctx.store as any);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (!['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  if (!hasApp(ctx.store as any, 'abandoned'))
    return NextResponse.json({ error: 'Install the Abandoned Cart Email app first.' }, { status: 409 });
  const raw = await readTextCapped(req, 4096).catch(() => null);
  if (raw === null) return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });
  let parsedBody: unknown = null;
  try { parsedBody = JSON.parse(raw); } catch { /* invalid -> 400 below */ }
  const p = Body.safeParse(parsedBody);
  if (!p.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  const { action, id, force } = p.data;
  // force is a single-cart manual resend only: never a bulk bypass.
  if (force && action !== 'send')
    return NextResponse.json({ error: 'force is only allowed for a single send.' }, { status: 400 });
  // Per-store action caps on top of the per-cart cooldown in
  // lib/abandoned-cart.ts: force-resend / sendAll cannot be looped to spam
  // shoppers or burn the store's mail quota. Keyed by store alone (not
  // store+user) so rotating admin accounts cannot multiply the cap.
  // Ownership is enforced by storeId-scoped queries in the lib
  // (send/dismiss) and below (sendAll).
  const cap = action === 'sendAll' ? 6 : action === 'send' ? 60 : 120;
  if (await sharedRateLimited(null, `abandoned-${action}`, ctx.store.id, cap, 3600_000))
    return NextResponse.json({ error: 'Too many abandoned-cart actions. Try later.' }, { status: 429 });

  if (action === 'dismiss') {
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const ok = await dismissAbandonedCart(id, ctx.store.id);
    return ok ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
  if (action === 'send') {
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const r = await sendRecoveryEmail(id, ctx.store.id, { force });
    return r.ok ? NextResponse.json({ ok: true, dev: r.dev })
      : NextResponse.json({ error: r.error }, { status: r.status });
  }
  // sendAll: every waiting (unrecovered, never emailed) cart, capped.
  const waiting = await prisma.abandonedCart.findMany({
    where: { storeId: ctx.store.id, recovered: false, emailedAt: null },
    orderBy: { createdAt: 'asc' }, take: 100, select: { id: true },
  });
  let sent = 0, dev = 0, failed = 0;
  for (const c of waiting) {
    try {
      const r = await sendRecoveryEmail(c.id, ctx.store.id);
      if (r.ok && r.dev) dev++; else if (r.ok) sent++; else failed++;
    } catch { failed++; }
  }
  return NextResponse.json({ ok: true, attempted: waiting.length, sent, dev, failed });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
