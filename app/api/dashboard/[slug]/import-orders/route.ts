import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity, rateLimit } from '@/lib/auth';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseOrderCsv, ORDER_IMPORT_MAX_BYTES, type OrderCsvRow } from '@/lib/order-csv';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

// POST /api/dashboard/:slug/import-orders — owner/admin only.
// Storvia / Shopify / WooCommerce order CSV (FEATURE-PARITY §03 #11).
// JSON {csv, preview, duplicatePolicy:'skip'|'update', decrementStock}.
// Migrated orders are history: channel='import', original date kept,
// stock is NOT decremented unless decrementStock is explicitly true.
// Dedupe by order number within the store; Order.number is globally
// unique, so a number owned by another store gets a -<storeslug> suffix
// (reported in warnings) instead of failing the whole import.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const writable = assertStoreWritable(ctx.store as any);
  if (!writable.ok) return NextResponse.json({ error: writable.error }, { status: writable.status });
  if (!rateLimit('import-orders:' + ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many imports. Try later.' }, { status: 429 });

  const raw = await req.text().catch(() => '');
  if (raw.length > ORDER_IMPORT_MAX_BYTES)
    return NextResponse.json({ error: 'CSV is too large (max 2 MB).' }, { status: 413 });
  let csv = raw, preview = false, duplicatePolicy = 'skip', decrementStock = false;
  if (raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw);
      csv = String(j?.csv || ''); preview = !!j?.preview;
      decrementStock = !!j?.decrementStock;
      if (j?.duplicatePolicy === 'update') duplicatePolicy = 'update';
    } catch { /* fall through as CSV */ }
  }
  const parsed = parseOrderCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  const numbers = parsed.rows.map(r => r.number);
  const [mine, elsewhere] = await Promise.all([
    prisma.order.findMany({ where: { storeId: sid, number: { in: numbers } }, select: { id: true, number: true, status: true, paymentStatus: true, channel: true } }),
    prisma.order.findMany({ where: { number: { in: numbers }, NOT: { storeId: sid } }, select: { number: true } }),
  ]);
  const mineByNumber = new Map(mine.map(o => [o.number.toLowerCase(), o]));
  const takenElsewhere = new Set(elsewhere.map(o => o.number.toLowerCase()));
  const warnings = [...parsed.warnings];
  const renames = parsed.rows.filter(r => !mineByNumber.has(r.number.toLowerCase())
    && takenElsewhere.has(r.number.toLowerCase()));
  if (renames.length)
    warnings.push(`${renames.length} order number(s) already exist on Storvia and will be saved with a -${slug} suffix (e.g. ${renames[0].number}-${slug}).`);

  if (preview) {
    let wouldCreate = 0, wouldUpdate = 0, wouldSkip = 0;
    for (const row of parsed.rows) {
      if (mineByNumber.has(row.number.toLowerCase())) {
        if (duplicatePolicy === 'update') wouldUpdate++; else wouldSkip++;
      } else wouldCreate++;
    }
    return NextResponse.json({
      ok: true, preview: true, source: parsed.source, totalRows: parsed.totalRows,
      orders: parsed.rows.length, items: parsed.itemCount, grandTotal: parsed.grandTotal,
      wouldCreate, wouldUpdate, wouldSkip, duplicatePolicy, decrementStock,
      sample: parsed.rows.slice(0, 5).map(r => ({
        number: r.number, name: r.name, email: r.email, status: r.status,
        total: r.total, currency: r.currency, items: r.items.length,
        exists: mineByNumber.has(r.number.toLowerCase()),
      })),
      errors: parsed.errors.slice(0, 50), warnings: warnings.slice(0, 30),
    });
  }

  // Product lookup for item linking + optional stock decrement.
  const products = await prisma.product.findMany({
    where: { storeId: sid },
    select: { id: true, title: true, sku: true, stock: true,
      variants: { select: { id: true, title: true, sku: true, stock: true } } },
  });
  const bySku = new Map<string, { productId: string; variantId?: string }>();
  const byTitle = new Map<string, string>();
  for (const p of products) {
    byTitle.set(p.title.toLowerCase(), p.id);
    if (p.sku) bySku.set(p.sku.toLowerCase(), { productId: p.id });
    for (const v of p.variants) if (v.sku) bySku.set(v.sku.toLowerCase(), { productId: p.id, variantId: v.id });
  }

  let created = 0, updated = 0, skipped = 0;
  const errors = [...parsed.errors];
  for (const row of parsed.rows) {
    const existing:any = mineByNumber.get(row.number.toLowerCase());
    if (existing && duplicatePolicy === 'skip') { skipped++; continue; }
    // Update guard: a live (non-imported) order, a paid order, or a
    // terminal order can never be rewritten by a CSV import.
    if (existing && (existing.channel !== 'import' || existing.paymentStatus === 'paid'
        || ['delivered','cancelled','refunded','returned'].includes(existing.status))) {
      skipped++; errors.push(`Order ${row.number}: existing live/paid/final order was not changed by import.`); continue;
    }
    const data = {
      name: row.name, email: row.email, phone: row.phone, address: row.address,
      city: row.city, province: row.province, postalCode: row.postalCode,
      status: row.status, paymentMethod: row.paymentMethod, paymentStatus: row.paymentStatus,
      currency: row.currency, subtotal: row.subtotal, discount: row.discount,
      shipping: row.shipping, tax: row.tax, total: row.total,
      discountCode: row.discountCode, note: row.note,
      tags: JSON.stringify(row.tags),
      ...(row.status === 'delivered' && row.createdAt ? { deliveredAt: new Date(row.createdAt) } : {}),
      ...(row.paymentStatus === 'paid' ? { paidMinor: Math.round(row.total * 100) } : {}),
    };
    const items = row.items.map(i => ({
      title: i.title, variant: i.variant, price: i.price, quantity: i.quantity,
      productId: (i.sku && bySku.get(i.sku.toLowerCase())?.productId)
        || byTitle.get(i.title.toLowerCase()) || null,
    }));
    try {
      // Link (or create) the customer so migrated history shows on profiles.
      const customer = await prisma.customer.upsert({
        where: { storeId_email: { storeId: sid, email: row.email } },
        update: {},
        create: { storeId: sid, email: row.email, name: row.name, phone: row.phone,
          address: row.address, city: row.city },
      });
      if (existing) {
        await prisma.$transaction([
          prisma.order.update({ where: { id: existing.id }, data: { ...data, customerId: customer.id } }),
          prisma.orderItem.deleteMany({ where: { orderId: existing.id } }),
          ...(items.length ? [prisma.orderItem.createMany({
            data: items.map(i => ({ ...i, orderId: existing.id })) })] : []),
        ]);
        updated++;
        if (decrementStock) warnings.push(`Order ${row.number}: already existed — stock was not decremented again on update.`);
      } else {
        let number = row.number;
        if (takenElsewhere.has(number.toLowerCase())) number = `${row.number}-${slug}`.slice(0, 80);
        const timeline = JSON.stringify([{
          id: `import-${Date.now()}`, kind: 'import',
          body: `Imported from ${parsed.source} CSV (original number ${row.number})`,
          actor: ctx.user.email, at: new Date().toISOString(),
        }]);
        await prisma.order.create({
          data: {
            storeId: sid, customerId: customer.id, number, channel: 'import', timeline,
            ...data,
            ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
            items: { create: items },
          } as any,
        });
        mineByNumber.set(row.number.toLowerCase(), { id: '', number, status: row.status, paymentStatus: row.paymentStatus, channel: 'import' });
        created++;
        if (decrementStock) {
          for (const i of row.items) {
            const hit = i.sku ? bySku.get(i.sku.toLowerCase()) : undefined;
            if (!hit) { warnings.push(`Order ${row.number}: no product with SKU "${i.sku || i.title}" — stock not decremented for that item.`); continue; }
            let decremented = true;
            if (hit.variantId) {
              const r = await prisma.variant.updateMany({
                where: { id: hit.variantId, stock: { gte: i.quantity } },
                data: { stock: { decrement: i.quantity } },
              });
              decremented = r.count > 0;
            }
            if (decremented) {
              const r = await prisma.product.updateMany({
                where: { id: hit.productId, stock: { gte: i.quantity } },
                data: { stock: { decrement: i.quantity } },
              });
              decremented = r.count > 0;
            }
            if (!decremented)
              warnings.push(`Order ${row.number}: not enough stock for SKU "${i.sku || i.title}" — stock not decremented for that item.`);
          }
        }
      }
    } catch {
      errors.push(`Order ${row.number}: could not save (duplicate number?).`);
      skipped++;
    }
  }
  await logActivity(ctx.user.email, 'store.import-orders',
    `${slug} source=${parsed.source} created=${created} updated=${updated} skipped=${skipped} errors=${errors.length}`, sid);
  return NextResponse.json({
    ok: true, source: parsed.source, created, updated, skipped,
    items: parsed.itemCount, errors: errors.slice(0, 50), warnings: warnings.slice(0, 30),
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
