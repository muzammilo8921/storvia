import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hasApp } from '@/lib/apps';
import { RECENT_MAX } from '@/lib/recently-viewed';

// Fresh-data resolver for the Recently Viewed app. The browser sends the ids
// it remembers (newest first); we return only products that still exist, are
// active, and belong to this store — in the requested order — so the rail
// never shows stale prices or links to deleted/archived products.
// Read-only and id-list based: no shopper data is stored server-side.
const bodySchema = z.object({
  ids: z.array(z.string().trim().min(1).max(64)).max(RECENT_MAX),
});

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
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

  const rows = await prisma.product.findMany({
    where: { storeId: store.id, status: 'active', id: { in: ids } },
    select: { id: true, title: true, price: true, compareAt: true, image: true, stock: true },
  });
  const byId = new Map(rows.map(r => [r.id, r]));
  const products = ids.map(id => byId.get(id)).filter(Boolean);
  return NextResponse.json({ products });
}
