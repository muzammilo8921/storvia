import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sharedRateLimited } from '@/lib/auth-guard';
import { trustedClientIp } from '@/lib/auth-edge';
import { parseCartItems, verifyRecoveryToken } from '@/lib/abandoned-cart';
import {jsonRoute} from '@/lib/api-error';
import {liveProductWhere} from '@/lib/products';
import {emailIsMember} from '@/lib/member-access';
import {assertStoreSellable} from '@/lib/tenant';
import {normalizeKind,isVirtualKind,isPreorder,preorderSplit,planPrice,romanIntervalLabel} from '@/lib/product-types';
import {isPurchasable,purchasableCap,featuredImage} from '@/lib/product-options';
import {bundleStock} from '@/lib/product-types-server';
import {makeStockPool,bucketPoolUse,type PoolSpec} from '@/lib/cart-pool';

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
  // dec28-next31: same truth as cart revalidation — virtual/preorder
  // sell at stock 0, preorder price is the advance (balance labelled,
  // never in total), plan lines stay plan lines, bucketed cap/kind/
  // shipping ride along. Before: ebook recovery 410'd, preorder came
  // back at full price, subscription silently became one-time, digital
  // counted as a delivery item and merge could re-inflate past stock.
  const items: any[] = [];
  // dec28-next39: recovered bundle + its component separately share
  // one stock pool (same clamp as cart revalidation) — per-line caps
  // handed back a cart checkout then rejected.
  const pool=makeStockPool();
  for (const i of stored) {
    if (!i.productId) continue;
    const prod: any = byId.get(i.productId);
    if (!prod) continue;
    if (!i.variantId && prod.variants.length > 1) continue; // never invent a variant
    const variant = i.variantId ? prod.variants.find((x: any) => x.id === i.variantId)
      : prod.variants[0];
    if (i.variantId && !variant) continue;
    if (variant && variant.active === false) continue;
    const kind = normalizeKind(prod.kind); const virtual = isVirtualKind(kind);
    const preorder = isPreorder(prod) ? preorderSplit(variant ? variant.price : prod.price, prod.preorderDepositPercent) : null;
    // dec29-next54: no-variant backorder/untracked stock 0 par bhi
    // buyable hai (cart resolver next48) — recover line drop kar deta tha.
    let cap = variant ? purchasableCap(variant) : purchasableCap({stock:prod.stock,trackStock:prod.trackStock,backorder:prod.backorder} as any);
    let available = variant ? isPurchasable(variant) : isPurchasable({stock:prod.stock,trackStock:prod.trackStock,backorder:prod.backorder} as any);
    if (virtual || preorder) { available = true; cap = 99; }
    let specs: PoolSpec[] = [];
    if (kind === 'bundle') {
      const b = await bundleStock(store.id, prod.id);
      cap = b.available == null ? 99 : Math.min(99, b.available); available = cap > 0;
      specs = b.components.filter((c: any) => c.trackStock && !(c.backorder==='allow'||c.backorder==='allow_notify') && c.qty > 0)
        .map((c: any) => ({key: c.componentProductId + ':' + (c.variantId || ''), per: c.qty, stock: c.stock}));
    } else if (!virtual && !preorder && (variant ? variant.trackStock !== false && !(variant.backorder==='allow'||variant.backorder==='allow_notify') : prod.trackStock !== false && !(prod.backorder==='allow'||prod.backorder==='allow_notify'))) {
      specs = [{key: prod.id + ':' + (variant?.id || ''), per: 1, stock: variant ? variant.stock : prod.stock}];
    }
    if (!available || cap < 1) continue;
    let price = preorder ? preorder.deposit : (variant ? variant.price : prod.price);
    let planLabel = '';
    if (i.sellingPlanId) {
      const plan = await (prisma as any).sellingPlan.findFirst({ where: { id: i.sellingPlanId, storeId: store.id, productId: prod.id, active: true } }).catch(() => null);
      if (!plan || (plan.variantId && plan.variantId !== (variant?.id || ''))) continue;
      price = plan.trialDays > 0 ? 0 : planPrice(variant ? variant.price : prod.price, plan.discountPercent);
      planLabel = `Subscription — ${romanIntervalLabel(plan.interval, plan.intervalCount)} khud order${plan.trialDays ? ` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi` : ''}`;
    }
    const qty = specs.length ? pool.take(specs, Math.min(i.quantity, cap)) : Math.min(i.quantity, cap);
    if (qty < 1) continue;
    items.push({
      productId: prod.id,
      ...(variant ? { variantId: variant.id } : {}),
      ...(i.sellingPlanId ? { sellingPlanId: i.sellingPlanId, planLabel } : {}),
      ...(preorder && preorder.balance > 0 ? { preorderBalance: preorder.balance, preorderReleaseAt: String(prod.preorderReleaseAt) } : {}),
      title: prod.title,
      variant: variant && prod.variants.length > 1 ? variant.title : '',
      image: variant?.image || featuredImage(prod),
      price, kind,
      quantity: qty,
      ...(specs.length ? {poolUse: bucketPoolUse(specs)} : {}),
      maxQuantity: cap <= 5 ? cap : 99,
      weightKg: virtual ? 0 : (variant?.weightKg > 0 ? variant.weightKg : (prod.weightKg || 0)),
      requiresShipping: !virtual && variant?.requiresShipping !== false && prod.requiresShipping !== false,
    });
  }
  if (!items.length)
    return NextResponse.json({ error: 'The items in this cart are no longer available.' }, { status: 410 });
  return NextResponse.json({ ok: true, email: cart.email, items });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
