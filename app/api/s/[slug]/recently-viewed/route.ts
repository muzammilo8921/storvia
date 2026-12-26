import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hasApp } from '@/lib/apps';
import { RECENT_MAX } from '@/lib/recently-viewed';
import { listedProductWhere } from '@/lib/products';
import {jsonRoute} from '@/lib/api-error';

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
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, apps: true, status: true } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  // App not installed (or store suspended): tell the client to render nothing
  // and, importantly, not to prune its history on this response.
  if (store.status !== 'active' || !hasApp(store, 'recently')) {
    return NextResponse.json({ products: [], disabled: true });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid ids.' }, { status: 400 });
  const ids = [...new Set(parsed.data.ids)];
  if (ids.length === 0) return NextResponse.json({ products: [] });

  // Listed+live only: hidden/unlisted/scheduled products never resurface
  // in the rail just because the shopper once had the direct link.
  const rows = await prisma.product.findMany({
    where: { storeId: store.id, ...listedProductWhere(), id: { in: ids } },
    select: { id: true, title: true, price: true, compareAt: true, image: true, stock: true, reviewsEnabled: true,
      reviews: { where: { status: 'approved' }, select: { rating: true } } },
  });
  const byId = new Map(rows.map(r => {
    const ratings = hasApp(store,'reviews')&&(r as any).reviewsEnabled!==false ? r.reviews.map(x => x.rating) : [];
    return [r.id, { id: r.id, title: r.title, price: r.price, compareAt: r.compareAt,
      image: r.image, stock: r.stock>0?99:0, reviewCount: ratings.length,
      ratingAverage: ratings.length ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length * 10) / 10 : 0 }];
  }));
  const products = ids.map(id => byId.get(id)).filter(Boolean);
  return NextResponse.json({ products });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
