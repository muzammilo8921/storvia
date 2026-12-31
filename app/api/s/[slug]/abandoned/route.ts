import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hasApp } from '@/lib/apps';
import { sharedRateLimited, requestIp } from '@/lib/auth-guard';
import { assertStoreSellable } from '@/lib/tenant';
import { liveProductWhere } from '@/lib/products';
import { getCustomerSession } from '@/lib/customer-account';
import { jsonRoute } from '@/lib/api-error';
import { readTextCapped } from '@/lib/capped-body';
import { isPreorder, preorderSplit, planPrice } from '@/lib/product-types';
import { canonicalEmailIdentity, emailCandidateWhere, sameEmailIdentity } from '@/lib/email-identity';
import {findCandidate} from '@/lib/candidate-scan'; // dec29-next68

export const dynamic = 'force-dynamic';

// Client title/price/image are accepted for shape compatibility only and
// never stored: every stored line is rebuilt (and re-priced) from the DB.
const S = z.object({
  email: z.string().email().max(200),
  items: z.array(z.object({
    productId: z.string().max(100).optional(),
    variantId: z.string().max(100).optional(),
    sellingPlanId: z.string().max(100).optional(),
    title: z.string().max(200).optional().default(''),
    variant: z.string().max(200).optional().default(''),
    image: z.string().max(500).optional().default(''),
    quantity: z.number().int().min(1).max(99),
    price: z.number().min(0).optional(),
  })).min(1).max(50),
});

// Capture is a fire-and-forget checkout beacon: every non-capture outcome
// (unknown/suspended/uninstalled store, capped, protected existing cart,
// nothing storable) is the same generic no-op, so the response is never an
// oracle for store/app/account state.
const ok = () => NextResponse.json({ ok: true });

