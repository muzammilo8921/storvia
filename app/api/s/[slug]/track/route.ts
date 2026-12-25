import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { getStore } from '@/lib/store';
import { orderNumberCandidates, toTrackedOrder } from '@/lib/order-tracking';
import {jsonRoute} from '@/lib/api-error';

// Order tracking (agent 88): order number + checkout email prove ownership.
// Response is the privacy-safe DTO from lib/order-tracking (no address/phone).
const S = z.object({ number: z.string().min(3).max(64), email: z.string().email().max(254) });

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getStore(slug).catch(() => null);
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Enter your order number and email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  if (await sharedRateLimited(req, 'track:' + slug, email, 20, 15 * 60_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const order = await prisma.order.findFirst({
    where: { storeId: store.id, number: { in: orderNumberCandidates(p.data.number) }, email },
    include: { items: true },
  });
  // Same message whether the number or the email is wrong (no enumeration).
  if (!order) return NextResponse.json({ error: 'Order not found. Check the order number and the email you used at checkout.' }, { status: 404 });
  return NextResponse.json({ order: toTrackedOrder(order, store.themeObj?.currency || 'Rs') });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
