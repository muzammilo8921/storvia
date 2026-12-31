import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { trustedClientIp } from '@/lib/auth-edge';
import { getStore } from '@/lib/store';
import { orderNumberCandidates, pickOrderCandidate } from '@/lib/order-tracking';
import { createReturnCase, ReturnError } from '@/lib/returns-server';
import {jsonRoute} from '@/lib/api-error';
import {canonicalEmailIdentity} from '@/lib/email-identity';
import {foldPhoneDigits} from '@/lib/phone-identity';
export const dynamic = 'force-dynamic';
// Customer self-serve returns (jan: track page, order + email/phone verify).
// Same error whether number or contact is wrong — no enumeration.
const Line = z.object({ orderItemId: z.string().min(1), qty: z.number().int().min(0).max(999),
  exchangeProductId: z.string().optional().default(''),
  exchangeVariant: z.string().max(200).optional().default(''),
  exchangeQty: z.number().int().min(0).max(999).optional() });
const Body = z.object({
  number: z.string().min(3).max(64),
  email: z.string().email().max(254).optional(),
  // dec31-next143: order wala phone 40 tak save hota hai (next142) —
  // yahan 30 par wahi number return request ko generic error mein
  // phansa deta tha. Had checkout wali hi rakhein.
  phone: z.string().min(7).max(40).optional(),
  kind: z.enum(['return', 'exchange', 'refund_only', 'cancel_request']).default('return'),
  outcome: z.enum(['refund', 'store_credit', 'exchange']).default('refund'),
  reasonCode: z.string().max(40).optional().default('other'),
  reasonNote: z.string().max(500).optional().default(''),
  photoUrl: z.string().max(500).optional().default(''),
  returnTracking: z.string().max(100).optional().default(''),
  lines: z.array(Line).min(1).max(50),
});
async function verifiedOrder(req: Request, slug: string, number: string, email?: string, phone?: string) {
  const store = await getStore(slug).catch(() => null);
  if (!store) return { error: NextResponse.json({ error: 'Store not found' }, { status: 404 }) };
  const digits = (s: string) => foldPhoneDigits(s).replace(/\D/g, '').slice(-10);
  // Durable shared limits (the old in-memory per-instance bucket reset
  // per server and phone-format rotation — 03xx/+923xx/923xx — minted
  // fresh buckets). Identity is normalized; identity+IP is strict, the
  // identity-global ceiling is higher so an attacker cannot lock the
  // real customer out of order help (same shape as the track route).
  // Trailing dot = same mailbox: PUT takes a raw email (no zod), and
  // the order match is email OR phone — rotating a@gmail.com. / .. /
  // ... minted fresh rate buckets while guessing the phone leg.
  const normEmail = (e: string) => e.toLowerCase().trim().replace(/\.+$/, '');
  const identity = email ? canonicalEmailIdentity(email) : 'phone:' + digits(phone || ''); // dec29-next57: alias rotations share the bucket
  if (await sharedRateLimited(req, 'returns:' + slug, identity + '|' + trustedClientIp(req.headers), 10, 15 * 60_000)
    || await sharedRateLimited(null, 'returns-id:' + slug, identity, 50, 15 * 60_000))
    return { error: NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429, headers: { 'Retry-After': '900' } }) };
  // Alternate number spellings (SV-…, bare, imported #1001) may collide
  // across orders: match the contact among all candidates. Draft
  // orders are seller-internal until converted — not order-helpable.
  const candidates: any[] = await (prisma as any).order.findMany({
    where: { storeId: store.id, number: { in: orderNumberCandidates(number) },
      status: { not: 'draft' } },
    include: { items: true, returnCases: { include: { lines: true, refunds: true }, orderBy: { createdAt: 'desc' } } },
    take: 10,
  });
  // dec30-next81: exact typed spelling wins; an email proof for one
  // candidate plus a phone proof for another is ambiguity, not proof.
  const order: any = pickOrderCandidate(candidates, number, (o: any) =>
    !!(email && normEmail(String(o.email || '')) === normEmail(email))
    || !!(phone && digits(o.phone || '') && digits(o.phone) === digits(phone)));
  const ok = !!order;
  if (!ok) return { error: NextResponse.json(
    { error: 'Order not found. Check the order number and the email/phone you used at checkout.' }, { status: 404 }) };
  return { store, order };
}
const publicCase = (c: any) => ({ number: c.number, kind: c.kind, status: c.status,
  outcome: c.outcome, reasonCode: c.reasonCode, instructions: c.instructions,
  declineReason: c.declineReason, balanceDueMinor: c.balanceDueMinor,
  createdAt: c.createdAt,
  lines: (c.lines || []).map((l: any) => ({ title: l.title, variant: l.variant,
    qtyRequested: l.qtyRequested, qtyReceived: l.qtyReceived })),
  refunds: (c.refunds || []).map((r: any) => ({ amountMinor: r.amountMinor,
    currency: r.currency, method: r.method, status: r.status,
    storeCreditCode: r.method === 'store_credit' && r.status === 'paid' ? r.storeCreditCode : '' })) });
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = Body.safeParse(await readJsonCapped(req,65536));
  if (!p.success || (!p.data.email && !p.data.phone))
    return NextResponse.json({ error: 'Enter your order number, email or phone, and choose items.' }, { status: 400 });
  const v: any = await verifiedOrder(req, slug, p.data.number, p.data.email, p.data.phone);
  if (v.error) return v.error;
  // Suspended store: status lookup (PUT) stays, but no new case is
  // created into a store whose seller cannot act on it. Verified-order
  // first, so this is not an existence oracle.
  if (v.store.status !== 'active')
    return NextResponse.json({ error: 'This store is temporarily unavailable. Contact support for help with your order.' }, { status: 403 });
  try {
    const created = await createReturnCase({ store: v.store, orderId: v.order.id,
      createdBy: 'customer', kind: p.data.kind, outcome: p.data.outcome,
      reasonCode: p.data.reasonCode, reasonNote: p.data.reasonNote,
      photoUrl: p.data.photoUrl, returnTracking: p.data.returnTracking,
      lines: p.data.lines.filter(l => l.qty > 0) });
    return NextResponse.json({ ok: true, case: publicCase(created) });
  } catch (e: any) {
    if (e instanceof ReturnError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('[customer returns]', e);
    return NextResponse.json({ error: 'Could not send your request. Try again.' }, { status: 500 });
  }
}
// Status lookup for the customer's own cases.
async function PUTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const body = (await readJsonCapped(req,65536)) ?? {};
  // Same caps as POST: unbounded strings here fed the limiter hash and
  // the candidate-number DB query with attacker-sized input.
  const num=String(body?.number||'').slice(0,64);
  const em=body?.email?String(body.email).slice(0,254):undefined;
  const ph=body?.phone?String(body.phone).slice(0,30):undefined;
  if(num.length<3||(!em&&!ph))
    return NextResponse.json({ error: 'Order not found. Check the order number and the email/phone you used at checkout.' }, { status: 404 });
  const v: any = await verifiedOrder(req, slug, num, em, ph);
  if (v.error) return v.error;
  return NextResponse.json({ ok: true, cases: (v.order.returnCases || []).map(publicCase),
    items: v.order.items.map((i: any) => ({ id: i.id, title: i.title, variant: i.variant,
      price: i.price, quantity: i.quantity })) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
export const PUT=jsonRoute(PUTHandler);
