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
import {appendOrderTimeline,canOrderTransition} from '@/lib/order-detail';
import {activatePurchases} from '@/lib/product-types-server';
import {awardOrderLoyaltyEarn} from '@/lib/loyalty';
import {emitWebhook,orderWebhookData} from '@/lib/webhooks-out';
import {sendPurchaseCapiForPaidOrder} from '@/lib/meta-pixel';
import {parseJSON} from '@/lib/utils';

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
/** dec31-next131: courier status is not a bare-status side door around
 *  the seller order PATCH. Mirroring onto the order only happens for a
 *  transition that PATCH itself allows a fulfilment member
 *  (canOrderTransition, no admin extras: confirmed->shipped,
 *  ready/shipped->delivered — never pending->shipped/delivered, never
 *  shipped->returned), CAS-pinned on the read status, with timeline,
 *  digital/membership activation, loyalty earn, CAPI, webhook and the
 *  delivered email the PATCH runs. Returned (RTO) never mirrors: it is
 *  a terminal money state owned by seller cancel/returns (restock,
 *  refund-due, grant revoke, loyalty reverse) — the booking records
 *  the courier outcome and shopper tracking already says the store
 *  will update the order. Returns the warning text ('' when clean). */
async function mirrorOrderStatus(c: any, order: any, to: string, req: Request, slug: string) {
  if (!canOrderTransition(order.status, to, false)) return { mirrored: false, warning: '' };
  const r = await prisma.order.updateMany({
    where: { id: order.id, storeId: c.store.id, status: order.status },
    data: { status: to, ...(to === 'delivered' && !order.deliveredAt ? { deliveredAt: new Date() } : {}),
      timeline: appendOrderTimeline(order.timeline,
        { kind: 'status', body: `Status ${order.status} -> ${to} (courier)`, actor: c.user.email }) } as any });
  if (r.count === 0) return { mirrored: false, warning: '' };
  let warning = '';
  const fail = async (label: string, fn: () => Promise<any>) => {
    try { await fn(); } catch (e: any) {
      warning = (warning ? warning + ' ' : '') + label;
      await logActivity(c.user.email, 'order.activation_failed',
        `${slug} ${order.number} courier-${to}: ${e?.message || ''}`).catch(() => {});
    }
  };
  await fail('Digital/membership activation failed — retry by saving the order status again.',
    () => activatePurchases(order.id, { paid: true, origin: new URL(req.url).origin }));
  const items = await prisma.orderItem.findMany({ where: { orderId: order.id } }).catch(() => []);
  await fail('Loyalty/CAPI update failed — save the order status again to retry.', async () => {
    await awardOrderLoyaltyEarn(order.id);
    await sendPurchaseCapiForPaidOrder(parseJSON<any>(c.store.settings, {}),
      { ...order, status: to, productIds: items.map((i: any) => i.productId).filter(Boolean) });
  });
  emitWebhook(c.store.id, 'order.updated',
    orderWebhookData({ ...order, status: to, items })).catch(() => {});
  if (to === 'delivered' && order.email)
    sendStoreTemplate(c.store as any, 'order_delivered', order.email, {
      customer_name: order.name, order_number: order.number,
      order_total: `${order.currency || 'Rs'} ${order.total}`,
      payment_method: order.paymentMethod, tracking_info: '',
    }, { idempotencyKey: `order:${order.id}:status:delivered` }).catch(() => {});
  return { mirrored: true, warning };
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
  if (order!.status === 'draft')
    return NextResponse.json({ error: 'This is a draft order — convert it to an order before courier booking.' }, { status: 409 });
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
  // Mark-shipped mirrors only a PATCH-legal transition (confirmed ->
  // shipped). A pending order keeps its booking but stays pending
  // until confirmed — and gets no "shipped" email for a parcel the
  // order does not yet say has shipped.
  let shipped = false; let warning = '';
  if (d.markShipped) {
    const m = await mirrorOrderStatus(c, order, 'shipped', req, slug);
    shipped = m.mirrored; warning = m.warning;
  }
  const shipNotice = shipped || order!.status === 'shipped';
  let emailed = false; let emailQueued = false; let emailRateLimited = false;
  // Each new tracking number mints a fresh idempotency key, so plain
  // staff could mail the customer unbounded "shipped" notices for one
  // order. Cap notices per order (durable); the booking itself still
  // saves, only the email is skipped and reported.
  if (d.notifyCustomer && order!.email && shipNotice) {
    const { sharedRateLimited } = await import('@/lib/auth-guard');
    emailRateLimited = await sharedRateLimited(null, 'courier-notify', id, 10, 3600_000);
  }
  if (d.notifyCustomer && order!.email && shipNotice && !emailRateLimited) {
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
    ...(warning ? { warning } : {}),
    emailSkipped: d.notifyCustomer && !emailed && !emailQueued
      ? (!shipNotice ? 'not-shipped' : emailRateLimited ? 'rate-limited' : order!.email ? 'mail-not-sent' : 'no-customer-email') : '',
    whatsappLink: waLink({ ...order, status: shipped ? 'shipped' : order!.status }, c!.store.name, booking) });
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
  // Delivered mirrors only a PATCH-legal transition (ready/shipped ->
  // delivered, with deliveredAt + side effects — see
  // mirrorOrderStatus). Pending/confirmed parcels recorded delivered
  // here leave the order for the seller to confirm/ship/deliver, so
  // activation/loyalty/webhook/email are never skipped. Returned
  // (RTO) never mirrors: terminal money state owned by seller
  // cancel/returns (restock + refund-due), not a courier status pick
  // by any fulfilment member.
  let mirrored = false; let warning = '';
  if (p.data.status === 'delivered') {
    const m = await mirrorOrderStatus(c, order, 'delivered', req, slug);
    mirrored = m.mirrored; warning = m.warning;
  }
  await logActivity(c!.user.email, 'courier.status', `${slug} ${order!.number} ${p.data.status}`,
    { storeId: c!.store.id, resource: 'orders', resourceId: id });
  const booking = await (prisma as any).courierBooking.findUnique({ where: { id: p.data.bookingId } });
  return NextResponse.json({ ok: true, booking,
    orderStatus: mirrored ? 'delivered' : order!.status,
    ...(warning ? { warning } : {}),
    whatsappLink: waLink({ ...order, status: mirrored ? 'delivered' : order!.status }, c!.store.name, booking) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const PATCH=jsonRoute(PATCHHandler);
