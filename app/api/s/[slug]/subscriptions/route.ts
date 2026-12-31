// Customer subscription self-service via the emailed manage token
// (hashed at rest). Pause / resume / skip / cancel (min-cycles honoured).
import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {addInterval} from '@/lib/product-types';
import {hashToken} from '@/lib/product-types-server';
import {sharedRateLimited} from '@/lib/auth-guard';
import {trustedClientIp} from '@/lib/auth-edge';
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
  // POST was capped, GET was not: unbounded token-lookup flood against
  // the DB (token is 256-bit, so this bounds load, not guessing).
  // Per-IP only, never per-token, so rotating forged tokens gain nothing
  // and a real holder is not locked out by someone else's guesses.
  if (await sharedRateLimited(null, 'sub-manage-get:' + slug, trustedClientIp(req.headers), 120, 3600_000))
    return NextResponse.json({error: 'Too many attempts. Try later.'}, {status: 429});
  const x = await findSub(slug, token);
  if (!x) return NextResponse.json({error: 'Link invalid'}, {status: 404});
  return NextResponse.json({subscription: view(x), storeName: x.store.name});
}
const S = z.object({token: z.string().min(10).max(200),
  op: z.enum(['pause', 'resume', 'skip', 'cancel', 'cancel_at_period_end']),
  reason: z.string().max(200).optional().default('')});
async function POSTHandler(req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const p = S.safeParse(await readJsonCapped(req,16384));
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
  // Transition allowlist: a manage token must never activate an unpaid
  // (pending_payment) or held (on_hold) subscription by "resuming" it,
  // pause an unpaid one into a resumable state, or skip its renewal
  // date forward. Pause/skip need a live subscription; resume needs a
  // paused one; cancel stays available from every non-terminal state
  // so customers can always stop future charges.
  const live = ['active', 'trialing'].includes(sub.status);
  let data: any;
  if (p.data.op === 'pause') {
    if (!live && sub.status !== 'paused')
      return NextResponse.json({error: 'This subscription cannot be paused right now.'}, {status: 400});
    data = {status: 'paused'};
  } else if (p.data.op === 'resume') {
    if (!live && sub.status !== 'paused')
      return NextResponse.json({error: 'This subscription cannot be resumed. Contact the store.'}, {status: 400});
    // dec29-next69: resume never moves nextRenewalAt. Pushing an overdue
    // date a full interval from now manufactured a free cycle (no renewal
    // order, cyclesDone unchanged, maxCycles/cancel-at-period-end evaded)
    // from live and paused alike; an overdue resumed sub is simply due,
    // so the sweep creates its renewal order. Skip is the deferral door.
    data = {status: sub.status === 'trialing' || (sub.trialEndsAt && new Date(sub.trialEndsAt) > new Date()) ? 'trialing' : 'active', cancelAtPeriodEnd: false}; // dec29-next57: paused trial resume par trial kho jata tha
  } else if (p.data.op === 'skip') {
    if (!live)
      return NextResponse.json({error: 'Only an active subscription can skip a cycle.'}, {status: 400});
    data = {nextRenewalAt: addInterval(sub.nextRenewalAt, sub.interval, sub.intervalCount), ...(sub.status === 'trialing' && sub.trialEndsAt ? {trialEndsAt: addInterval(sub.trialEndsAt, sub.interval, sub.intervalCount)} : {})}; // dec29-next57: skip par trial date purani reh jati thi
  } else {
    if (sub.minCycles && sub.cyclesDone < sub.minCycles)
      return NextResponse.json({error: `Minimum ${sub.minCycles} cycles — ${sub.cyclesDone} done. Contact the store to cancel earlier.`}, {status: 400});
    data = p.data.op === 'cancel'
      ? {status: 'cancelled', cancelReason: p.data.reason}
      : {cancelAtPeriodEnd: true, cancelReason: p.data.reason};
  }
  // CAS on the exact state read: a concurrent double-submit (skip
  // especially) wins once; the replay sees count 0 instead of
  // advancing the renewal date a second time.
  const r = await db.customerSubscription.updateMany({
    where: {id: sub.id, status: sub.status, nextRenewalAt: sub.nextRenewalAt,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd}, data});
  if (!r.count)
    return NextResponse.json({error: 'This subscription just changed. Reload and try again.'}, {status: 409});
  const updated = await db.customerSubscription.findUnique({where: {id: sub.id}});
  return NextResponse.json({ok: true, subscription: view({...x, sub: updated})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
