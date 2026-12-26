import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { isFunnelStep, recordFunnelEvent } from '@/lib/analytics-funnel';
import {jsonRoute} from '@/lib/api-error';
import {liveProductWhere} from '@/lib/products';

export const dynamic = 'force-dynamic';

/** Public first-party funnel ingestion. Validates store/step/product,
 *  rate-limits per IP+store, stores no PII (anonymous session id only). */
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ip = clientIp(req.headers);
  if (!rateLimit(`funnel:${ip}:${slug}`, 120, 60_000))
    return NextResponse.json({ ok: false }, { status: 429 });
  const body = await req.json().catch(() => null);
  if (!body || !isFunnelStep(body.step))
    return NextResponse.json({ error: 'Invalid step.' }, { status: 400 });
  const store = await prisma.store.findUnique({
    where: { slug }, select: { id: true, status: true },
  });
  if (!store || store.status === 'suspended')
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  let productId: string | undefined;
  if ((body.step === 'product_view' || body.step === 'add_to_cart') && typeof body.productId === 'string') {
    const p = await prisma.product.findFirst({
      where: { id: body.productId, storeId: store.id, ...liveProductWhere(), memberOnly: false }, select: { id: true },
    });
    productId = p?.id; // unknown product: still count the view, drop the id
  }
  const ok = await recordFunnelEvent({
    storeId: store.id, step: body.step, sessionId: String(body.sessionId || ''),
    productId, path: typeof body.path === 'string' ? body.path : undefined,
  });
  return NextResponse.json({ ok }, { status: ok ? 202 : 400 });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
