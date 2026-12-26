import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity, rateLimit } from '@/lib/auth';
import { slugify } from '@/lib/utils';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseProductCsv, PRODUCT_IMPORT_MAX_BYTES, type ProductCsvRow } from '@/lib/product-csv';
import { isValidProductImageUrl } from '@/lib/product-images';
import { sanitizeHtml } from '@/lib/sanitize';
import { normalizeTags, htmlToText } from '@/lib/products';
import { syncVariants, skuConflict, barcodeConflict } from '@/lib/product-variants-server';
import { parseOptions } from '@/lib/product-options';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';

export const dynamic = 'force-dynamic';

// POST /api/dashboard/:slug/import-products — owner/admin only.
// Body: raw CSV text or JSON {csv, preview, duplicatePolicy, partial}.
// Storvia / Shopify / WooCommerce product CSV (FEATURE-PARITY E1–E7):
// grouped by handle/parent so all variants + images import. Upserts by
// slug (else variant SKU). duplicatePolicy: 'update' (default) | 'skip'.
// partial: only columns present in the file are written on updates (E7).
// Preview writes nothing and reports source, variant/image counts,
// would-create/update/skip, collections to create, errors + warnings.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const writable = assertStoreWritable(ctx.store as any);
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  if (!rateLimit('import-products:' + ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many imports. Try later.' }, { status: 429 });

  const raw = await readTextCapped(req, PRODUCT_IMPORT_MAX_BYTES).catch(() => null);
  if (raw === null)
    return NextResponse.json({ error: 'CSV is too large (max 2 MB).' }, { status: 413 });
  let csv = raw, preview = false, duplicatePolicy = 'update', partial = false;
  if (raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw);
      csv = String(j?.csv || ''); preview = !!j?.preview; partial = !!j?.partial;
      if (j?.duplicatePolicy === 'skip') duplicatePolicy = 'skip';
    } catch { /* fall through as CSV */ }
  }
  const parsed = parseProductCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  const [existing, collections] = await Promise.all([
    (prisma.product.findMany as any)({
      where: { storeId: sid },
      select: { id: true, slug: true, sku: true, variants: { select: { sku: true, barcode: true } } },
    }),
    prisma.collection.findMany({ where: { storeId: sid }, select: { id: true, title: true, slug: true } }),
  ]);
  const bySlug = new Map(existing.map((p:any) => [p.slug, p]));
  const bySku = new Map<string, (typeof existing)[number]>();
  for (const p of existing) {
    if (p.sku) bySku.set(p.sku.toLowerCase(), p);
    for (const v of p.variants) if (v.sku) bySku.set(v.sku.toLowerCase(), p);
  }
  const matchFor = (row: ProductCsvRow) => {
    const wantedSlug = slugify(row.slug || row.title) || slugify(row.title);
    return bySlug.get(wantedSlug)
      || row.variants.map(v => v.sku && bySku.get(v.sku.toLowerCase())).find(Boolean)
      || undefined;
  };
  const collectionByKey = new Map<string, (typeof collections)[number]>();
  for (const c of collections) {
    collectionByKey.set(c.slug, c);
    collectionByKey.set(c.title.toLowerCase(), c);
  }
  const newCollections = [...new Set(parsed.rows.map(r => r.collection).filter(Boolean))]
    .filter(name => !collectionByKey.has(slugify(name)) && !collectionByKey.has(name.toLowerCase()));

  // Image URLs are validated up front so preview errors match confirm.
  const imageErrors: string[] = [];
  // Keyed by row index, not title: two products may share a title and only
  // the one with the bad image must be skipped.
  const badRows = new Set<number>();
  parsed.rows.forEach((row, i) => {
    const bad = [...row.media.map(m => m.url), ...row.variants.map(v => v.image)]
      .filter(u => u && !isValidProductImageUrl(u));
    if (bad.length) { badRows.add(i); imageErrors.push(`"${row.title}": image must be an uploaded file or http(s) URL (${bad[0].slice(0, 80)}) — product skipped.`); }
  });

  if (preview) {
    // Simulate confirm's conditional skips (SKU/barcode conflicts with
    // other products and with earlier rows in this file) so preview
    // counts match what confirm will actually do.
    const skuOwner = new Map<string, string>();
    const barcodeOwner = new Map<string, string>();
    for (const p of existing) {
      if (p.sku) skuOwner.set(p.sku.trim().toLowerCase(), p.id);
      for (const v of p.variants as any[]) {
        if (v.sku) skuOwner.set(v.sku.trim().toLowerCase(), p.id);
        if (v.barcode) barcodeOwner.set(String(v.barcode).trim().toLowerCase(), p.id);
      }
    }
    const claimedSku = new Set<string>(), claimedBarcode = new Set<string>();
    const conflictErrors: string[] = [];
    let wouldCreate = 0, wouldUpdate = 0, wouldSkip = 0;
    for (const [i, row] of parsed.rows.entries()) {
      if (badRows.has(i)) { wouldSkip++; continue; }
      const match = matchFor(row);
      if (match && duplicatePolicy === 'skip') { wouldSkip++; continue; }
      const skus = row.variants.map(v => v.sku?.trim().toLowerCase()).filter(Boolean) as string[];
      const barcodes = row.variants.map(v => v.barcode?.trim().toLowerCase()).filter(Boolean) as string[];
      const skuHit = skus.find(k => claimedSku.has(k) ||
        (skuOwner.has(k) && skuOwner.get(k) !== match?.id));
      const barcodeHit = barcodes.find(k => claimedBarcode.has(k) ||
        (barcodeOwner.has(k) && barcodeOwner.get(k) !== match?.id));
      if (skuHit || barcodeHit) {
        wouldSkip++;
        conflictErrors.push(`"${row.title}": ${skuHit ? `SKU "${skuHit}"` : `barcode "${barcodeHit}"`} is already used by another product — skipped.`);
        continue;
      }
      skus.forEach(k => claimedSku.add(k));
      barcodes.forEach(k => claimedBarcode.add(k));
      if (match) wouldUpdate++; else wouldCreate++;
    }
    return NextResponse.json({
      ok: true, preview: true, source: parsed.source, totalRows: parsed.totalRows,
      products: parsed.rows.length, variants: parsed.variantCount, images: parsed.imageCount,
      wouldCreate, wouldUpdate, wouldSkip, duplicatePolicy, partial,
      newCollections,
      sample: parsed.rows.slice(0, 5).map(r => ({
        title: r.title, slug: slugify(r.slug || r.title), price: r.price,
        variants: r.variants.length, images: r.media.length, collection: r.collection || '',
        exists: !!matchFor(r),
      })),
      errors: [...parsed.errors, ...imageErrors, ...conflictErrors].slice(0, 50),
      warnings: parsed.warnings.slice(0, 20),
    });
  }

  let created = 0, updated = 0, skipped = 0;
  const errors = [...parsed.errors, ...imageErrors];
  const collectionIdFor = async (name: string): Promise<string | null> => {
    if (!name) return null;
    const hit = collectionByKey.get(slugify(name)) || collectionByKey.get(name.toLowerCase());
    if (hit) return hit.id;
    let s = slugify(name) || 'collection', i = 2;
    while (collectionByKey.has(s)) s = `${slugify(name)}-${i++}`;
    const c = await prisma.collection.create({ data: { storeId: sid, title: name.slice(0, 120), slug: s } });
    collectionByKey.set(c.slug, c); collectionByKey.set(c.title.toLowerCase(), c);
    return c.id;
  };

  for (const [i, row] of parsed.rows.entries()) {
    if (badRows.has(i)) { skipped++; continue; }
    const match = matchFor(row);
    if (match && duplicatePolicy === 'skip') { skipped++; continue; }
    // SKU uniqueness across the store (B7), excluding the product itself.
    const conflict = await skuConflict(prisma, sid,
      row.variants.map(v => v.sku).filter(Boolean), match?.id).catch(() => null);
    if (conflict) { errors.push(`"${row.title}": SKU "${conflict}" is already used by another product — skipped.`); skipped++; continue; }
    const bcConflict = await barcodeConflict(prisma, sid,
      row.variants.map(v => v.barcode).filter(Boolean), match?.id).catch(() => null);
    if (bcConflict) { errors.push(`"${row.title}": barcode "${bcConflict}" is already used by another product — skipped.`); skipped++; continue; }

    const descriptionHtml = row.descriptionHtml ? sanitizeHtml(row.descriptionHtml) : '';
    const full: Record<string, any> = {
      title: row.title, price: row.price, compareAt: row.compareAt, stock: row.stock,
      sku: row.sku, status: row.status, featured: row.featured, image: row.image,
      description: descriptionHtml ? htmlToText(descriptionHtml).slice(0, 5000) : row.description,
      descriptionHtml, shortDescription: row.shortDescription,
      tags: normalizeTags(row.tags), vendor: row.vendor, productType: row.productType,
      seoTitle: row.seoTitle, seoDescription: row.seoDescription,
      visibility: row.visibility, publishAt: row.publishAt ? new Date(row.publishAt) : null,
      weightKg: row.weightKg, requiresShipping: row.requiresShipping,
      options: JSON.stringify(row.options),
      media: JSON.stringify(row.media.map(({ position, ...m }) => m)),
    };
    if (row.collection || !partial) full.collectionId = await collectionIdFor(row.collection);
    const variantInputs = row.variants.map(v => ({
      title: v.title, price: v.price, stock: v.stock, sku: v.sku, barcode: v.barcode || '', weightKg: v.weightKg,
      compareAt: v.compareAt, image: v.image, trackStock: v.trackStock, backorder: v.backorder,
      requiresShipping: v.requiresShipping, active: v.active, isDefault: v.isDefault, position: v.position,
    }));
    try {
      if (match) {
        // Partial mode (E7): write only fields whose column was in the file.
        let data = full;
        if (partial) {
          data = {};
          for (const f of row.presentFields) if (f in full) data[f] = full[f];
          if (row.variantsExplicit) { data.price = row.price; data.stock = row.stock; data.sku = row.sku; }
          if (row.media.length) { data.image = row.image; data.media = full.media; }
          if (row.collection) data.collectionId = full.collectionId;
          if (row.options.length) data.options = full.options;
        }
        await prisma.product.update({ where: { id: match.id }, data });
        if (row.variantsExplicit) {
          await syncVariants(prisma, match.id, variantInputs,
            parseOptions(row.options.length ? full.options : '[]'), full.media);
        } else {
          // Legacy one-row file: only touch a lone Default variant, never
          // wipe real variants the file does not mention.
          const vars = await prisma.variant.findMany({ where: { productId: match.id } });
          if (vars.length === 1)
            await prisma.variant.update({
              where: { id: vars[0].id },
              data: { price: row.price, stock: row.stock, sku: row.sku || vars[0].sku },
            });
        }
        updated++;
      } else {
        const wantedSlug = slugify(row.slug || row.title) || slugify(row.title) || 'product';
        let s = wantedSlug, i = 2;
        while (bySlug.has(s)) s = `${wantedSlug}-${i++}`;
        const prod = await prisma.product.create({ data: { storeId: sid, slug: s, ...full } as any });
        await syncVariants(prisma, prod.id, variantInputs, parseOptions(full.options), full.media);
        const entry = { id: prod.id, slug: s, sku: row.sku, variants: row.variants.map(v => ({ sku: v.sku })) };
        bySlug.set(s, entry as any);
        for (const v of row.variants) if (v.sku) bySku.set(v.sku.toLowerCase(), entry as any);
        created++;
      }
    } catch {
      errors.push(`"${row.title}": could not save (duplicate slug/SKU?).`);
      skipped++;
    }
  }
  await logActivity(ctx.user.email, 'store.import-products',
    `${slug} source=${parsed.source} created=${created} updated=${updated} skipped=${skipped} errors=${errors.length}`, sid);
  return NextResponse.json({
    ok: true, source: parsed.source, created, updated, skipped,
    variants: parsed.variantCount, images: parsed.imageCount,
    errors: errors.slice(0, 50), warnings: parsed.warnings.slice(0, 20),
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
