import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hasApp } from '@/lib/apps';
import { RECENT_MAX } from '@/lib/recently-viewed';
import { listedProductWhere } from '@/lib/products';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {sharedRateLimited} from '@/lib/auth-guard';
import {clientIp} from '@/lib/rate-limit';
import {publicProduct} from '@/lib/public-product';
import {attachBundleAvailability} from '@/lib/product-types-server';

// Fresh-data resolver for the Recently Viewed app. The browser sends the ids
// it remembers (newest first); we return only products that still exist, are
// active, and belong to this store — in the requested order — so the rail
// never shows stale prices or links to deleted/archived products.
// Read-only and id-list based: no shopper data is stored server-side.
const bodySchema = z.object({
  ids: z.array(z.string().trim().min(1).max(64)).max(RECENT_MAX),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (await sharedRateLimited(null, 'recent-resolve:' + slug, clientIp(req.headers), 120, 60_000))
    return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429, headers: { 'Retry-After': '60' } });
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, apps: true, ...STOREFRONT_CLOSED_SELECT } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  // App not installed (or store suspended): tell the client to render nothing
  // and, importantly, not to prune its history on this response.
  if (isStorefrontClosed(store) || !hasApp(store, 'recently')) { // dec31-next112
    return NextResponse.json({ products: [], disabled: true });
  }
  const parsed = bodySchema.safeParse(await readJsonCapped(req,65536));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid ids.' }, { status: 400 });
  const ids = [...new Set(parsed.data.ids)];
  if (ids.length === 0) return NextResponse.json({ products: [] });

  // Listed+live only: hidden/unlisted/scheduled products never resurface
  // in the rail just because the shopper once had the direct link.
  const rows = await prisma.product.findMany({
    where: { storeId: store.id, ...listedProductWhere(), id: { in: ids } },
    // dec28-next24: full public DTO fields — base price + product.stock
    // alone promised the cheapest sold-out price and showed variant-only /
    // untracked / backorder / digital / preorder items as "Stock khatam".
    select: { id: true, slug: true, title: true, price: true, compareAt: true, image: true, stock: true,
      media: true, options: true, kind: true, preorderReleaseAt: true, preorderDepositPercent: true, shortDescription: true,
      description: true, vendor: true, productType: true, weightKg: true, requiresShipping: true,
      status: true, visibility: true, publishAt: true, memberOnly: true, reviewsEnabled: true, // dec29-next50: no-variant backorder rail sold-out jhoot
      variants: { orderBy: { position: 'asc' }, // dec29-next50: dead-variant truth
        select: { id: true, title: true, price: true, compareAt: true, stock: true, image: true,
          optionValues: true, weightKg: true, trackStock: true, backorder: true,
          requiresShipping: true, active: true, isDefault: true, position: true } } },
  });
  // Rating summary via DB aggregate: loading every approved review row
  // per product made a popular product an unbounded public payload.
  const ratingRows = hasApp(store,'reviews') && rows.length
    ? await prisma.review.groupBy({ by: ['productId'],
        where: { storeId: store.id, productId: { in: rows.map(r => r.id) }, status: 'approved' },
        _count: { _all: true }, _avg: { rating: true } }).catch(() => [])
    : [];
  const ratingBy = new Map(ratingRows.map(r => [r.productId,
    { count: r._count._all, avg: r._avg.rating || 0 }]));
  await attachBundleAvailability(store.id, rows as any[]);
  const byId = new Map(rows.map(r => {
    const agg = (r as any).reviewsEnabled!==false ? ratingBy.get(r.id) : undefined;
    return [r.id, { ...publicProduct(r), reviewCount: agg?.count || 0,
      ratingAverage: agg?.count ? Math.round(agg.avg * 10) / 10 : 0 }];
  }));
  const products = ids.map(id => byId.get(id)).filter(Boolean);
  return NextResponse.json({ products });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
