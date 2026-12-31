import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { trustedClientIp } from '@/lib/auth-edge';
import { getStore } from '@/lib/store';
import { orderNumberCandidates, pickOrderCandidate, toTrackedOrder } from '@/lib/order-tracking';
import {jsonRoute} from '@/lib/api-error';
import { COURIERS, courierLabel, safeTrackingUrl } from '@/lib/notifications-center';
import { returnSettingsFromStore } from '@/lib/returns';
import { canonicalEmailIdentity } from '@/lib/email-identity';
import { foldPhoneDigits } from '@/lib/phone-identity';

// Order tracking: order number + checkout email OR mobile prove ownership
// (email-optional COD orders have no email — phone is their identity).
// Response is the privacy-safe DTO from lib/order-tracking (no address/phone).
const S = z.object({ number: z.string().min(3).max(64),
  email: z.string().email().max(254).optional(),
  phone: z.string().min(7).max(40).optional(), // dec31-next143 checkout phone had 40 hai, yahan 30 par wahi number ruk jata tha
  contact: z.string().min(7).max(254).optional() });

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStore(slug).catch(() => null);
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const p = S.safeParse(await readJsonCapped(req,16384));
  if (!p.success) return NextResponse.json({ error: 'Order number aur email ya mobile number likhein.' }, { status: 400 });
  const contact = String(p.data.contact || '').trim();
  const email = (p.data.email || (contact.includes('@') ? contact : '')).toLowerCase().trim();
  const phone = p.data.phone || (!contact.includes('@') ? contact : '');
  if (!email && !phone)
    return NextResponse.json({ error: 'Order number aur email ya mobile number likhein.' }, { status: 400 });
  // Normalize phone identity (03xx / +923xx / 923xx are one person):
  // format rotation must not mint fresh rate-limit buckets.
  const identity = email ? canonicalEmailIdentity(email) : ('phone:' + foldPhoneDigits(phone).replace(/\D/g, '').slice(-10)); // dec29-next57: alias/Urdu-digit rotations share the bucket
  // Per identity+IP strict, per-identity global ceiling higher:
  // identity-only let an attacker burn a victim's 20 tries and lock
  // them out of tracking their own order (429 victim lockout).
  if (await sharedRateLimited(req, 'track:' + slug, identity + '|' + trustedClientIp(req.headers), 20, 15 * 60_000)
    || await sharedRateLimited(null, 'track-id:' + slug, identity, 100, 15 * 60_000))
    // Retry-After matches the 15-min window: '60' sent shoppers back
  // into a still-closed bucket, and each retry hit extends the count.
  return NextResponse.json({ error: 'Bohat zyada koshishein ho gayi hain — kuch minute ruk kar dobara try karein.' }, { status: 429, headers: { 'Retry-After': '900' } });
  const digits = (v: string) => foldPhoneDigits(v).replace(/\D/g, '').slice(-10); // Urdu/Arabic/fullwidth digits = same phone
  // Alternate number spellings (SV-…, bare, imported #1001) can collide
  // across different orders in one store, and imported emails may be
  // mixed-case: fetch every candidate and match the contact in code
  // (case-insensitive email, last-10 phone) instead of findFirst +
  // exact-email where, which could 404 the real owner or pick the
  // wrong order. Draft orders are seller-internal until converted —
  // never trackable, even with the right contact.
  const candidates = await prisma.order.findMany({
    where: { storeId: store.id, number: { in: orderNumberCandidates(p.data.number) },
      status: { not: 'draft' } },
    include: { items: true }, take: 10,
  });
  // dec30-next81: exact typed spelling wins; ambiguous alternate
  // spellings fail closed instead of binding the first DB row.
  const order = pickOrderCandidate(candidates, p.data.number, o => email
    ? String(o.email || '').trim().toLowerCase() === email
    : !!(digits(o.phone || '') && digits(o.phone) === digits(phone)));
  // Same message whether the number or the contact is wrong (no enumeration).
  if (!order) return NextResponse.json({ error: 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.' }, { status: 404 });
  // Courier booking the seller recorded (manual AWB in their own courier
  // account): shopper finally sees it here, not only in the shipped email.
  // Fee/note/COD amount stay seller-side. A seller-pasted URL is only
  // linked when it is https; otherwise the courier's own tracking page.
  const booking = await (prisma as any).courierBooking.findFirst({
    where: { orderId: order.id, storeId: store.id, status: { not: 'cancelled' } },
    orderBy: { createdAt: 'desc' } }).catch(() => null);
  const courier = booking ? {
    label: courierLabel(String(booking.courier || 'other')),
    trackingNumber: String(booking.trackingNumber || '').slice(0, 100),
    // Stored rows re-filtered: loopback/userinfo tracking links fall
    // back to the courier's own tracking page.
    trackingUrl: safeTrackingUrl(String(booking.trackingUrl || '').trim().slice(0, 500))
      || (COURIERS.find(c => c.key === booking.courier)?.trackingPage || ''),
    status: String(booking.status || 'booked'),
  } : null;
  // Variant titles per ordered product, for a real same-product exchange
  // choice in the returns form (server validates the exact title).
  const productIds = [...new Set(order.items.map((i: any) => i.productId).filter(Boolean))] as string[];
  const variantOptionsByProduct: Record<string, string[]> = {};
  const kindByProduct: Record<string, any> = {};
  if (productIds.length) {
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, storeId: store.id },
      select: { id: true, kind: true, requiresShipping: true, variants: { where: { active: true }, select: { title: true }, orderBy: { position: 'asc' } } },
    }).catch(() => []);
    for (const pr of products as any[]) {
      variantOptionsByProduct[pr.id] = pr.variants.map((v: any) => String(v.title)).filter(Boolean);
      kindByProduct[pr.id] = pr;
    }
  }
  const rs = returnSettingsFromStore((store as any).settings);
  // dec28-next31: preorder total is only the advance — tracking COD
  // line said "is se zyada nahi" while balance waits at release.
  const preorderAgg = await (prisma as any).preorderReservation.aggregate({
    where: { storeId: store.id, orderId: order.id, status: { in: ['reserved', 'released'] } },
    _sum: { balanceDue: true }, _min: { releaseAt: true } }).catch(() => null);
  // Order's own currency (market orders), never the store default.
  return NextResponse.json({ order: toTrackedOrder(order,
    (order as any).currency === 'PKR' ? 'Rs' : ((order as any).currency || store.themeObj?.currency || 'Rs'),
    { courier, variantOptionsByProduct,
      // dec29-next49: sab items download/membership hon to parcel/rider
      // wording jhoot hai; product delete ho chuka ho to parcel wording
      // hi rehti hai (ghalat umeed se behtar hai).
      noShip: order.items.length > 0 && order.items.every((i: any) => {
        const pr = i.productId ? kindByProduct[i.productId] : null;
        return !!pr && (['digital', 'membership'].includes(pr.kind) || pr.requiresShipping === false);
      }),
      preorderBalance: preorderAgg?._sum?.balanceDue || 0,
      preorderReleaseAt: preorderAgg?._min?.releaseAt ? new Date(preorderAgg._min.releaseAt).toISOString() : null,
      returnOptions: { enabled: rs.enabled, selfServe: rs.selfServe,
        storeCreditEnabled: rs.storeCreditEnabled, exchangeEnabled: rs.exchangeEnabled } }) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
