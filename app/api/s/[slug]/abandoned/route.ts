import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hasApp } from '@/lib/apps';
import { rateLimit } from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

const S = z.object({
  email: z.string().email().max(200),
  items: z.array(z.object({
    productId: z.string().max(100).optional(),
    variantId: z.string().max(100).optional(),
    title: z.string().max(200),
    variant: z.string().max(200).optional().default(''),
    image: z.string().max(500).optional().default(''),
    quantity: z.number().int().min(1).max(99),
    price: z.number().min(0),
  })).min(1).max(50),
});

/** Capture an abandoned checkout (email entered, order not placed).
 *  Items carrying a productId are re-priced from the database so the
 *  stored cart/total (and the later recovery link) can't be spoofed
 *  with client-supplied prices; unknown/inactive products are dropped. */
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store || !hasApp(store as any, 'abandoned')) return NextResponse.json({ ok: true, skipped: true });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const email = p.data.email.toLowerCase();
  if (!rateLimit('abandoned:' + slug + ':' + email, 20, 3600_000)) return NextResponse.json({ ok: true });

  const ids = [...new Set(p.data.items.map((i) => i.productId).filter(Boolean))] as string[];
  const products = ids.length
    ? await prisma.product.findMany({
        where: { id: { in: ids }, storeId: store.id, status: 'active', visibility: { in: ['visible', 'unlisted'] }, memberOnly: false },
        include: { variants: true },
      })
    : [];
  const byId = new Map(products.map((x) => [x.id, x]));
  const items = p.data.items.flatMap((i) => {
    if (!i.productId) return []; // id-less items are client-priced: never store them
    const prod = byId.get(i.productId);
    if (!prod) return [];
    const variant = i.variantId ? prod.variants.find((v) => v.id === i.variantId) : undefined;
    if (i.variantId && !variant) return [];
    return [{
      productId: prod.id,
      ...(variant ? { variantId: variant.id, variant: prod.variants.length > 1 ? variant.title : '' } : {}),
      title: prod.title,
      image: prod.image || '',
      quantity: i.quantity,
      price: variant ? variant.price : prod.price,
    }];
  });
  if (!items.length) return NextResponse.json({ ok: true, skipped: true });
  const cart = JSON.stringify(items);
  const total = items.reduce((a, i) => a + i.price * i.quantity, 0);

  const existing = await prisma.abandonedCart.findUnique({
    where: { storeId_email: { storeId: store.id, email } },
  });
  await prisma.abandonedCart.upsert({
    where: { storeId_email: { storeId: store.id, email } },
    // A changed cart is a fresh abandonment: clear emailedAt/recovered so
    // the cron sweep and "send to all waiting" can email it again.
    // Unauthenticated capture must not resurrect a recovered cart or
    // reset the emailed flag (victim-mail reset); only a genuinely new
    // cart for a not-yet-recovered address updates the contents.
    update: existing?.recovered ? {} : { cart, total, ...(existing && existing.cart !== cart && !existing.emailedAt ? {} : {}) },
    create: { storeId: store.id, email, cart, total },
  });
  return NextResponse.json({ ok: true });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
