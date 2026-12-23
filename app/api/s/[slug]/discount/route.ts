import { NextResponse } from 'next/server'; import { z } from 'zod';
import { prisma } from '@/lib/prisma'; import { rateLimit } from '@/lib/auth';
import { clientIp } from '@/lib/rate-limit';
import { evaluateDiscount, normalizeCode, discountLabel } from '@/lib/discounts';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { assertStoreSellable } from '@/lib/tenant';

// Storefront coupon preview: "Apply" at checkout shows the saving before the
// order is placed. Preview only — usedCount is consumed in checkout's
// transaction, and checkout re-validates everything server-side.
const S = z.object({
  code: z.string().min(2).max(50),
  // Preferred: cart lines, subtotal recomputed from DB prices (tamper-proof).
  items: z.array(z.object({ productId: z.string(), variantId: z.string().optional(), quantity: z.number().int().min(1).max(99) })).max(50).optional(),
  // Fallback for simple carts; preview-only, never trusted at order time.
  subtotal: z.number().min(0).max(100_000_000).optional(),
});
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const sellable = assertStoreSellable(store as any);
  if (!sellable.ok) return NextResponse.json({ error: sellable.error }, { status: sellable.status });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Enter a discount code.' }, { status: 400 });
  // Per shopper IP, not per store: the old slug-only bucket gave the WHOLE
  // store 30 previews/hour, so one guesser (or a busy hour, incl. the live
  // cart re-checks) locked every other customer out. Same pattern as gift-card.
  if (!rateLimit('discount:' + slug + ':' + clientIp(req.headers), 30, 3600_000)) return NextResponse.json({ error: 'Too many tries. Try later.' }, { status: 429 });

  let subtotal = p.data.subtotal ?? 0;
  if (p.data.items?.length) {
    subtotal = 0;
    for (const item of p.data.items) {
      const prod = await prisma.product.findFirst({ where: { id: item.productId, storeId: store.id, status: 'active' }, include: { variants: true } });
      if (!prod) return NextResponse.json({ error: 'A product is unavailable.' }, { status: 400 });
      const variant = item.variantId ? prod.variants.find(v => v.id === item.variantId) : prod.variants[0];
      if (item.variantId && !variant) return NextResponse.json({ error: 'A product variant is unavailable.' }, { status: 400 });
      subtotal += (variant ? variant.price : prod.price) * item.quantity;
    }
  }
  const code = normalizeCode(p.data.code);
  const disc = await prisma.discount.findFirst({ where: { storeId: store.id, code } });
  const ev = evaluateDiscount(disc, subtotal);
  const settings = { ...defaultSettings, ...parseJSON<any>(store.settings, {}) };
  if (!ev.ok) {
    // Min-order: tell the shopper the currency amount AND how much more to
    // add, instead of a bare number they have to do maths against.
    const shortfall = ev.reason === 'min_order' && ev.minOrder != null
      ? Math.max(0, Math.round((ev.minOrder - subtotal) * 100) / 100) : undefined;
    const error = shortfall != null
      ? `This code needs a minimum order of ${settings.currency} ${ev.minOrder!.toLocaleString()}.`
      : ev.message;
    return NextResponse.json({ ok: false, code, subtotal, discount: 0, reason: ev.reason, minOrder: ev.minOrder, shortfall, currency: settings.currency, error }, { status: 400 });
  }
  return NextResponse.json({
    ok: true, code, label: discountLabel(disc!, settings.currency), type: disc!.type, value: disc!.value,
    subtotal, discount: ev.amount, discountedSubtotal: Math.max(0, subtotal - ev.amount), message: ev.message,
  });
}
