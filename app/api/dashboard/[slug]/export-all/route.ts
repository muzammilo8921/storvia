import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { parseJSON } from '@/lib/utils';

export const dynamic = 'force-dynamic';

// Full seller data export (portability). Owner/admin only, audit-logged.
// Works when the store is paused/trial-expired — data is never held hostage.
// Secrets (tokens/keys/passwords) are stripped wherever they appear.
const SECRET_KEY = /(token|secret|password|api[_-]?key|private)/i;
function stripSecrets(v: any): any {
  if (Array.isArray(v)) return v.map(stripSecrets);
  if (v && typeof v === 'object') {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      if (SECRET_KEY.test(k)) continue;
      out[k] = stripSecrets(val);
    }
    return out;
  }
  return v;
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const sid = ctx.store.id;
  const [products, collections, orders, customers, discounts, pages, posts, subscribers] =
    await Promise.all([
      prisma.product.findMany({ where: { storeId: sid }, include: { variants: true }, take: 10000 }),
      prisma.collection.findMany({ where: { storeId: sid }, take: 1000 }),
      prisma.order.findMany({ where: { storeId: sid }, include: { items: true }, orderBy: { createdAt: 'desc' }, take: 10000 }),
      prisma.customer.findMany({ where: { storeId: sid }, take: 10000 }),
      prisma.discount.findMany({ where: { storeId: sid }, take: 1000 }),
      prisma.page.findMany({ where: { storeId: sid }, take: 1000 }),
      prisma.blogPost.findMany({ where: { storeId: sid }, take: 1000 }),
      prisma.subscriber.findMany({ where: { storeId: sid }, take: 10000 }),
    ]);
  const data = stripSecrets({
    exportedAt: new Date().toISOString(),
    store: {
      name: ctx.store.name, slug: ctx.store.slug, description: ctx.store.description,
      theme: parseJSON<any>(ctx.store.theme, {}),
      sections: parseJSON<any>((ctx.store as any).sections, []),
      settings: parseJSON<any>(ctx.store.settings, {}),
      apps: parseJSON<any>((ctx.store as any).apps, []),
    },
    products, collections, orders, customers, discounts, pages, posts, subscribers,
  });
  await logActivity(ctx.user.email, 'store.export-all',
    `${slug} products=${products.length} orders=${orders.length} role=${ctx.role}`);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${slug}-export.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
