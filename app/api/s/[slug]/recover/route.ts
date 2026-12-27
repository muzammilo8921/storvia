import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { trustedClientIp } from '@/lib/auth-edge';
import { parseCartItems, verifyRecoveryToken } from '@/lib/abandoned-cart';
import {jsonRoute} from '@/lib/api-error';
import {liveProductWhere} from '@/lib/products';
import {emailIsMember} from '@/lib/member-access';
import {assertStoreSellable} from '@/lib/tenant';

export const dynamic = 'force-dynamic';

/** Resolve a signed recovery-email link to live cart items.
 *  Prices/stock are re-read from the database; deleted, inactive or
 *  sold-out items are dropped and quantities clamped to stock. */
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const token = new URL(req.url).searchParams.get('t') || '';
  // Shared limiter: token-prefix key alone let rotating forged tokens
  // mint fresh buckets; the limiter's per-IP bucket bounds the flood,
  // and keying by token+IP keeps one holder from locking out another.
  if (await sharedRateLimited(req, 'recover:' + slug,
    token.slice(0, 24) + '|' + trustedClientIp(req.headers), 30, 3600_000))
    return NextResponse.json({ error: 'Too many attempts.' }, { status: 429 });
  const v = verifyRecoveryToken(token);
  if (!v) return NextResponse.json({ error: 'This recovery link is invalid or expired.' }, { status: 400 });
  const store = await prisma.store.findUnique({ where: { slug } });
  // Same sellability gate as capture/checkout/retry: a paused or
  // plan-paused store (not only a suspended one) must not hand back a
  // live cart + shopper email that checkout would then refuse.
  if (!store || store.id !== v.storeId || !assertStoreSellable(store as any).ok)
    return NextResponse.json({ error: 'This recovery link is invalid or expired.' }, { status: 400 });
  const cart = await prisma.abandonedCart.findFirst({ where: { id: v.cartId, storeId: store.id } });
  if (!cart) return NextResponse.json({ error: 'This cart is no longer available.' }, { status: 404 });
  if (cart.recovered) return NextResponse.json({ error: 'This order was already placed. Thank you!' }, { status: 409 });

  const stored = parseCartItems(cart.cart);
  const ids = [...new Set(stored.map((i) => i.productId).filter(Boolean))] as string[];
  const products = ids.length
    ? await prisma.product.findMany({
        where: { id: { in: ids }, storeId: store.id, ...liveProductWhere() },
        include: { variants: true },
      })
    : [];
  const member = products.some((x: any) => x.memberOnly)
    ? await emailIsMember(store.id, cart.email) : false;
  const byId = new Map(products.filter((x: any) => member || !x.memberOnly).map((x) => [x.id, x]));
  const items = stored.flatMap((i) => {
    if (!i.productId) return []; // legacy capture without ids cannot be restored safely
    const prod = byId.get(i.productId);
    if (!prod) return [];
    const variant = i.variantId ? prod.variants.find((x) => x.id === i.variantId) : undefined;
    if (i.variantId && !variant) return [];
    if (variant && (variant as any).active === false) return []; // deactivated since capture
    const stock = variant ? variant.stock : prod.stock;
    // Untracked / backorder-allow lines stay restorable at stock 0
    // (same sellable rule as capture/checkout); tracked deny lines drop.
    const uncapped = variant
      ? (variant as any).trackStock === false
        || String((variant as any).backorder || '').startsWith('allow')
      : false;
    if (!uncapped && stock <= 0) return [];
    return [{
      productId: prod.id,
      ...(variant ? { variantId: variant.id } : {}),
      title: prod.title,
      variant: variant && prod.variants.length > 1 ? variant.title : '',
      image: prod.image || '',
      price: variant ? variant.price : prod.price,
      quantity: uncapped ? Math.min(i.quantity, 99) : Math.min(i.quantity, stock, 99),
    }];
  });
  if (!items.length)
    return NextResponse.json({ error: 'The items in this cart are no longer available.' }, { status: 410 });
  return NextResponse.json({ ok: true, email: cart.email, items });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
