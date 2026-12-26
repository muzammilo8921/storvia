import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { readTextCapped } from '@/lib/capped-body';
import { clientIp } from '@/lib/rate-limit';
import { confirmSubscription } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';

// POST (not GET) so mail-scanner link prefetch cannot confirm for the user;
// the landing page button calls this.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!store || store.status !== 'active') return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const raw = await readTextCapped(req, 4096);
  let parsed: unknown = null; try { parsed = raw === null ? null : JSON.parse(raw); } catch { parsed = null; }
  const p = z.object({ token: z.string().min(10).max(2000) }).safeParse(parsed);
  if (!p.success) return NextResponse.json({ error: 'Invalid confirmation link.' }, { status: 400 });
  // Durable shared limiter (in-memory reset per instance). Honest 429.
  if (await sharedRateLimited(null, 'subscribe-confirm:' + slug, clientIp(req.headers), 30, 3600_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const r = await confirmSubscription(p.data.token, store.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, already: r.already });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
