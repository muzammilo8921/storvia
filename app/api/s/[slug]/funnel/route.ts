import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { sharedRateLimited } from '@/lib/auth-guard';
import { isFunnelStep, recordFunnelEvent } from '@/lib/analytics-funnel';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {liveProductWhere} from '@/lib/products';
import {verifyOrderProof} from '@/lib/order-proof';

export const dynamic = 'force-dynamic';

/** Public first-party funnel ingestion. Validates store/step/product,
 *  rate-limits per IP+store, stores no PII (anonymous session id only).
 *  'purchase' is NOT public-trusted: anyone could POST it (or just visit
 *  /confirmation) and inflate the seller's conversion. It counts only
 *  with the signed order proof checkout issued, once per order. */
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // dec30-next96: canonical slug shape (slugify/rename: lowercase,
  // single hyphens, <=60) BEFORE minting any limiter bucket. Rotating
  // garbage/long slugs otherwise minted an in-memory bucket + a DB
  // RateLimitBucket row per slug and filled the limiter map (see
  // lib/rate-limit). Same 404 as an unknown store: no oracle.
  if (slug.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  const ip = clientIp(req.headers);
  if (!rateLimit(`funnel:${ip}:${slug}`, 120, 60_000))
    return NextResponse.json({ ok: false }, { status: 429 });
  // Durable bucket too: the in-memory one resets per serverless instance,
  // so rotating instances let one IP flood ActivityLog (the audit table)
  // with funnel rows at 120/min each.
  if (await sharedRateLimited(null, 'funnel:' + slug, ip, 120, 60_000))
    return NextResponse.json({ ok: false }, { status: 429 });
  const body = await readJsonCapped(req,16384);
  if (!body || !isFunnelStep(body.step))
    return NextResponse.json({ error: 'Invalid step.' }, { status: 400 });
  const store = await prisma.store.findUnique({
    where: { slug }, select: { id: true, ...STOREFRONT_CLOSED_SELECT },
  });
  if (!store || isStorefrontClosed(store)) // dec31-next112
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  let productId: string | undefined;
  if ((body.step === 'product_view' || body.step === 'add_to_cart') && typeof body.productId === 'string') {
    const p = await prisma.product.findFirst({
      where: { id: body.productId, storeId: store.id, ...liveProductWhere(), memberOnly: false }, select: { id: true },
    });
    productId = p?.id; // unknown product: still count the view, drop the id
  }
  let orderId: string | undefined;
  if (body.step === 'purchase') {
    const number = typeof body.order === 'string' ? body.order.slice(0, 64) : '';
    const proof = typeof body.proof === 'string' ? body.proof.slice(0, 512) : '';
    const order = number ? await prisma.order.findFirst({
      where: { storeId: store.id, number, status: { notIn: ['draft', 'cancelled', 'refunded', 'returned'] } },
      select: { id: true },
    }).catch(() => null) : null;
    // Uniform refusal: no proof / wrong proof / unknown order look alike.
    if (!order || !verifyOrderProof(proof, store.id, order.id))
      return NextResponse.json({ ok: false }, { status: 400 });
    orderId = order.id;
    // Dedupe check + insert under a per-order advisory lock: the old
    // check-then-write let concurrent duplicate proof POSTs (double
    // confirmation-page mounts, retries) double-count one purchase.
    const result = await prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'funnel-purchase:' + order.id}))`;
      const already = await tx.activityLog.findFirst({
        where: { actor: store.id, action: 'funnel.purchase', detail: { contains: `"o":"${order.id}"` } },
        select: { id: true },
      });
      if (already) return 'duplicate';
      const recorded = await recordFunnelEvent({
        storeId: store.id, step: 'purchase', sessionId: String(body.sessionId || ''),
        path: typeof body.path === 'string' ? body.path : undefined, orderId,
      }, tx);
      return recorded ? 'recorded' : 'invalid';
    }).catch(() => 'invalid');
    if (result === 'duplicate') return NextResponse.json({ ok: true, duplicate: true }, { status: 202 });
    return NextResponse.json({ ok: result === 'recorded' }, { status: result === 'recorded' ? 202 : 400 });
  }
  const ok = await recordFunnelEvent({
    storeId: store.id, step: body.step, sessionId: String(body.sessionId || ''),
    productId, path: typeof body.path === 'string' ? body.path : undefined, orderId,
  });
  return NextResponse.json({ ok }, { status: ok ? 202 : 400 });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
