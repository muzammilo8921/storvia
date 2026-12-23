import { NextResponse } from 'next/server'; import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { clientIp } from '@/lib/rate-limit';
import { sharedRateLimited } from '@/lib/auth-guard';
import { normalizeCode, discountLabel, discountOfferLabel, discountTitle, resolveDiscounts, type CartLine } from '@/lib/discounts';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { assertStoreSellable } from '@/lib/tenant';

// Storefront discount preview: "Apply" at checkout shows the saving before
// the order is placed. Handles an entered code AND automatic discounts
// (no code = automatic-only probe), via the shared resolveDiscounts engine
// so preview and checkout agree. Preview only — usedCount is consumed in
// checkout's transaction, and checkout re-validates everything server-side.
const S = z.object({
  code: z.string().max(50).optional().default(''),
  codes: z.array(z.string().max(50)).max(5).optional().default([]),
  email: z.string().email().max(200).optional(),
  phone: z.string().max(30).optional(),
  country: z.string().max(100).optional(),
  shippingFee: z.number().min(0).max(100_000_000).optional(),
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
  if (await sharedRateLimited(null, 'discount:' + slug, clientIp(req.headers), 30, 3600_000)) return NextResponse.json({ error: 'Too many tries. Try later.' }, { status: 429 });

  const lines: CartLine[] = [];
  if (p.data.items?.length) {
    for (const item of p.data.items) {
      const prod = await prisma.product.findFirst({ where: { id: item.productId, storeId: store.id, status: 'active' }, include: { variants: true } });
      if (!prod) return NextResponse.json({ error: 'A product is unavailable.' }, { status: 400 });
      const variant = item.variantId ? prod.variants.find(v => v.id === item.variantId) : prod.variants[0];
      if (item.variantId && !variant) return NextResponse.json({ error: 'A product variant is unavailable.' }, { status: 400 });
      lines.push({ productId: prod.id, collectionId: prod.collectionId, price: variant ? variant.price : prod.price, quantity: item.quantity, compareAt: prod.compareAt });
    }
  } else if ((p.data.subtotal ?? 0) > 0) {
    lines.push({ productId: '', price: p.data.subtotal!, quantity: 1 });
  }
  const subtotal = Math.round(lines.reduce((a, l) => a + l.price * l.quantity, 0) * 100) / 100;
  const settings = { ...defaultSettings, ...parseJSON<any>(store.settings, {}) };
  const codes = [...new Set([p.data.code, ...(p.data.codes || [])].map(normalizeCode).filter(Boolean))].slice(0, 5);
  const code = codes[0] || '';
  const email = p.data.email?.toLowerCase();
  const [enteredList, automatics] = await Promise.all([
    codes.length ? prisma.discount.findMany({ where: { storeId: store.id, code: { in: codes } } }) : Promise.resolve([] as any[]),
    prisma.discount.findMany({ where: { storeId: store.id, method: 'automatic', active: true } }),
  ]);
  // First-order / per-customer context only when the shopper gave an email;
  // unknown stays undefined so preview doesn't falsely reject first-order codes.
  let firstOrder: boolean | undefined; const customerUses: Record<string, number> = {};
  if (email) {
    const [prior, redemptions] = await Promise.all([
      prisma.order.count({ where: { storeId: store.id, email, status: { notIn: ['cancelled', 'refunded', 'returned'] } } }),
      prisma.discountRedemption.findMany({ where: { storeId: store.id, OR: [{ email }, ...(p.data.phone ? [{ phone: p.data.phone }] : [])] }, select: { discountId: true }, take: 2000 }).catch(() => [] as any[]),
    ]);
    firstOrder = prior === 0;
    for (const r of redemptions as any[]) customerUses[r.discountId] = (customerUses[r.discountId] || 0) + 1;
  }
  const entered = (enteredList as any[])[0] || null;
  const candidates = [...(enteredList as any[]), ...automatics] as any[];
  const resolved = resolveDiscounts(candidates, lines, { email, phone: p.data.phone, country: p.data.country, firstOrder, customerUses }, { shippingFee: p.data.shippingFee });
  const applied = resolved.applied.map(a => ({
    code: a.discount.code || '', title: discountTitle(a.discount as any),
    label: discountOfferLabel(a.discount as any, settings.currency),
    automatic: a.discount.method === 'automatic', amount: a.amount, shippingAmount: a.shippingAmount,
  }));
  const badCode = codes.find(c => !applied.some(a => a.code === c) &&
    (!(enteredList as any[]).some((x: any) => x.code === c) ||
     resolved.dropped.find(d => (d.discount as any).code === c && d.reason !== 'combine')));
  if (badCode) {
    const code = badCode;
    const drop = resolved.dropped.find(d => (d.discount as any).code === code);
    const reason = (enteredList as any[]).some((x: any) => x.code === code) ? (drop?.reason || 'not_found') : 'not_found';
    const minOrder = drop && 'minOrder' in drop ? (drop as any).minOrder : undefined;
    const shortfall = reason === 'min_order' && minOrder != null
      ? Math.max(0, Math.round((minOrder - subtotal) * 100) / 100) : undefined;
    const error = shortfall != null
      ? `This code needs a minimum order of ${settings.currency} ${Number(minOrder).toLocaleString()}.`
      : (enteredList as any[]).length ? (drop?.message || 'Discount code is not valid.') : 'Discount code is not valid.';
    return NextResponse.json({ ok: false, code, subtotal, discount: 0, reason, minOrder, shortfall, currency: settings.currency, error }, { status: 400 });
  }
  if (!applied.length) {
    // Automatic-only probe with nothing eligible: a normal 200 "none", not an error.
    return NextResponse.json({ ok: false, code: '', subtotal, discount: 0, reason: 'none', currency: settings.currency });
  }
  const primary = applied.find(a => a.code === code) || applied[0];
  const discount = resolved.merchandiseDiscount;
  return NextResponse.json({
    ok: true, code: primary.code, title: primary.title, automatic: !code || applied.every(a => a.automatic),
    label: applied.map(a => a.label).join(' + '), type: entered?.type, value: entered?.value,
    subtotal, discount, shippingDiscount: resolved.shippingDiscount, applied, codes,
    dropped: resolved.dropped.filter(d => codes.includes((d.discount as any).code)).map(d => ({ code: (d.discount as any).code, reason: d.reason, message: d.message })),
    discountedSubtotal: Math.max(0, subtotal - discount),
    message: applied.map(a => a.automatic ? `${a.title} applied.` : `${a.code} applied.`).join(' '),
  });
}
