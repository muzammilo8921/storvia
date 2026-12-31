// Public product-type info for the product page: selling plans, bundle
// contents, digital file names (never URLs), membership plans.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {normalizeKind, planPrice} from '@/lib/product-types';
import {bundleComponents} from '@/lib/product-types-server';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {liveProductWhere} from '@/lib/products';
import {sessionIsMember} from '@/lib/member-access';
import {sharedRateLimited} from '@/lib/auth-guard';import {clientIp} from '@/lib/rate-limit';

const db = prisma as any;
async function GETHandler(req: Request, {params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  if (await sharedRateLimited(null, 'product-types:' + slug, clientIp(req.headers), 120, 60_000))
    return NextResponse.json({error: 'Too many requests. Try again in a minute.'}, {status: 429, headers: {'Retry-After': '60'}});
  const store = await prisma.store.findUnique({where: {slug}, select: {id: true, ...STOREFRONT_CLOSED_SELECT}});
  if (!store || isStorefrontClosed(store)) return NextResponse.json({error: 'Store not found'}, {status: 404}); // dec31-next112
  const productId = new URL(req.url).searchParams.get('productId') || '';
  const membershipPlans = await db.membershipPlan.findMany({
    where: {storeId: store.id, active: true}, orderBy: {position: 'asc'},
    select: {id: true, name: true, description: true, price: true, interval: true, intervalCount: true, discountPercent: true},
    take: 100, // bounded: public route, seller-created rows
  }).catch(() => []);
  if (!productId) return NextResponse.json({membershipPlans});
  const prod: any = await prisma.product.findFirst({where: {id: productId, storeId: store.id, ...liveProductWhere()}});
  if (!prod) return NextResponse.json({error: 'Product not found'}, {status: 404});
  // Member-only product details (plans/assets/components) stay gated.
  if (prod.memberOnly && !(await sessionIsMember(store.id)))
    return NextResponse.json({error: 'Product not found'}, {status: 404});
  const [plans, assets, components] = await Promise.all([
    db.sellingPlan.findMany({where: {storeId: store.id, productId, active: true}, orderBy: {position: 'asc'}, take: 100}).catch(() => []),
    db.digitalAsset.findMany({where: {storeId: store.id, productId, active: true},
      select: {id: true, name: true, downloadLimit: true, expiryDays: true}, take: 100}).catch(() => []),
    normalizeKind(prod.kind) === 'bundle' ? bundleComponents(store.id, productId) : Promise.resolve([]),
  ]);
  return NextResponse.json({
    kind: normalizeKind(prod.kind), memberOnly: !!prod.memberOnly,
    preorderReleaseAt: prod.preorderReleaseAt, preorderDepositPercent: prod.preorderDepositPercent,
    plans: plans.map((p: any) => ({id: p.id, name: p.name, interval: p.interval, intervalCount: p.intervalCount,
      discountPercent: p.discountPercent, trialDays: p.trialDays, minCycles: p.minCycles,
      variantId: p.variantId, price: planPrice(prod.price, p.discountPercent)})),
    assets,
    // dec30-next93: hidden/scheduled/withdrawn component title+variant
    // masked too (memberOnly masking alone leaked them publicly).
    components: components.map((c: any) => c.live === false
      ? {title: 'Unavailable item', variantTitle: '', qty: c.qty}
      : ({title: c.memberOnly && !prod.memberOnly ? 'Members-only item' : c.title, variantTitle: c.memberOnly && !prod.memberOnly ? '' : c.variantTitle, qty: c.qty})),
    membershipPlans,
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