/** Capture an abandoned checkout (email entered, order not placed).
 *  Consent rules are unchanged: capture creates no subscriber/consent, and
 *  unsubscribe/suppression is still enforced at send time
 *  (lib/abandoned-cart.ts sendRecoveryEmail). */
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Per-IP cap first (DB-backed, shared across instances): one source
  // cannot flood captures across stores/emails or probe slugs at volume.
  if (await sharedRateLimited(null, 'abandoned-ip', requestIp(req), 120, 3600_000)) return ok();
  // Hard body cap before parsing (zod caps run too late otherwise).
  const raw = await readTextCapped(req, 65536).catch(() => null);
  if (raw === null) return ok();
  let parsedBody: unknown = null;
  try { parsedBody = JSON.parse(raw); } catch { /* invalid -> 400 below */ }
  const p = S.safeParse(parsedBody);
  if (!p.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();

  const store = await prisma.store.findUnique({ where: { slug } });
  // Suspended/paused/closed store or app not installed: generic no-op,
  // nothing stored (same sellability gate as checkout).
  if (!store || store.status !== 'active' || !hasApp(store as any, 'abandoned')
    || !assertStoreSellable(store as any).ok) return ok();
  // Per-store cap up front. Per-email/victim caps are charged at WRITE
  // time below (after session/suppression/verified/existing checks):
  // charging them here let anyone burn a victim's hourly budget with
  // captures that store nothing, blocking the victim's own real cart.
  if (await sharedRateLimited(null, 'abandoned-store', store.id, 1000, 3600_000)) return ok();

  // A signed-in customer session is verified identity for THIS store: it
  // may only capture for its own email, never plant a cart on a victim's.
  // Fail CLOSED on lookup error: treating a failed session read as
  // "guest" would drop the session-mismatch guard and let a signed-in
  // attacker plant a first cart on a victim's email.
  let session: Awaited<ReturnType<typeof getCustomerSession>>;
  try { session = await getCustomerSession(store.id); }
  catch { return ok(); }
  const verifiedSelf = !!session && sameEmailIdentity(session.email, email); // dec29-next57: alias of own mailbox is self
  if (session && !verifiedSelf) return ok();

  const ids = [...new Set(p.data.items.map((i) => i.productId).filter(Boolean))] as string[];
  const products = ids.length
    ? await prisma.product.findMany({
        // Live (active, not hidden, publish time reached) and never
        // member-only: capture is unauthenticated, so member items are
        // dropped rather than priced/leaked into a recovery email.
        where: { id: { in: ids }, storeId: store.id, ...liveProductWhere(), memberOnly: false },
        include: { variants: true },
      })
    : [];
  const byId = new Map(products.map((x) => [x.id, x]));
  // Merge duplicate product/variant lines so quantity (and total) cannot
  // be inflated by splitting one line into many.
  const merged = new Map<string, { productId: string; variantId?: string; sellingPlanId?: string; quantity: number }>();
  for (const i of p.data.items) {
    if (!i.productId) continue; // id-less items are client-priced: never store them
    const k = i.productId + ':' + (i.variantId || '') + ':' + (i.sellingPlanId || '');
    const m = merged.get(k);
    if (m) m.quantity = Math.min(99, m.quantity + i.quantity);
    else merged.set(k, { productId: i.productId, variantId: i.variantId, sellingPlanId: i.sellingPlanId, quantity: i.quantity });
  }
  // dec28-next31: stored price = what checkout charges now (preorder
  // advance / plan price), balance + plan id kept — full-price storage
  // made the recovery email total a lie and recover() a one-time line.
  const items: any[] = [];
  for (const i of merged.values()) {
    const prod = byId.get(i.productId);
    if (!prod) continue; // unknown / other-store / inactive / member-only
    // Same variant resolution as checkout: an explicit variant must exist
    // and be active; a multi-variant product with no variant chosen is
    // ambiguous and dropped; a single variant prices the line.
    const variant = i.variantId
      ? prod.variants.find((v) => v.id === i.variantId)
      : prod.variants.length === 1 ? prod.variants[0] : undefined;
    if (i.variantId && !variant) continue;
    if (!i.variantId && prod.variants.length > 1) continue;
    if (variant && (variant as any).active === false) continue;
    const base = variant ? variant.price : prod.price;
    if (!Number.isFinite(base) || base < 0) continue;
    const preorder = isPreorder(prod as any) ? preorderSplit(base, (prod as any).preorderDepositPercent) : null;
    let price = preorder ? preorder.deposit : base;
    if (i.sellingPlanId) {
      const plan = await (prisma as any).sellingPlan.findFirst({ where: { id: i.sellingPlanId, storeId: store.id, productId: prod.id, active: true } }).catch(() => null);
      if (!plan || (plan.variantId && plan.variantId !== (variant?.id || ''))) continue; // never silently one-time
      price = plan.trialDays > 0 ? 0 : planPrice(base, plan.discountPercent);
    }
    items.push({
      productId: prod.id,
      ...(variant ? { variantId: variant.id, variant: prod.variants.length > 1 ? variant.title : '' } : {}),
      ...(i.sellingPlanId ? { sellingPlanId: i.sellingPlanId } : {}),
      ...(preorder && preorder.balance > 0 ? { preorderBalance: preorder.balance, preorderReleaseAt: String((prod as any).preorderReleaseAt) } : {}),
      title: prod.title,
      image: (variant as any)?.image || prod.image || '',
      quantity: i.quantity,
      price,
    });
  }
  if (!items.length) return ok();
  const cart = JSON.stringify(items);
  const total = items.reduce((a, i) => a + i.price * i.quantity, 0);

  // Verified identity (confirmed double-opt-in subscriber) for this email:
  // an unverified capture may neither create nor overwrite its cart — only
  // a matching signed-in customer session may. (A bare customer row is NOT
  // verified identity: checkout auto-creates those for any email.)
  if (!verifiedSelf) {
    // Suppressed/unsubscribed or seller-blocked address: never plant a
    // cart under it. Send-time suppression stopped the mail, but the
    // planted row still blocked the victim's own later capture
    // (first-capture-wins) and showed their email/cart in the dashboard.
    try {
      const { blockedBySuppression } = await import('@/lib/notifications-center');
      if (await blockedBySuppression(store.id, email, 'abandoned_cart')) return ok();
      // dec29-next56: alias spelling of a blocked mailbox must not plant
      // a cart either (candidate fetch + exact canonical compare).
      const blockedScan = await findCandidate((skip, take) => prisma.customer.findMany({
        where: { storeId: store.id, status: 'blocked', OR: emailCandidateWhere(email) },
        select: { email: true } as any, orderBy: { id: 'asc' }, skip, take,
      }), (r: any) => sameEmailIdentity(r.email, email)).catch(() => null);
      if (!blockedScan) return ok(); // failed blocklist read: fail closed
      if (blockedScan.row || blockedScan.truncated) return ok();
    } catch { return ok(); }
    // Fail CLOSED: a failed verified-identity lookup must not read as
    // "not verified" and allow planting a cart on that email.
    let verified: { id: string } | null;
    try {
      const vScan = await findCandidate((skip, take) => prisma.subscriber.findMany({
        where: { storeId: store.id, status: 'subscribed', OR: emailCandidateWhere(email) },
        select: { id: true, email: true }, orderBy: { id: 'asc' }, skip, take,
      }), (r: any) => sameEmailIdentity(r.email, email));
      // Truncated cannot prove unverified: plant nothing.
      if (vScan.truncated && !vScan.row) return ok();
      verified = vScan.row;
    } catch { return ok(); }
    if (verified) return ok();
  }
  // Write-time victim caps (see above): only a capture that can actually
  // create/refresh a cart counts against the email. Cross-store cap stops
  // planting one victim on many stores, each under its per-store cap.
  // dec29-next57: caps + cart dedupe key on the canonical mailbox —
  // alias rotations planted many carts / recovery mails for one victim.
  const canonEmail = canonicalEmailIdentity(email);
  if (await sharedRateLimited(null, 'abandoned-email:' + slug, canonEmail, 20, 3600_000)) return ok();
  if (await sharedRateLimited(null, 'abandoned-victim', canonEmail, 10, 3600_000)) return ok();
  const existingScan = await findCandidate((skip, take) => prisma.abandonedCart.findMany({
    where: { storeId: store.id, OR: emailCandidateWhere(email) }, orderBy: { id: 'asc' }, skip, take,
  }), (r: any) => sameEmailIdentity(r.email, email));
  // Truncated: an existing cart may be unseen — never plant/overwrite.
  if (existingScan.truncated && !existingScan.row) return ok();
  const existing = existingScan.row;
  if (existing) {
    // Unverified capture NEVER overwrites an existing cart: anyone can type
    // a victim's email at checkout, so swapping the contents / bumping
    // updatedAt (delaying recovery) under that email must require the
    // verified session. First capture wins for guests; a signed-in
    // customer can still refresh their own cart.
    if (!verifiedSelf) {
      // Stale-cart escape: a guest-planted cart must not block the real
      // shopper forever (unique storeId+email, emailedAt final). After
      // 7 idle days a fresh guest capture may replace it and reset
      // emailedAt, bounding planting to one recovery mail per week
      // (victim caps above still apply). Conditional on the exact
      // updatedAt read, so a concurrent verified refresh wins.
      const stale = !existing.recovered
        && Date.now() - new Date(existing.updatedAt).getTime() > 7 * 86400_000;
      if (!stale || (existing.cart === cart && existing.total === total)) return ok();
      await prisma.abandonedCart.updateMany({
        where: { id: existing.id, recovered: false, updatedAt: existing.updatedAt },
        data: { cart, total, emailedAt: null },
      });
      return ok();
    }
    // Victim-overwrite guard (verifiedSelf only reaches here): a recovered
    // or already-emailed cart is final — never resurrect it, never swap
    // its contents under a recovery link already sent, never reset
    // emailedAt.
    if (existing.recovered || existing.emailedAt) return ok();
    // Identical re-capture (repeat email blur): no write, so updatedAt is
    // not bumped and the recovery-email due time cannot be pushed back.
    if (existing.cart === cart && existing.total === total) return ok();
    // Conditional update: if the cart was emailed/recovered between the
    // read above and this write, the where clause makes it a no-op.
    await prisma.abandonedCart.updateMany({
      where: { id: existing.id, recovered: false, emailedAt: null },
      data: { cart, total },
    });
    return ok();
  }
  try {
    await prisma.abandonedCart.create({ data: { storeId: store.id, email, cart, total } });
  } catch {
    // Lost a create race on @@unique([storeId,email]): only a verified
    // session may fall back to updating the winner's cart; an unverified
    // capture leaves it exactly as first captured.
    if (verifiedSelf) await prisma.abandonedCart.updateMany({
      where: { storeId: store.id, email, recovered: false, emailedAt: null },
      data: { cart, total },
    }).catch(() => {});
  }
  return ok();
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST = jsonRoute(POSTHandler);
