import { NextResponse } from 'next/server';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { assertStoreWritable } from '@/lib/tenant';
import { COURIERS, COURIER_STATUSES, trackingInfoText, courierLabel, safeTrackingUrl } from '@/lib/notifications-center';
import { normalizeWhatsAppNumber, whatsappChatLink } from '@/lib/whatsapp';
import { sendStoreTemplate } from '@/lib/email-templates';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

// Courier booking basics: manual booking record for an order. The seller
// books in their own courier account and pastes the tracking/AWB number —
// Storvia does not book via courier APIs yet and never fakes a booking.
// Booking can mark the order shipped and email the customer the tracking
// info (order_shipped template); a wa.me link is returned for one-tap
// WhatsApp updates.
async function load(slug: string, id: string) {
  const c = await requireStore(slug);
  if (!c) return { error: NextResponse.json({ error: 'Not allowed' }, { status: 403 }) };
  const order = await prisma.order.findFirst({ where: { id, storeId: c.store.id } });
  if (!order) return { error: NextResponse.json({ error: 'Order not found.' }, { status: 404 }) };
  return { c, order };
}
const waLink = (order: any, storeName: string, booking: any) => {
  if (!normalizeWhatsAppNumber(order.phone)) return null;
  const info = trackingInfoText(booking);
  // Wording must match reality: no booking / delivered / returned is not
  // "on its way". This is a seller-tapped wa.me link, never auto-sent.
  const status = booking?.status || order.status;
  const line = status === 'delivered' ? 'has been delivered. Shukriya for shopping with us!'
    : status === 'returned' ? 'was returned to us — please reply here so we can help.'
    : status === 'cancelled' ? 'booking was cancelled — please reply here so we can help.'
    : booking ? 'is on its way.'
    : 'update: please reply here if you need any help with it.';
  return whatsappChatLink(order.phone,
    `Assalam-o-Alaikum ${order.name}, your order ${order.number} from ${storeName} ${line}${info && booking ? ` ${info}` : ''}`);
};

async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const bookings = await (prisma as any).courierBooking.findMany({
    where: { orderId: id, storeId: c!.store.id }, orderBy: { createdAt: 'desc' }, take: 100,
  });
  return NextResponse.json({ ok: true, bookings, couriers: COURIERS, statuses: COURIER_STATUSES,
    orderStatus: order.status, currency: order.currency || 'PKR', hasEmail: !!order.email,
    whatsappLink: bookings[0] ? waLink(order, c!.store.name, bookings[0]) : waLink(order, c!.store.name, null) });
}

