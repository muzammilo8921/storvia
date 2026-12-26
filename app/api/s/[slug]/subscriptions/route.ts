// Customer subscription self-service via the emailed manage token
// (hashed at rest). Pause / resume / skip / cancel (min-cycles honoured).
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {addInterval} from '@/lib/product-types';
import {hashToken} from '@/lib/product-types-server';
import {sharedRateLimited} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';

const db = prisma as any;
async function findSub(slug: string, token: string) {
  const store = await prisma.store.findUnique({where: {slug}, select: {id: true, name: true, status: true}});
  if (!store || !token) return null;
  const sub = await db.customerSubscription.findFirst({
    where: {storeId: store.id, tokenHash: hashToken(token)}}).catch(() => null);
  if (!sub) return null;
  const prod = await prisma.product.findFirst({where: {id: sub.productId, storeId: store.id},
    select: {title: true}});
  return {store, sub, title: prod?.title || 'Subscription'};
}
const view = (x: any) => ({title: x.title, status: x.sub.status, email: x.sub.email,
  quantity: x.sub.quantity, unitPrice: x.sub.unitPrice, currency: x.sub.currency,
  interval: x.sub.interval, intervalCount: x.sub.intervalCount, cyclesDone: x.sub.cyclesDone,
  minCycles: x.sub.minCycles, maxCycles: x.sub.maxCycles, nextRenewalAt: x.sub.nextRenewalAt,
  trialEndsAt: x.sub.trialEndsAt, cancelAtPeriodEnd: x.sub.cancelAtPeriodEnd});

async function GETHandler(req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const token = new URL(req.url).searchParams.get('token') || '';
  const x = await findSub(slug, token);
  if (!x) return NextResponse.json({error: 'Link invalid'}, {status: 404});
  return NextResponse.json({subscription: view(x), storeName: x.store.name});
}
const S = z.object({token: z.string().min(10).max(200),
  op: z.enum(['pause', 'resume', 'skip', 'cancel', 'cancel_at_period_end']),
  reason: z.string().max(200).optional().default('')});
async function POSTHandler(req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({error: 'Bad request'}, {status: 400});
  if (await sharedRateLimited(req, 'sub-manage:' + slug, p.data.token.slice(0, 16), 20, 3600_000))
    return NextResponse.json({error: 'Too many attempts. Try later.'}, {status: 429});
  const x = await findSub(slug, p.data.token);
  if (!x) return NextResponse.json({error: 'Link invalid'}, {status: 404});
  const sub = x.sub;
  // Default-deny: resuming (reactivating billing) needs an active store;
  // pause/cancel stay available so customers can always stop charges.
  if (p.data.op === 'resume' && (x.store as any).status !== 'active')
    return NextResponse.json({error: 'This store is temporarily unavailable. Contact the store.'}, {status: 403});
  if (['cancelled', 'expired'].includes(sub.status))
    return NextResponse.json({error: `This subscription is already ${sub.status}.`}, {status: 400});
  let data: any;
  if (p.data.op === 'pause') data = {status: 'paused'};
  else if (p.data.op === 'resume') data = {status: 'active', cancelAtPeriodEnd: false,
    nextRenewalAt: sub.nextRenewalAt < new Date() ? addInterval(new Date(), sub.interval, sub.intervalCount) : sub.nextRenewalAt};
  else if (p.data.op === 'skip') data = {nextRenewalAt: addInterval(sub.nextRenewalAt, sub.interval, sub.intervalCount)};
  else {
    if (sub.minCycles && sub.cyclesDone < sub.minCycles)
      return NextResponse.json({error: `Minimum ${sub.minCycles} cycles — ${sub.cyclesDone} done. Contact the store to cancel earlier.`}, {status: 400});
    data = p.data.op === 'cancel'
      ? {status: 'cancelled', cancelReason: p.data.reason}
      : {cancelAtPeriodEnd: true, cancelReason: p.data.reason};
  }
  const updated = await db.customerSubscription.update({where: {id: sub.id}, data});
  return NextResponse.json({ok: true, subscription: view({...x, sub: updated})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
