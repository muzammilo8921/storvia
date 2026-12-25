import {jsonRoute} from '@/lib/api-error';
import { NextResponse } from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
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
  id: z.string().max(100).optional(),
  force: z.boolean().optional().default(false),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  if (!hasApp(ctx.store as any, 'abandoned'))
    return NextResponse.json({ error: 'Install the Abandoned Cart Email app first.' }, { status: 409 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  const { action, id, force } = p.data;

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
