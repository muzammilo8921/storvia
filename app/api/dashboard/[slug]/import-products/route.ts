import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { slugify } from '@/lib/utils';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseProductCsv, PRODUCT_IMPORT_MAX_BYTES, type ProductCsvRow } from '@/lib/product-csv';
import { isValidProductImageUrl } from '@/lib/product-images';
import { sanitizeHtml } from '@/lib/sanitize';
import { normalizeTags, htmlToText } from '@/lib/products';
import { variantRows, skuConflict, barcodeConflict } from '@/lib/product-variants-server';
import { parseOptions } from '@/lib/product-options';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142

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
  if (await sharedRateLimited(null, 'import-products', ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many imports. Try later.' }, { status: 429 });

  const raw = await readTextCapped(req, PRODUCT_IMPORT_MAX_BYTES).catch(() => null);
  if (raw === null)
    return NextResponse.json({ error: 'CSV is too large (max 2 MB).' }, { status: 413 });
  let csv = raw, preview = false, duplicatePolicy = 'update', partial = false;
  if (raw.trim().startsWith('{')) {
    // Strict JSON envelope: no silent fallback to treating a malformed /
    // wrong-typed JSON body as CSV, and no String() coercion of objects.
    let j: any = null;
    try { j = JSON.parse(raw); } catch { /* handled below */ }
    if (!j || typeof j !== 'object' || Array.isArray(j) || typeof j.csv !== 'string'
      || (j.preview !== undefined && typeof j.preview !== 'boolean')
      || (j.partial !== undefined && typeof j.partial !== 'boolean')
      || (j.duplicatePolicy !== undefined && !['update', 'skip'].includes(j.duplicatePolicy)))
      return NextResponse.json({ error: 'Invalid import request.' }, { status: 400 });
    csv = j.csv; preview = !!j.preview; partial = !!j.partial;
    if (j.duplicatePolicy === 'skip') duplicatePolicy = 'skip';
  }
  const parsed = parseProductCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  const [existing, collections] = await Promise.all([
    (prisma.product.findMany as any)({
      where: { storeId: sid },
      select: { id: true, slug: true, sku: true, stock: true, variants: { select: { sku: true, barcode: true, title: true, stock: true } } },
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
    // Intra-file duplicates are simulated with owners: a second row with
    // the same slug (case-insensitive via slugify) updates/skips the first
    // row's product instead of creating a suffixed copy, and its SKU /
    // barcode only conflicts when claimed by a DIFFERENT product.
    const claimedSku = new Map<string, string>(), claimedBarcode = new Map<string, string>();
    const claimedSlug = new Map<string, string>(); // slug -> owner (product id or slug:key)
    const intraDupIndexes = new Set<number>();
    const conflictErrors: string[] = [];
    let wouldCreate = 0, wouldUpdate = 0, wouldSkip = 0;
    for (const [i, row] of parsed.rows.entries()) {
      if (badRows.has(i)) { wouldSkip++; continue; }
      const match = matchFor(row);
      const wantedSlug = slugify(row.slug || row.title) || slugify(row.title);
      const skus = row.variants.map(v => v.sku?.trim().toLowerCase()).filter(Boolean) as string[];
      const barcodes = row.variants.map(v => v.barcode?.trim().toLowerCase()).filter(Boolean) as string[];
      const intraDup = !!wantedSlug && claimedSlug.has(wantedSlug);
      const intraOwner = intraDup ? claimedSlug.get(wantedSlug) : undefined;
      // Confirm also resolves an intra-file duplicate by SKU (bySku entry
      // from the earlier row) even when the slug differs: preview must
      // count that as update/skip of the earlier product, not a conflict.
      const intraSkuOwner = !match && !intraDup
        ? skus.map(k => claimedSku.get(k)).find(Boolean) : undefined;
      if (intraDup || intraSkuOwner) intraDupIndexes.add(i);
      const intraAnyOwner = intraOwner || intraSkuOwner;
      const effectiveMatchId = match?.id || (intraAnyOwner && !intraAnyOwner.startsWith('slug:') ? intraAnyOwner : undefined);
      if ((match || intraDup || intraSkuOwner) && duplicatePolicy === 'skip') { wouldSkip++; continue; }
      const owner = match?.id || intraAnyOwner || ('slug:' + wantedSlug);
      const skuHit = skus.find(k => (claimedSku.has(k) && claimedSku.get(k) !== owner && claimedSku.get(k) !== effectiveMatchId) ||
        (skuOwner.has(k) && skuOwner.get(k) !== effectiveMatchId));
      const barcodeHit = barcodes.find(k => (claimedBarcode.has(k) && claimedBarcode.get(k) !== owner && claimedBarcode.get(k) !== effectiveMatchId) ||
        (barcodeOwner.has(k) && barcodeOwner.get(k) !== effectiveMatchId));
      if (skuHit || barcodeHit) {
        wouldSkip++;
        conflictErrors.push(`"${row.title}": ${skuHit ? `SKU "${skuHit}"` : `barcode "${barcodeHit}"`} is already used by another product — skipped.`);
        continue;
      }
      skus.forEach(k => claimedSku.set(k, owner));
      barcodes.forEach(k => claimedBarcode.set(k, owner));
      if (wantedSlug && !claimedSlug.has(wantedSlug)) claimedSlug.set(wantedSlug, owner);
      if (match || intraDup || intraSkuOwner) wouldUpdate++; else wouldCreate++;
    }
    return NextResponse.json({
      ok: true, preview: true, source: parsed.source, totalRows: parsed.totalRows,
      products: parsed.rows.length, variants: parsed.variantCount, images: parsed.imageCount,
      wouldCreate, wouldUpdate, wouldSkip, duplicatePolicy, partial,
      newCollections,
      sample: parsed.rows.slice(0, 5).map((r, i) => ({
        title: r.title, slug: slugify(r.slug || r.title), price: r.price,
        variants: r.variants.length, images: r.media.length, collection: r.collection || '',
        exists: !!matchFor(r) || intraDupIndexes.has(i),
      })),
      errors: [...parsed.errors, ...imageErrors, ...conflictErrors].slice(0, 50),
      warnings: parsed.warnings.slice(0, 20),
    });
  }

  let created = 0, updated = 0, skipped = 0;
  // next142: product.created/updated parity — import minted/rewrote
  // products silently. Collected per product (intra-file duplicate =
  // one event, created wins, final row state) and emitted after the
  // loop; preview returns above and skip/conflict rows never collect.
  const webhookKinds=new Map<string,string>();
  const errors = [...parsed.errors, ...imageErrors];
  const warnings = [...parsed.warnings];
  // Collection lookup/creation inside the row transaction; the cache is
  // only updated after commit so a rolled-back row never leaves a phantom
  // collection id for later rows.
  const collectionIdFor = async (tx: any, name: string):
    Promise<{ id: string | null; created?: { id: string; slug: string; title: string } }> => {
    if (!name) return { id: null };
    const hit = collectionByKey.get(slugify(name)) || collectionByKey.get(name.toLowerCase());
    if (hit) return { id: hit.id };
    let s = slugify(name) || 'collection', i = 2;
    while (collectionByKey.has(s)
      || await tx.collection.findFirst({ where: { storeId: sid, slug: s }, select: { id: true } }))
      s = `${slugify(name)}-${i++}`;
    const c = await tx.collection.create({ data: { storeId: sid, title: name.slice(0, 120), slug: s } });
    return { id: c.id, created: { id: c.id, slug: c.slug, title: c.title } };
  };
  // Variant sync on the transaction client (same stable-identity rules as
  // lib syncVariants: match by title case-insensitively, soft-disable
  // removed variants) so product + variants + stock commit or roll back
  // together — never a product whose stock disagrees with its variants.
  // Stock is written compare-and-swap against the snapshot taken before
  // the import (or the in-tx read for a variant the snapshot did not
  // know): a checkout decrement that landed after the snapshot must not
  // be resurrected by the file's absolute stock value. On CAS miss the
  // live stock is preserved and a warning is reported.
  const syncVariantsTx = async (tx: any, productId: string, inputs: any[],
    options: ReturnType<typeof parseOptions>, mediaJson: unknown,
    snapshotStockByTitle?: Map<string, number>): Promise<string[]> => {
    const stockWarnings: string[] = [];
    const rows = variantRows(productId, inputs as any, options, mediaJson);
    const existingVars = await tx.variant.findMany({ where: { productId } });
    const byTitle = new Map<string, any>(existingVars.map((v: any) => [v.title.toLowerCase(), v]));
    const kept = new Set<string>();
    for (const rowV of rows) {
      const m = byTitle.get(rowV.title.toLowerCase());
      if (m) {
        kept.add(m.id);
        const { productId: _p, stock: fileStock, ...data } = rowV as any;
        await tx.variant.update({ where: { id: m.id }, data });
        const expected = snapshotStockByTitle?.get(rowV.title.toLowerCase()) ?? m.stock;
        const cas = await tx.variant.updateMany({
          where: { id: m.id, productId, stock: expected }, data: { stock: fileStock },
        });
        if (!cas.count)
          stockWarnings.push(`Variant "${rowV.title}": stock changed during import — live stock kept, file stock not applied.`);
      } else await tx.variant.create({ data: rowV });
    }
    for (const v of existingVars)
      if (!kept.has(v.id) && v.active !== false)
        await tx.variant.update({ where: { id: v.id }, data: { active: false, isDefault: false } });
    return stockWarnings;
  };

  for (const [i, row] of parsed.rows.entries()) {
    if (badRows.has(i)) { skipped++; continue; }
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
    const variantInputs = row.variants.map(v => ({
      title: v.title, price: v.price, stock: v.stock, sku: v.sku, barcode: v.barcode || '', weightKg: v.weightKg,
      compareAt: v.compareAt, image: v.image, trackStock: v.trackStock, backorder: v.backorder,
      requiresShipping: v.requiresShipping, active: v.active, isDefault: v.isDefault, position: v.position,
    }));
    const wantedSlug = slugify(row.slug || row.title) || slugify(row.title) || 'product';
    try {
      // One transaction per product row, serialized per store on Postgres:
      // match refresh, SKU/barcode conflict re-check, collection creation,
      // product write and variant/stock sync are atomic. A concurrent
      // import cannot slip a duplicate slug/SKU/barcode between the
      // preview snapshot and the write, and a failed row leaves nothing.
      let outcome: any;
      for (let attempt = 0; ; attempt++) {
       try {
        outcome = await prisma.$transaction(async (tx: any) => {
        if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'import-products:' + sid}))`;
        let match: any = matchFor(row);
        if (!match) {
          // Refresh by slug under the lock (concurrent import may have
          // created it after our snapshot): update/skip it, never suffix.
          match = await tx.product.findFirst({
            where: { storeId: sid, slug: wantedSlug },
            select: { id: true, slug: true, sku: true, stock: true, variants: { select: { sku: true, barcode: true, title: true, stock: true } } },
          }) || undefined;
        }
        if (match && duplicatePolicy === 'skip') return { kind: 'skip' as const, warnings: [] as string[] };
        // Fail closed: a failed conflict lookup must not read as
        // "no conflict" and let a duplicate SKU/barcode through.
        const conflict = await skuConflict(tx, sid,
          row.variants.map(v => v.sku).filter(Boolean), match?.id);
        if (conflict) throw new Error('SKU_CONFLICT:' + conflict);
        const bcConflict = await barcodeConflict(tx, sid,
          row.variants.map(v => v.barcode).filter(Boolean), match?.id);
        if (bcConflict) throw new Error('BARCODE_CONFLICT:' + bcConflict);
        let createdCollection: { id: string; slug: string; title: string } | undefined;
        if (row.collection || !partial) {
          const c = await collectionIdFor(tx, row.collection);
          full.collectionId = c.id; createdCollection = c.created;
        }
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
          const rowWarnings: string[] = [];
          const { stock: fileStock, ...dataNoStock } = data;
          const upd = await tx.product.updateMany({ where: { id: match.id, storeId: sid }, data: dataNoStock });
          if (!upd.count) throw new Error('MATCH_GONE');
          if (fileStock !== undefined) {
            // CAS against the pre-import snapshot stock (see syncVariantsTx).
            const expected = typeof match.stock === 'number' ? match.stock : fileStock;
            const cas = await tx.product.updateMany({
              where: { id: match.id, storeId: sid, stock: expected }, data: { stock: fileStock },
            });
            if (!cas.count)
              rowWarnings.push(`"${row.title}": stock changed during import — live stock kept, file stock not applied.`);
          }
          const snapshotStockByTitle = new Map<string, number>(
            (match.variants || []).filter((v: any) => v.title)
              .map((v: any) => [String(v.title).toLowerCase(), v.stock]));
          if (row.variantsExplicit) {
            rowWarnings.push(...await syncVariantsTx(tx, match.id, variantInputs,
              parseOptions(row.options.length ? full.options : '[]'), full.media, snapshotStockByTitle));
          } else {
            // Legacy one-row file: only touch a lone Default variant, never
            // wipe real variants the file does not mention.
            const vars = await tx.variant.findMany({ where: { productId: match.id } });
            if (vars.length === 1) {
              await tx.variant.update({
                where: { id: vars[0].id },
                data: { price: row.price, sku: row.sku || vars[0].sku },
              });
              const expected = snapshotStockByTitle.get(String(vars[0].title).toLowerCase()) ?? vars[0].stock;
              const cas = await tx.variant.updateMany({
                where: { id: vars[0].id, productId: match.id, stock: expected },
                data: { stock: row.stock },
              });
              if (!cas.count)
                rowWarnings.push(`"${row.title}": variant stock changed during import — live stock kept.`);
            }
          }
          return { kind: 'updated' as const, id: match.id, slug: match.slug, createdCollection, warnings: rowWarnings };
        }
        let s = wantedSlug, n = 2;
        while (bySlug.has(s)
          || await tx.product.findFirst({ where: { storeId: sid, slug: s }, select: { id: true } }))
          s = `${wantedSlug}-${n++}`;
        const prod = await tx.product.create({ data: { storeId: sid, slug: s, ...full } as any });
        await syncVariantsTx(tx, prod.id, variantInputs, parseOptions(full.options), full.media);
        return { kind: 'created' as const, id: prod.id, slug: s, createdCollection, warnings: [] as string[] };
        }, { timeout: 30000, maxWait: 10000 });
        break;
       } catch (e: any) {
        // Unique race with a writer outside the import lock (manual
        // collection/product create): retry once — the in-tx refresh
        // then finds the winner instead of skipping the row.
        if (e?.code === 'P2002' && attempt === 0) continue;
        throw e;
       }
      }
      if (outcome.kind === 'skip') { skipped++; continue; }
      if (outcome.warnings?.length) warnings.push(...outcome.warnings);
      if (outcome.createdCollection) {
        collectionByKey.set(outcome.createdCollection.slug, outcome.createdCollection as any);
        collectionByKey.set(outcome.createdCollection.title.toLowerCase(), outcome.createdCollection as any);
      }
      // Intra-file duplicates resolve to this product for later rows
      // (by slug and by SKU), matching the preview simulation.
      const entry = { id: outcome.id, slug: outcome.slug, sku: row.sku, stock: row.stock, variants: row.variants.map(v => ({ sku: v.sku, barcode: v.barcode, title: v.title, stock: v.stock })) };
      bySlug.set(outcome.slug, entry as any);
      if (!bySlug.has(wantedSlug)) bySlug.set(wantedSlug, entry as any);
      for (const v of row.variants) if (v.sku) bySku.set(v.sku.toLowerCase(), entry as any);
      if (outcome.kind === 'created') created++; else updated++;
      if(outcome.kind==='created'||!webhookKinds.has(outcome.id))webhookKinds.set(outcome.id,outcome.kind);
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (msg.startsWith('SKU_CONFLICT:'))
        errors.push(`"${row.title}": SKU "${msg.slice(13)}" is already used by another product — skipped.`);
      else if (msg.startsWith('BARCODE_CONFLICT:'))
        errors.push(`"${row.title}": barcode "${msg.slice(17)}" is already used by another product — skipped.`);
      else errors.push(`"${row.title}": could not save (duplicate slug/SKU?).`);
      skipped++;
    }
  }
  // Fresh final rows for the payloads; a failed read must not fail an
  // already-committed import — it only loses these events.
  if (webhookKinds.size) {
    const fresh = await prisma.product.findMany({
      where: { storeId: sid, id: { in: [...webhookKinds.keys()] } },
    }).catch(() => [] as any[]);
    for (const p of fresh as any[])
      emitWebhook(sid,p.id&&webhookKinds.get(p.id)==='created'?'product.created':'product.updated',productWebhookData(p)).catch(()=>{});
  }
  await logActivity(ctx.user.email, 'store.import-products',
    `${slug} source=${parsed.source} created=${created} updated=${updated} skipped=${skipped} errors=${errors.length}`, sid);
  return NextResponse.json({
    ok: true, source: parsed.source, created, updated, skipped,
    variants: parsed.variantCount, images: parsed.imageCount,
    errors: errors.slice(0, 50), warnings: warnings.slice(0, 20),
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