const Post = z.object({
  courier: z.enum(COURIERS.map(x => x.key) as [string, ...string[]]).default('other'),
  trackingNumber: z.string().max(80).default(''),
  trackingUrl: z.string().max(500).default(''),
  fee: strictNumber(z.number().min(0).max(1000000).default(0)),
  note: z.string().max(300).default(''),
  markShipped: z.boolean().default(true),
  notifyCustomer: z.boolean().default(true),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const writable = assertStoreWritable(c!.store as any, { fulfil: true });
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  const p = Post.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid booking.' }, { status: 400 });
  const d = p.data;
  if (d.trackingUrl.trim() && !safeTrackingUrl(d.trackingUrl))
    return NextResponse.json({ error: 'Tracking link must be a public https:// URL.' }, { status: 400 });
  if (['cancelled', 'refunded', 'returned', 'delivered'].includes(order!.status))
    return NextResponse.json({ error: `This order is ${order!.status} and cannot be booked.` }, { status: 409 });
  // Idempotent retry: same courier + tracking number already saved for this
  // order (double-tap, lost response, network retry) returns the existing
  // booking — no duplicate row and no second tracking email to the customer.
  const trackingNumber = d.trackingNumber.trim();
  if (trackingNumber) {
    const existing = await (prisma as any).courierBooking.findFirst({
      where: { orderId: id, storeId: c!.store.id, courier: d.courier, trackingNumber, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return NextResponse.json({ ok: true, booking: existing, duplicate: true,
      shipped: false, emailed: false, whatsappLink: waLink(order, c!.store.name, existing) });
  }
  // Bound rows per order: staff could mint unbounded bookings (each a
  // fresh tracking-email idempotency key; mail itself is capped above).
  const bookingCount = await (prisma as any).courierBooking.count(
    { where: { orderId: id, storeId: c!.store.id } });
  if (bookingCount >= 50)
    return NextResponse.json({ error: 'Too many courier bookings for this order (50).' }, { status: 409 });
  const booking = await (prisma as any).courierBooking.create({
    data: { storeId: c!.store.id, orderId: id, courier: d.courier,
      trackingNumber, trackingUrl: d.trackingUrl.trim(),
      status: 'booked', codAmount: order!.paymentMethod === 'cod' ? order!.total : 0,
      fee: d.fee, note: d.note.trim() },
  });
  let shipped = false;
  if (d.markShipped && ['pending', 'confirmed'].includes(order!.status)) {
    const r = await prisma.order.updateMany({
      where: { id, storeId: c!.store.id, status: order!.status }, data: { status: 'shipped' } });
    shipped = r.count > 0;
  }
  let emailed = false; let emailQueued = false; let emailRateLimited = false;
  // Each new tracking number mints a fresh idempotency key, so plain
  // staff could mail the customer unbounded "shipped" notices for one
  // order. Cap notices per order (durable); the booking itself still
  // saves, only the email is skipped and reported.
  if (d.notifyCustomer && order!.email) {
    const { sharedRateLimited } = await import('@/lib/auth-guard');
    emailRateLimited = await sharedRateLimited(null, 'courier-notify', id, 10, 3600_000);
  }
  if (d.notifyCustomer && order!.email && !emailRateLimited) {
    const r: any = await sendStoreTemplate(c!.store as any, 'order_shipped', order!.email, {
      customer_name: order!.name, order_number: order!.number,
      order_total: `${order!.currency || 'Rs'} ${order!.total}`,
      payment_method: order!.paymentMethod, tracking_info: trackingInfoText(booking),
    }, { idempotencyKey: `order:${id}:shipped:${trackingNumber || ''}` }).catch(() => null);
    // Outbox: 'queued' is durably stored for retry, not yet delivered —
    // report it separately instead of claiming the customer was emailed.
    emailed = !!r?.sent; emailQueued = !!r?.queued && !r?.sent;
  }
  await logActivity(c!.user.email, 'courier.book',
    `${slug} ${order!.number} ${courierLabel(d.courier)} ${booking.trackingNumber || 'no-tracking'}`,
    { storeId: c!.store.id, resource: 'orders', resourceId: id });
  return NextResponse.json({ ok: true, booking, shipped, emailed, emailQueued,
    emailSkipped: d.notifyCustomer && !emailed && !emailQueued
      ? (emailRateLimited ? 'rate-limited' : order!.email ? 'mail-not-sent' : 'no-customer-email') : '',
    whatsappLink: waLink(order, c!.store.name, booking) });
}

const Patch = z.object({
  bookingId: z.string().min(1),
  status: z.enum(COURIER_STATUSES),
  trackingNumber: z.string().max(80).optional(),
  fee: strictNumber(z.number().min(0).max(1000000).optional()),
});

async function PATCHHandler(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const writable = assertStoreWritable(c!.store as any, { fulfil: true });
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  const p = Patch.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid update.' }, { status: 400 });
  const current = await (prisma as any).courierBooking.findFirst({
    where: { id: p.data.bookingId, orderId: id, storeId: c!.store.id } });
  if (!current) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  // No backwards moves: a delivered/cancelled/returned parcel cannot be
  // rewound to 'booked' (it also mirrored the order to delivered).
  const FLOW = ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'];
  const from = FLOW.indexOf(current.status), to = FLOW.indexOf(p.data.status);
  const allowed = p.data.status === current.status
    || (to >= 0 && from >= 0 && to > from)
    || (['cancelled', 'returned'].includes(p.data.status) && current.status !== 'delivered'
        && !['cancelled', 'returned'].includes(current.status));
  if (!allowed) return NextResponse.json(
    { error: `Courier status cannot go from ${current.status.replace(/_/g, ' ')} to ${p.data.status.replace(/_/g, ' ')}. Save a new booking instead.` },
    { status: 409 });
  // Pin the status the transition was validated against: concurrent
  // delivered-vs-cancelled both passed the read check and last-writer
  // won, leaving booking and mirrored order status contradicting.
  const r = await (prisma as any).courierBooking.updateMany({
    where: { id: p.data.bookingId, orderId: id, storeId: c!.store.id, status: current.status },
    data: { status: p.data.status,
      ...(p.data.trackingNumber !== undefined ? { trackingNumber: p.data.trackingNumber.trim() } : {}),
      ...(p.data.fee !== undefined ? { fee: p.data.fee } : {}) },
  });
  if (r.count === 0) return NextResponse.json({ error: 'Booking just changed. Reload and try again.' }, { status: 409 });
  // Courier outcome mirrors onto the order (never backwards, never over a
  // cancelled/refunded order). Delivered also stamps deliveredAt (COD
  // collection / returns window depend on it) even when the seller never
  // marked the order shipped first. Returned (RTO) mirrors from shipped.
  if (p.data.status === 'delivered' && ['pending', 'confirmed', 'ready_for_pickup', 'shipped'].includes(order!.status))
    await prisma.order.updateMany({ where: { id, storeId: c!.store.id, status: order!.status },
      data: { status: 'delivered', ...((order as any).deliveredAt ? {} : { deliveredAt: new Date() }) } });
  if (p.data.status === 'returned' && order!.status === 'shipped')
    await prisma.order.updateMany({ where: { id, storeId: c!.store.id, status: 'shipped' }, data: { status: 'returned' } });
  await logActivity(c!.user.email, 'courier.status', `${slug} ${order!.number} ${p.data.status}`,
    { storeId: c!.store.id, resource: 'orders', resourceId: id });
  const booking = await (prisma as any).courierBooking.findUnique({ where: { id: p.data.bookingId } });
  return NextResponse.json({ ok: true, booking,
    whatsappLink: waLink(order, c!.store.name, booking) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const PATCH=jsonRoute(PATCHHandler);
