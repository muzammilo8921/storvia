import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { assertStoreWritable } from '@/lib/tenant';
import { COURIERS, COURIER_STATUSES, trackingInfoText, courierLabel } from '@/lib/notifications-center';
import { normalizeWhatsAppNumber, whatsappChatLink } from '@/lib/whatsapp';
import { sendStoreTemplate } from '@/lib/email-templates';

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
  return whatsappChatLink(order.phone,
    `Assalam-o-Alaikum ${order.name}, your order ${order.number} from ${storeName} is on its way.${info ? ` ${info}` : ''}`);
};

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const bookings = await (prisma as any).courierBooking.findMany({
    where: { orderId: id, storeId: c!.store.id }, orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({ ok: true, bookings, couriers: COURIERS, statuses: COURIER_STATUSES,
    whatsappLink: bookings[0] ? waLink(order, c!.store.name, bookings[0]) : waLink(order, c!.store.name, null) });
}

const Post = z.object({
  courier: z.enum(COURIERS.map(x => x.key) as [string, ...string[]]).default('other'),
  trackingNumber: z.string().max(80).default(''),
  trackingUrl: z.string().max(500).default(''),
  fee: z.coerce.number().min(0).max(1000000).default(0),
  note: z.string().max(300).default(''),
  markShipped: z.boolean().default(true),
  notifyCustomer: z.boolean().default(true),
});

export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const writable = assertStoreWritable(c!.store as any, { fulfil: true });
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  const p = Post.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid booking.' }, { status: 400 });
  const d = p.data;
  if (d.trackingUrl && !/^https:\/\//i.test(d.trackingUrl))
    return NextResponse.json({ error: 'Tracking link must start with https://' }, { status: 400 });
  if (['cancelled', 'refunded', 'returned'].includes(order!.status))
    return NextResponse.json({ error: `This order is ${order!.status} and cannot be booked.` }, { status: 409 });

  const booking = await (prisma as any).courierBooking.create({
    data: { storeId: c!.store.id, orderId: id, courier: d.courier,
      trackingNumber: d.trackingNumber.trim(), trackingUrl: d.trackingUrl.trim(),
      status: 'booked', codAmount: order!.paymentMethod === 'cod' ? order!.total : 0,
      fee: d.fee, note: d.note.trim() },
  });
  let shipped = false;
  if (d.markShipped && ['pending', 'confirmed'].includes(order!.status)) {
    const r = await prisma.order.updateMany({
      where: { id, storeId: c!.store.id, status: order!.status }, data: { status: 'shipped' } });
    shipped = r.count > 0;
  }
  let emailed = false;
  if (d.notifyCustomer && order!.email) {
    const r: any = await sendStoreTemplate(c!.store as any, 'order_shipped', order!.email, {
      customer_name: order!.name, order_number: order!.number,
      order_total: `${order!.currency || 'Rs'} ${order!.total}`,
      payment_method: order!.paymentMethod, tracking_info: trackingInfoText(booking),
    }).catch(() => null);
    emailed = !!r?.ok;
  }
  await logActivity(c!.user.email, 'courier.book',
    `${slug} ${order!.number} ${courierLabel(d.courier)} ${booking.trackingNumber || 'no-tracking'}`);
  return NextResponse.json({ ok: true, booking, shipped, emailed,
    whatsappLink: waLink(order, c!.store.name, booking) });
}

const Patch = z.object({
  bookingId: z.string().min(1),
  status: z.enum(COURIER_STATUSES),
  trackingNumber: z.string().max(80).optional(),
  fee: z.coerce.number().min(0).max(1000000).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { error, c, order } = await load(slug, id); if (error) return error;
  const writable = assertStoreWritable(c!.store as any, { fulfil: true });
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  const p = Patch.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid update.' }, { status: 400 });
  const r = await (prisma as any).courierBooking.updateMany({
    where: { id: p.data.bookingId, orderId: id, storeId: c!.store.id },
    data: { status: p.data.status,
      ...(p.data.trackingNumber !== undefined ? { trackingNumber: p.data.trackingNumber.trim() } : {}),
      ...(p.data.fee !== undefined ? { fee: p.data.fee } : {}) },
  });
  if (r.count === 0) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  // Delivered courier status mirrors onto the order (never backwards).
  if (p.data.status === 'delivered' && order!.status === 'shipped')
    await prisma.order.updateMany({ where: { id, storeId: c!.store.id, status: 'shipped' }, data: { status: 'delivered' } });
  await logActivity(c!.user.email, 'courier.status', `${slug} ${order!.number} ${p.data.status}`);
  const booking = await (prisma as any).courierBooking.findUnique({ where: { id: p.data.bookingId } });
  return NextResponse.json({ ok: true, booking });
}
