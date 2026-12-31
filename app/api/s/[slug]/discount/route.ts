import { NextResponse } from 'next/server'; import { z } from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import { prisma } from '@/lib/prisma';
import { clientIp } from '@/lib/rate-limit';
import { sharedRateLimited } from '@/lib/auth-guard';
import { normalizeCode, discountLabel, discountOfferLabel, discountTitle, resolveDiscounts, type CartLine } from '@/lib/discounts';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { assertStoreSellable } from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {parseCheckoutSettings} from '@/lib/checkout-settings';
import {isPreorder,preorderSplit,planPrice} from '@/lib/product-types';
import {canonicalCountryCode} from '@/lib/countries';
import {liveProductWhere} from '@/lib/products';
import {sessionIsMember} from '@/lib/member-access';
import {discountIdentityContext} from '@/lib/discount-identity';
import {getCustomerSession} from '@/lib/customer-account';
import {activeMembership} from '@/lib/product-types-server';
import {memberDiscountFor,memberDiscountTitle,eligibleDiscountFromAllocations} from '@/lib/member-discount';

// Storefront discount preview: "Apply" at checkout shows the saving before
// the order is placed. Handles an entered code AND automatic discounts
// (no code = automatic-only probe), via the shared resolveDiscounts engine
// so preview and checkout agree. Preview only — usedCount is consumed in
// checkout's transaction, and checkout re-validates everything server-side.
const S = z.object({
  code: z.string().max(50).optional().default(''),
  codes: z.array(z.string().max(50)).max(5).optional().default([]),
  email: z.string().email().max(200).optional(),
  // dec31-next143: saved/checkout phone 40 tak hota hai (next142) —
  // yahan 30 par code preview pura 400 ho jata tha, sahi code par
  // spelling ka ilzaam aata tha, automatic discount bhi chup chaap
  // nahi lagta tha. Had wahi jo checkout/address-book ki hai.
  phone: z.string().max(40).optional(),
  country: z.string().max(100).optional(),
  shippingFee: z.number().min(0).max(100_000_000).optional(),
  // Preferred: cart lines, subtotal recomputed from DB prices (tamper-proof).
  items: z.array(z.object({ productId: z.string(), variantId: z.string().optional(), sellingPlanId: z.string().max(100).optional(), quantity: z.number().int().min(1).max(99) })).max(50).optional(),
  // Fallback for simple carts; preview-only, never trusted at order time.
  subtotal: z.number().min(0).max(100_000_000).optional(),
});
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const sellable = assertStoreSellable(store as any);
  if (!sellable.ok) return NextResponse.json({ error: sellable.error }, { status: sellable.status });
  const p = S.safeParse(await readJsonCapped(req,65536));
  if (!p.success) return NextResponse.json({ error: 'Enter a discount code.' }, { status: 400 });
  const codes = [...new Set([p.data.code, ...(p.data.codes || [])].map(normalizeCode).filter(Boolean))].slice(0, 5);
  // Charge the limiter per entered code, not per request: one request may
  // carry 5 codes, so per-request charging let one IP guess 150 codes/hour
  // against a 30/hour budget (batch amplification). Automatic-only probe
  // (no code) still charges once, as before.
  const charges = await Promise.all(Array.from({ length: Math.max(1, codes.length) },
    () => sharedRateLimited(null, 'discount:' + slug, clientIp(req.headers), 30, 3600_000)));
  if (charges.some(Boolean)) return NextResponse.json({ error: 'Too many tries. Try later.' }, { status: 429 });

  const lines: CartLine[] = [];
  if (p.data.items?.length) {
    for (const item of p.data.items) {
      const prod = await prisma.product.findFirst({ where: { id: item.productId, storeId: store.id, ...liveProductWhere() }, include: { variants: true } });
      if (!prod) return NextResponse.json({ error: 'A product is unavailable.' }, { status: 400 });
      if ((prod as any).memberOnly && !(await sessionIsMember(store.id)))
        return NextResponse.json({ error: 'A product is unavailable.' }, { status: 400 });
      if (!item.variantId && prod.variants.length > 1)
        return NextResponse.json({ error: `Choose a variant for ${prod.title}.` }, { status: 400 });
      const variant = item.variantId ? prod.variants.find(v => v.id === item.variantId) : prod.variants[0];
      if (item.variantId && !variant) return NextResponse.json({ error: 'A product variant is unavailable.' }, { status: 400 });
      if (variant && (variant as any).active === false)
        return NextResponse.json({ error: 'A product variant is unavailable.' }, { status: 400 });
      // Same unit price checkout charges: preorder deposit, selling-plan
      // price (trial = 0). Full price here overstated the saving.
      const basePrice = variant ? variant.price : prod.price;
      if (!Number.isFinite(basePrice) || basePrice < 0)
        return NextResponse.json({ error: 'A product is unavailable.' }, { status: 400 });
      let price = isPreorder(prod as any) ? preorderSplit(basePrice, (prod as any).preorderDepositPercent).deposit : basePrice;
      if (item.sellingPlanId) {
        const plan = await (prisma as any).sellingPlan.findFirst({ where: { id: item.sellingPlanId, storeId: store.id, productId: prod.id, active: true } }).catch(() => null);
        if (!plan || (plan.variantId && plan.variantId !== (variant?.id || '')))
          return NextResponse.json({ error: 'That subscription plan is not available.' }, { status: 400 });
        price = plan.trialDays > 0 ? 0 : planPrice(basePrice, plan.discountPercent);
      }
      lines.push({ productId: prod.id, collectionId: prod.collectionId, price, quantity: item.quantity, compareAt: (variant as any)?.compareAt ?? prod.compareAt, kind: (prod as any).kind });
    }
  } else if ((p.data.subtotal ?? 0) > 0) {
    lines.push({ productId: '', price: p.data.subtotal!, quantity: 1 });
  }
  const subtotal = Math.round(lines.reduce((a, l) => a + l.price * l.quantity, 0) * 100) / 100;
  const settings = { ...defaultSettings, ...parseJSON<any>(store.settings, {}) };
  const code = codes[0] || '';
  const email = p.data.email?.toLowerCase();
  const [enteredList, automatics] = await Promise.all([
    codes.length ? prisma.discount.findMany({ where: { storeId: store.id, code: { in: codes } } }) : Promise.resolve([] as any[]),
    // Bounded: a store with thousands of automatic rows must not make every
    // public preview load them all. Window filter is a superset of the
    // engine's (expiry end-of-day => 24h slack); engine still decides.
    prisma.discount.findMany({ where: { storeId: store.id, method: 'automatic', active: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
            { OR: [{ expiresAt: null }, { expiresAt: { gte: new Date(Date.now() - 86400_000) } }] }] },
      orderBy: { createdAt: 'desc' }, take: 500 }),
  ]);
  // First-order / per-customer context from email OR phone (both matched,
  // phone format-insensitive) — same helper checkout uses, so preview and
  // checkout agree. Previously email-only: a repeat mobile with a fresh or
  // absent email previewed as a first order. No identity at all stays
  // undefined and the engine fails closed for identity-bound codes instead
  // of promising/revealing them anonymously (WELCOME10 preview leak).
  const identity = await discountIdentityContext(prisma, store.id, email, p.data.phone);
  const firstOrder = identity.firstOrder;
  const customerUses = identity.customerUses;
  const entered = (enteredList as any[]).find((x: any) => x.code === codes[0]) || null;
  const candidates = [...(enteredList as any[]), ...automatics] as any[];
  // Discount country scopes are ISO codes (PK,AE); accept a country name
  // too and normalize, else a name never matches and preview != checkout.
  const countryRaw = (p.data.country || '').trim();
  const country = canonicalCountryCode(countryRaw) || undefined; // unknown stays undefined -> country-scoped codes fail closed in the engine
  if (codes.length && !parseCheckoutSettings(store.settings).allowDiscountCodes)
    return NextResponse.json({ ok: false, code: codes[0], subtotal, discount: 0, reason: 'disabled', currency: settings.currency, error: 'Discount codes are not accepted at this store.' }, { status: 400 });
  const resolved = resolveDiscounts(candidates, lines, { email, phone: p.data.phone, country, firstOrder, customerUses }, { shippingFee: p.data.shippingFee });
  // dec28-next40: member pricing preview — checkout adds the signed-in
  // member's % on top, so preview must too or every checkout total/basis
  // (COD bounds, tip, free-shipping, loyalty cap, tax) disagrees with the
  // order. Same identity rule as checkout: session for THIS store whose
  // email matches the checkout email; a typed email alone earns nothing.
  // Only with real cart lines (kind known); the subtotal fallback cannot
  // tell membership lines apart, so it promises no member saving.
  const sess = email ? await getCustomerSession(store.id).catch(() => null) : null;
  const member = sess && sess.email.toLowerCase() === email && p.data.items?.length
    ? await activeMembership(store.id, email).catch(() => null) : null;
  const memberDiscount = member
    ? memberDiscountFor(lines, resolved.merchandiseDiscount, member.plan.discountPercent || 0, eligibleDiscountFromAllocations(lines, resolved.applied)) : 0; // dec30-next87
  const memberTitle = member && memberDiscount > 0
    ? memberDiscountTitle(member.plan.name, member.plan.discountPercent || 0) : '';
  const memberFields = { memberDiscount, memberTitle };
  const applied = resolved.applied.map(a => ({
    code: a.discount.code || '', title: discountTitle(a.discount as any),
    label: discountOfferLabel(a.discount as any, settings.currency),
    automatic: a.discount.method === 'automatic', amount: a.amount, shippingAmount: a.shippingAmount,
  }));
  if (memberDiscount > 0) applied.push({ code: '', title: memberTitle,
    label: memberTitle, automatic: true, amount: memberDiscount, shippingAmount: 0 });
  // Codeless saving (automatic + member) survives a bad typed code:
  // checkout applies it either way, so the error payload carries it.
  const codeless = applied.filter(a => !a.code);
  const codelessDiscount = codeless.reduce((a, x) => a + x.amount, 0);
  const codelessShipping = codeless.reduce((a, x) => a + x.shippingAmount, 0);
  const badCode = codes.find(c => !applied.some(a => a.code === c) &&
    (!(enteredList as any[]).some((x: any) => x.code === c) ||
     resolved.dropped.find(d => (d.discount as any).code === c && d.reason !== 'combine')));
  if (badCode) {
    const code = badCode;
    const drop = resolved.dropped.find(d => (d.discount as any).code === code);
    const rawReason = (enteredList as any[]).some((x: any) => x.code === code) ? (drop?.reason || 'not_found') : 'not_found';
    // Existence oracle closed: unknown, paused (incl. the seeded inactive
    // WELCOME10 on every new store), not-yet-started, expired and
    // usage-exhausted codes all answer
    // identically — probing cannot confirm a code exists or watch for the
    // seller activating it. Specific reasons stay only where the shopper
    // holding a live code needs them (min order, first-order, per-customer).
    const hidden = ['not_found', 'inactive', 'not_started', 'expired', 'usage_limit'].includes(rawReason);
    const reason = hidden ? 'not_found' : rawReason;
    const minOrder = drop && 'minOrder' in drop ? (drop as any).minOrder : undefined;
    // dec29-next51: product-scoped code ka min eligible cheezon par hai —
    // poori cart se shortfall kam batata tha ("Rs 100 aur" jhoot).
    const shortfall = reason === 'min_order' && minOrder != null
      ? Math.max(0, Math.round((minOrder - ((drop as any)?.minBase ?? subtotal)) * 100) / 100) : undefined;
    const error = shortfall != null
      ? `This code needs a minimum order of ${settings.currency} ${Number(minOrder).toLocaleString()}.`
      : hidden ? 'Discount code is not valid.'
      : (enteredList as any[]).length ? (drop?.message || 'Discount code is not valid.') : 'Discount code is not valid.';
    // dec29-next55: valid entered code(s) beside the bad one — checkout
    // rejects the WHOLE order while a bad code stays in the form, so the
    // client needs the applied set to keep only those and name the rest.
    return NextResponse.json({ ok: false, code, subtotal, discount: codelessDiscount, shippingDiscount: codelessShipping, ...memberFields, applied: codeless, appliedAll: applied, discountTotal: resolved.merchandiseDiscount + memberDiscount, shippingDiscountTotal: resolved.shippingDiscount, discountedSubtotal: Math.max(0, subtotal - codelessDiscount), reason, minOrder, shortfall, minQty: (drop as any)?.minQty, maxOrder: (drop as any)?.maxOrder, currency: settings.currency, error }, { status: 400 });
  }
  if (!applied.length) {
    // Automatic/member probe with nothing eligible: a normal 200 "none".
    return NextResponse.json({ ok: false, code: '', subtotal, discount: 0, ...memberFields, reason: 'none', currency: settings.currency });
  }
  const primary = applied.find(a => a.code === code) || applied[0];
  const discount = resolved.merchandiseDiscount + memberDiscount;
  return NextResponse.json({
    ok: true, code: primary.code, title: primary.title, ...memberFields, automatic: !code || applied.every(a => a.automatic),
    // type/value only when the entered code actually applied: a
    // combine-dropped code otherwise leaked its terms to a guesser.
    label: applied.map(a => a.label).join(' + '),
    type: applied.some(a => a.code === code) ? entered?.type : undefined,
    value: applied.some(a => a.code === code) ? entered?.value : undefined,
    subtotal, discount, shippingDiscount: resolved.shippingDiscount, applied, codes,
    // Same existence-oracle mask as the error path, for stacked codes.
    dropped: resolved.dropped.filter(d => codes.includes((d.discount as any).code)).map(d =>
      ['not_found', 'inactive', 'not_started', 'expired', 'usage_limit'].includes(d.reason)
        ? { code: (d.discount as any).code, reason: 'not_found', message: 'Discount code is not valid.' }
        : { code: (d.discount as any).code, reason: d.reason, message: d.message }),
    discountedSubtotal: Math.max(0, subtotal - discount),
    message: applied.map(a => a.automatic ? `${a.title} applied.` : `${a.code} applied.`).join(' '),
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
