import { NextResponse } from 'next/server';
import AdmZip from 'adm-zip';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { parseJSON } from '@/lib/utils';
import { buildExportFiles, stripSecrets } from '@/lib/export-all';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';
import {passwordReauthError} from '@/lib/password-reauth'; // dec31-next128
import {readJsonCapped} from '@/lib/capped-body';

export const dynamic = 'force-dynamic';

// Full seller data export (portability). Owner/admin only, audit-logged,
// password reauth (dec31-next128): this is the whole customer/order/
// subscriber PII backup in one file — a hijacked/left-open session
// (7-day JWT) must not walk away with it. POST {password}; GET refuses.
// Works when the store is paused/trial-expired — data is never held hostage.
// Secrets (tokens/keys/passwords) and gift-card codes are never exported.
//   ?format=json (default, back-compatible) — one JSON document
//   ?format=zip  — CSV per resource + store.json + manifest.json + README
// Row caps are detected (fetch cap+1) and reported in manifest.json and the
// X-Export-Truncated header instead of silently truncating.
const CAPS: Record<string, number> = {
  products: 10000, collections: 1000, orders: 10000, customers: 10000,
  discounts: 1000, pages: 1000, posts: 1000, subscribers: 10000, reviews: 10000,
};

async function GETHandler() {
  // No data on GET: a plain link (or a hijacked session) cannot export.
  return NextResponse.json(
    { error: 'Enter your password to confirm.', code: 'reauth_required' },
    { status: 401 });
}
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const body = await readJsonCapped(req, 16384);
  const denied = await passwordReauthError(req, ctx.user, body?.password, 'export-all-reauth');
  if (denied) return denied;
  // Heaviest read in the panel (~50k rows + zip in memory): a free
  // trial admin could hammer it in parallel. Durable per-store cap,
  // generous for real portability use.
  if (await sharedRateLimited(null, 'export-all', ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many exports. Try again in a while.' }, { status: 429 });
  const format = new URL(req.url).searchParams.get('format') === 'zip' ? 'zip' : 'json';
  const sid = ctx.store.id;
  const fetchCapped = async (name: string, rows: Promise<any[]>) => {
    const all = await rows;
    return { rows: all.slice(0, CAPS[name]), truncated: all.length > CAPS[name] };
  };
  const [products, collections, orders, customers, discounts, pages, posts, subscribers, reviews] =
    await Promise.all([
      fetchCapped('products', prisma.product.findMany({ where: { storeId: sid }, include: { variants: true }, orderBy: { createdAt: 'desc' }, take: CAPS.products + 1 })),
      fetchCapped('collections', prisma.collection.findMany({ where: { storeId: sid }, take: CAPS.collections + 1 })),
      fetchCapped('orders', prisma.order.findMany({ where: { storeId: sid }, include: { items: true }, orderBy: { createdAt: 'desc' }, take: CAPS.orders + 1 })),
      fetchCapped('customers', prisma.customer.findMany({ where: { storeId: sid }, orderBy: { createdAt: 'desc' }, take: CAPS.customers + 1 })),
      fetchCapped('discounts', prisma.discount.findMany({ where: { storeId: sid }, take: CAPS.discounts + 1 })),
      fetchCapped('pages', prisma.page.findMany({ where: { storeId: sid }, take: CAPS.pages + 1 })),
      fetchCapped('posts', prisma.blogPost.findMany({ where: { storeId: sid }, take: CAPS.posts + 1 })),
      fetchCapped('subscribers', prisma.subscriber.findMany({ where: { storeId: sid }, orderBy: { createdAt: 'desc' }, take: CAPS.subscribers + 1 })),
      fetchCapped('reviews', prisma.review.findMany({ where: { storeId: sid }, orderBy: { createdAt: 'desc' }, take: CAPS.reviews + 1 })), // no catch: a failed read exported as "0 reviews", a silently incomplete portability export (every sibling set throws)
    ]);
  const sets = { products, collections, orders, customers, discounts, pages, posts, subscribers, reviews };
  const truncated = Object.fromEntries(
    Object.entries(sets).map(([k, v]) => [k, v.truncated]));
  const truncatedNames = Object.entries(truncated).filter(([, v]) => v).map(([k]) => k);
  const store = {
    name: ctx.store.name, slug: ctx.store.slug, description: ctx.store.description,
    theme: parseJSON<any>(ctx.store.theme, {}),
    sections: parseJSON<any>((ctx.store as any).sections, []),
    settings: parseJSON<any>(ctx.store.settings, {}),
    apps: parseJSON<any>((ctx.store as any).apps, []),
  };
  // Audit AFTER the payload is built (below): logging here recorded a
  // completed export even when zip/JSON building then threw (next36).
  const auditExport=()=>logActivity(ctx.user.email, 'store.export-all',
    `${slug} format=${format} products=${products.rows.length} orders=${orders.rows.length}` +
    `${truncatedNames.length ? ` truncated=${truncatedNames.join(',')}` : ''} role=${ctx.role}`, sid);
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(truncatedNames.length ? { 'X-Export-Truncated': truncatedNames.join(',') } : {}),
  };
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '-');

  if (format === 'zip') {
    const files = buildExportFiles({
      store,
      products: products.rows, collections: collections.rows, orders: orders.rows,
      customers: customers.rows, discounts: discounts.rows, pages: pages.rows,
      posts: posts.rows, subscribers: subscribers.rows, reviews: reviews.rows,
      truncated, caps: CAPS,
    });
    const zip = new AdmZip();
    for (const f of files) zip.addFile(f.name, Buffer.from(f.content, 'utf8'));
    const zipBuf=new Uint8Array(zip.toBuffer());
    await auditExport();
    return new NextResponse(zipBuf, {
      headers: {
        ...headers,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeSlug}-export.zip"`,
      },
    });
  }

  const data = stripSecrets({
    exportedAt: new Date().toISOString(), store,
    products: products.rows, collections: collections.rows, orders: orders.rows,
    customers: customers.rows, discounts: discounts.rows, pages: pages.rows,
    posts: posts.rows, subscribers: subscribers.rows, reviews: reviews.rows,
    truncated,
  });
  const jsonBody=JSON.stringify(data, null, 2);
  await auditExport();
  return new NextResponse(jsonBody, {
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${safeSlug}-export.json"`,
    },
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
