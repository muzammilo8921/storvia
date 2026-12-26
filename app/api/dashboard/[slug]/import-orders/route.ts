import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity, rateLimit } from '@/lib/auth';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseOrderCsv, ORDER_IMPORT_MAX_BYTES } from '@/lib/order-csv';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';

export const dynamic = 'force-dynamic';

// POST /api/dashboard/:slug/import-orders — owner/admin only.
// Storvia / Shopify / WooCommerce order CSV (FEATURE-PARITY §03 #11).
// JSON {csv, preview, decrementStock}.
// CREATE-ONLY: an order number that already exists in this store is a
// skipped conflict — import never updates, deletes, or upserts an
// existing order (live, paid, final, or previously imported alike),
// and never touches its items. A legacy duplicatePolicy:'update' in
// the body is ignored. Migrated orders are history: channel='import',
// original date kept, stock is NOT decremented unless decrementStock
// is explicitly true.
// The schema has no importExternal column, so the guard is the
// globally-unique Order.number: a number owned by another store is
// created under a deterministic -<storeslug> suffix, and a re-import
// then matches that suffixed number in this store and skips instead
// of creating a second copy. Preview and confirm share one plan, so
// wouldCreate/wouldSkip always match what confirm does.
const FINAL_STATUSES = ['delivered', 'cancelled', 'refunded', 'returned', 'partially_refunded'];
type Existing = { id: string; number: string; status: string; paymentStatus: string; channel: string };
function conflictReason(o: Existing): string {
  if (o.paymentStatus === 'paid') return 'exists-paid';
  if (FINAL_STATUSES.includes(o.status)) return 'exists-final';
  if (o.channel !== 'import') return 'exists-live';
  return 'exists-imported';
}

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

  const raw = await readTextCapped(req, ORDER_IMPORT_MAX_BYTES).catch(() => null);
  if (raw === null)
    return NextResponse.json({ error: 'CSV is too large (max 2 MB).' }, { status: 413 });
  let csv = raw, preview = false, decrementStock = false, updateRequested = false;
  if (raw.trim().startsWith('{')) {
    try {
      const j = JSON.parse(raw);
      csv = String(j?.csv || ''); preview = !!j?.preview;
      decrementStock = !!j?.decrementStock;
      updateRequested = j?.duplicatePolicy === 'update';
    } catch { /* fall through as CSV */ }
  }
  const parsed = parseOrderCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  const suffixed = (number: string) => `${number}-${slug}`.slice(0, 80);
  // Within-file duplicates: the parser groups line-item rows by number,
  // but guard again here so a repeated number can never create twice.
  const seenInFile = new Set<string>();
  const uniqueRows = [];
  const conflicts: { number: string; reason: string }[] = [];
  for (const row of parsed.rows) {
    const key = row.number.toLowerCase();
    if (seenInFile.has(key)) { conflicts.push({ number: row.number, reason: 'duplicate-in-file' }); continue; }
    seenInFile.add(key);
    uniqueRows.push(row);
  }
  // Look up both the raw number and its rename target, in the case
  // variants a re-import might use (DB uniqueness is case-sensitive,
  // order-number matching here is not).
  const candidates = [...new Set(uniqueRows.flatMap(r =>
    [r.number, suffixed(r.number)].flatMap(n => [n, n.toLowerCase(), n.toUpperCase()])))];
  const [mine, elsewhere] = await Promise.all([
    prisma.order.findMany({ where: { storeId: sid, number: { in: candidates } }, select: { id: true, number: true, status: true, paymentStatus: true, channel: true } }),
    prisma.order.findMany({ where: { number: { in: candidates }, NOT: { storeId: sid } }, select: { number: true } }),
  ]);
  const mineByNumber = new Map(mine.map(o => [o.number.toLowerCase(), o as Existing]));
  const takenElsewhere = new Set(elsewhere.map(o => o.number.toLowerCase()));
  const warnings = [...parsed.warnings];
  if (updateRequested)
    warnings.push('Order import is create-only: existing orders are skipped, never updated.');

  // One plan for preview + confirm. action 'skip' = matched existing
  // (or an unusable rename target); nothing existing is ever written.
  const seenTargets = new Set<string>();
  const plan = uniqueRows.map(row => {
    const key = row.number.toLowerCase();
    const existing = mineByNumber.get(key);
    if (existing) return { row, target: row.number, reason: conflictReason(existing) };
    let target = row.number;
    if (takenElsewhere.has(key)) {
      target = suffixed(row.number);
      const priorImport = mineByNumber.get(target.toLowerCase());
      if (priorImport) return { row, target, reason: conflictReason(priorImport) };
      if (takenElsewhere.has(target.toLowerCase()))
        return { row, target, reason: 'number-taken' };
    }
    if (seenTargets.has(target.toLowerCase()))
      return { row, target, reason: 'duplicate-in-file' };
    seenTargets.add(target.toLowerCase());
    return { row, target, reason: '' };
  });
  for (const p of plan) if (p.reason) conflicts.push({ number: p.row.number, reason: p.reason });
  const renames = plan.filter(p => !p.reason && p.target !== p.row.number);
  if (renames.length)
    warnings.push(`${renames.length} order number(s) already exist on Storvia and will be saved with a -${slug} suffix (e.g. ${renames[0].target}).`);

  if (preview) {
    const wouldCreate = plan.filter(p => !p.reason).length;
    // Conditional stock preview: simulate confirm's conditional
    // decrements (variant then product, only when stock suffices, in
    // file order) so shortfalls are visible before confirming.
    const stockWarnings: string[] = [];
    if (decrementStock) {
      const prods = await prisma.product.findMany({
        where: { storeId: sid },
        select: { id: true, sku: true, stock: true,
          variants: { select: { id: true, sku: true, stock: true } } },
      });
      const stockBySku = new Map<string, {productId: string; variantId?: string}>();
      const productStock = new Map(prods.map(x => [x.id, x.stock]));
      const variantStock = new Map<string, number>();
      for (const x of prods) {
        if (x.sku) stockBySku.set(x.sku.toLowerCase(), {productId: x.id});
        for (const v of x.variants) {
          variantStock.set(v.id, v.stock);
          if (v.sku) stockBySku.set(v.sku.toLowerCase(), {productId: x.id, variantId: v.id});
        }
      }
      for (const {row, reason} of plan) {
        if (reason) continue;
        for (const i of row.items) {
          const hit = i.sku ? stockBySku.get(i.sku.toLowerCase()) : undefined;
          if (!hit) { stockWarnings.push(`Order ${row.number}: no product with SKU "${i.sku || i.title}" — stock not decremented for that item.`); continue; }
          const vStock = hit.variantId ? (variantStock.get(hit.variantId) ?? 0) : Infinity;
          const pStock = productStock.get(hit.productId) ?? 0;
          if (vStock < i.quantity || pStock < i.quantity) {
            stockWarnings.push(`Order ${row.number}: not enough stock for SKU "${i.sku || i.title}" — stock not decremented for that item.`);
            continue;
          }
          if (hit.variantId) variantStock.set(hit.variantId, vStock - i.quantity);
          productStock.set(hit.productId, pStock - i.quantity);
        }
      }
    }
    return NextResponse.json({
      ok: true, preview: true, source: parsed.source, totalRows: parsed.totalRows,
      orders: parsed.rows.length, items: parsed.itemCount, grandTotal: parsed.grandTotal,
      wouldCreate, wouldUpdate: 0, wouldSkip: conflicts.length,
      duplicatePolicy: 'skip', createOnly: true, decrementStock,
      mergedDuplicateRows: parsed.mergedDuplicateRows,
      conflicts: conflicts.slice(0, 50),
      sample: plan.slice(0, 5).map(p => ({
        number: p.row.number, name: p.row.name, email: p.row.email, status: p.row.status,
        total: p.row.total, currency: p.row.currency, items: p.row.items.length,
        exists: !!p.reason, conflict: p.reason || undefined,
        savedAs: p.target !== p.row.number ? p.target : undefined,
      })),
      errors: parsed.errors.slice(0, 50), warnings: [...warnings, ...stockWarnings].slice(0, 30),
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

  let created = 0;
  let skipped = conflicts.length;
  const errors = [...parsed.errors];
  for (const { row, target, reason } of plan) {
    if (reason) continue; // existing order: skipped untouched, by design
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
      // Link (or create) the customer so migrated history shows on
      // profiles. Create-only here too: an existing customer row is
      // never rewritten by an order import.
      let customer = await prisma.customer.findUnique({
        where: { storeId_email: { storeId: sid, email: row.email } },
        select: { id: true },
      });
      if (!customer) {
        try {
          customer = await prisma.customer.create({
            data: { storeId: sid, email: row.email, name: row.name, phone: row.phone,
              address: row.address, city: row.city },
            select: { id: true },
          });
        } catch (e: any) {
          if (e?.code !== 'P2002') throw e;
          customer = await prisma.customer.findUnique({
            where: { storeId_email: { storeId: sid, email: row.email } },
            select: { id: true },
          });
          if (!customer) throw e;
        }
      }
      const timeline = JSON.stringify([{
        id: `import-${Date.now()}`, kind: 'import',
        body: `Imported from ${parsed.source} CSV (original number ${row.number})`,
        actor: ctx.user.email, at: new Date().toISOString(),
      }]);
      await prisma.order.create({
        data: {
          storeId: sid, customerId: customer.id, number: target, channel: 'import', timeline,
          ...data,
          ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
          items: { create: items },
        } as any,
      });
      created++;
      if (decrementStock) {
        for (const i of row.items) {
          const hit = i.sku ? bySku.get(i.sku.toLowerCase()) : undefined;
          if (!hit) { warnings.push(`Order ${row.number}: no product with SKU "${i.sku || i.title}" — stock not decremented for that item.`); continue; }
          // Atomic conditional decrement: variant + product both move
          // or neither does (a half-decrement would corrupt stock and
          // contradict the preview simulation).
          const decremented = await prisma.$transaction(async tx => {
            if (hit.variantId) {
              const r = await tx.variant.updateMany({
                where: { id: hit.variantId, stock: { gte: i.quantity } },
                data: { stock: { decrement: i.quantity } },
              });
              if (!r.count) return false;
            }
            const r = await tx.product.updateMany({
              where: { id: hit.productId, stock: { gte: i.quantity } },
              data: { stock: { decrement: i.quantity } },
            });
            if (!r.count) throw new Error('insufficient-stock');
            return true;
          }).catch(() => false);
          if (!decremented)
            warnings.push(`Order ${row.number}: not enough stock for SKU "${i.sku || i.title}" — stock not decremented for that item.`);
        }
      }
    } catch (e: any) {
      // Unique-number race (concurrent import/checkout): the order now
      // exists, so this row is a skipped conflict, never an update.
      if (e?.code === 'P2002') {
        conflicts.push({ number: row.number, reason: 'exists-race' });
      } else {
        errors.push(`Order ${row.number}: could not save.`);
      }
      skipped++;
    }
  }
  await logActivity(ctx.user.email, 'store.import-orders',
    `${slug} source=${parsed.source} created=${created} updated=0 skipped=${skipped} conflicts=${conflicts.length} errors=${errors.length}`, sid);
  return NextResponse.json({
    ok: true, source: parsed.source, created, updated: 0, skipped,
    createOnly: true, conflicts: conflicts.slice(0, 50),
    mergedDuplicateRows: parsed.mergedDuplicateRows,
    items: parsed.itemCount, errors: errors.slice(0, 50), warnings: warnings.slice(0, 30),
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
