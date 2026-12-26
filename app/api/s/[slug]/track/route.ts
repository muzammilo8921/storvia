import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { trustedClientIp } from '@/lib/auth-edge';
import { getStore } from '@/lib/store';
import { orderNumberCandidates, toTrackedOrder } from '@/lib/order-tracking';
import {jsonRoute} from '@/lib/api-error';

// Order tracking: order number + checkout email OR mobile prove ownership
// (email-optional COD orders have no email — phone is their identity).
// Response is the privacy-safe DTO from lib/order-tracking (no address/phone).
const S = z.object({ number: z.string().min(3).max(64),
  email: z.string().email().max(254).optional(),
  phone: z.string().min(7).max(30).optional(),
  contact: z.string().min(7).max(254).optional() });

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStore(slug).catch(() => null);
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Order number aur email ya mobile number likhein.' }, { status: 400 });
  const contact = String(p.data.contact || '').trim();
  const email = (p.data.email || (contact.includes('@') ? contact : '')).toLowerCase().trim();
  const phone = p.data.phone || (!contact.includes('@') ? contact : '');
  if (!email && !phone)
    return NextResponse.json({ error: 'Order number aur email ya mobile number likhein.' }, { status: 400 });
  // Normalize phone identity (03xx / +923xx / 923xx are one person):
  // format rotation must not mint fresh rate-limit buckets.
  const identity = email || ('phone:' + phone.replace(/\D/g, '').slice(-10));
  // Per identity+IP strict, per-identity global ceiling higher:
  // identity-only let an attacker burn a victim's 20 tries and lock
  // them out of tracking their own order (429 victim lockout).
  if (await sharedRateLimited(req, 'track:' + slug, identity + '|' + trustedClientIp(req.headers), 20, 15 * 60_000)
    || await sharedRateLimited(null, 'track-id:' + slug, identity, 100, 15 * 60_000))
    return NextResponse.json({ error: 'Bohat zyada koshishein ho gayi hain — kuch minute ruk kar dobara try karein.' }, { status: 429, headers: { 'Retry-After': '60' } });
  const digits = (v: string) => v.replace(/\D/g, '').slice(-10);
  const found = await prisma.order.findFirst({
    where: { storeId: store.id, number: { in: orderNumberCandidates(p.data.number) },
      ...(email ? { email } : {}) },
    include: { items: true },
  });
  const order = found && (email || (digits(found.phone || '') && digits(found.phone) === digits(phone))) ? found : null;
  // Same message whether the number or the contact is wrong (no enumeration).
  if (!order) return NextResponse.json({ error: 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.' }, { status: 404 });
  // Order's own currency (market orders), never the store default.
  return NextResponse.json({ order: toTrackedOrder(order,
    (order as any).currency === 'PKR' ? 'Rs' : ((order as any).currency || store.themeObj?.currency || 'Rs')) });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
