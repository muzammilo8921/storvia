import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity, rateLimit } from '@/lib/auth';
import { slugify } from '@/lib/utils';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseProductCsv, PRODUCT_IMPORT_MAX_BYTES } from '@/lib/product-csv';
import { isValidProductImageUrl } from '@/lib/product-images';
import { sanitizeHtml } from '@/lib/sanitize';
import { normalizeTags, htmlToText } from '@/lib/products';

export const dynamic = 'force-dynamic';

// POST /api/dashboard/:slug/import-products — owner/admin only.
// Body: raw CSV text (or JSON {csv}). Upserts by slug (else SKU, else title
// slug): re-importing an edited export updates instead of duplicating.
// No plan product cap: everything included on every plan.
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const writable = assertStoreWritable(ctx.store as any);
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  if (!rateLimit('import-products:' + ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many imports. Try later.' }, { status: 429 });

  const raw = await req.text().catch(() => '');
  if (raw.length > PRODUCT_IMPORT_MAX_BYTES)
    return NextResponse.json({ error: 'CSV is too large (max 1 MB).' }, { status: 413 });
  let csv = raw; let preview = false;
  if (raw.trim().startsWith('{')) {
    try { const j = JSON.parse(raw); csv = String(j?.csv || ''); preview = !!j?.preview; }
    catch { /* fall through as CSV */ }
  }
  const parsed = parseProductCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  const existing = await prisma.product.findMany({
    where: { storeId: sid }, select: { id: true, slug: true, sku: true },
  });
  const bySlug = new Map(existing.map(p => [p.slug, p]));
  const bySku = new Map(existing.filter(p => p.sku).map(p => [p.sku.toLowerCase(), p]));

  if (preview) {
    // Two-step import: report what would happen, write nothing.
    let wouldCreate = 0, wouldUpdate = 0;
    for (const row of parsed.rows) {
      const wantedSlug = slugify(row.slug || row.title) || slugify(row.title);
      if (bySlug.has(wantedSlug) || (row.sku && bySku.has(row.sku.toLowerCase()))) wouldUpdate++;
      else wouldCreate++;
    }
    return NextResponse.json({ ok: true, preview: true, wouldCreate, wouldUpdate,
      errors: parsed.errors.slice(0, 20) });
  }
  let created = 0, updated = 0;
  const errors = [...parsed.errors];
  for (const row of parsed.rows) {
    if (row.image && !isValidProductImageUrl(row.image)) {
      errors.push(`"${row.title}": image must be an uploaded file or http(s) URL — row skipped.`);
      continue;
    }
    const wantedSlug = slugify(row.slug || row.title) || slugify(row.title);
    const match = bySlug.get(wantedSlug) || (row.sku ? bySku.get(row.sku.toLowerCase()) : undefined);
    const descriptionHtml = row.descriptionHtml ? sanitizeHtml(row.descriptionHtml) : '';
    const data = {
      title: row.title, price: row.price,
      description: descriptionHtml ? htmlToText(descriptionHtml).slice(0, 5000) : row.description,
      descriptionHtml, shortDescription: row.shortDescription,
      tags: normalizeTags(row.tags), vendor: row.vendor, productType: row.productType,
      seoTitle: row.seoTitle, seoDescription: row.seoDescription,
      visibility: row.visibility, publishAt: row.publishAt ? new Date(row.publishAt) : null,
      compareAt: row.compareAt, stock: row.stock, sku: row.sku,
      status: row.status, featured: row.featured, image: row.image,
    };
    try {
      if (match) {
        await prisma.product.update({ where: { id: match.id }, data });
        const vars = await prisma.variant.findMany({ where: { productId: match.id } });
        if (vars.length === 1)
          await prisma.variant.update({
            where: { id: vars[0].id },
            data: { price: row.price, stock: row.stock, sku: row.sku || vars[0].sku },
          });
        updated++;
      } else {
        let s = wantedSlug, i = 2;
        while (bySlug.has(s)) s = `${wantedSlug}-${i++}`;
        const prod = await prisma.product.create({ data: { storeId: sid, slug: s, ...data } });
        await prisma.variant.create({
          data: { productId: prod.id, title: 'Default', price: row.price, stock: row.stock, sku: row.sku },
        });
        bySlug.set(s, { id: prod.id, slug: s, sku: row.sku });
        if (row.sku) bySku.set(row.sku.toLowerCase(), { id: prod.id, slug: s, sku: row.sku });
        created++;
      }
    } catch {
      errors.push(`"${row.title}": could not save (duplicate slug/SKU?).`);
    }
  }
  await logActivity(ctx.user.email, 'store.import-products',
    `${slug} created=${created} updated=${updated} errors=${errors.length}`);
  return NextResponse.json({ ok: true, created, updated, errors: errors.slice(0, 20) });
}
