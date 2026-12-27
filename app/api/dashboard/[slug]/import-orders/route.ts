import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import { parseOrderCsv, ORDER_IMPORT_MAX_BYTES } from '@/lib/order-csv';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';
import { randomUUID, createHash } from 'node:crypto';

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
  if (await sharedRateLimited(null, 'import-orders', ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many imports. Try later.' }, { status: 429 });

  const raw = await readTextCapped(req, ORDER_IMPORT_MAX_BYTES).catch(() => null);
  if (raw === null)
    return NextResponse.json({ error: 'CSV is too large (max 2 MB).' }, { status: 413 });
  let csv = raw, preview = false, decrementStock = false, updateRequested = false;
  if (raw.trim().startsWith('{')) {
    // Strict JSON envelope: no silent fallback to treating malformed /
    // wrong-typed JSON as CSV, and no String() coercion of objects.
    let j: any = null;
    try { j = JSON.parse(raw); } catch { /* handled below */ }
    if (!j || typeof j !== 'object' || Array.isArray(j) || typeof j.csv !== 'string'
      || (j.preview !== undefined && typeof j.preview !== 'boolean')
      || (j.decrementStock !== undefined && typeof j.decrementStock !== 'boolean')
      || (j.duplicatePolicy !== undefined && !['skip', 'update'].includes(j.duplicatePolicy)))
      return NextResponse.json({ error: 'Invalid import request.' }, { status: 400 });
    csv = j.csv; preview = !!j.preview;
    decrementStock = !!j.decrementStock;
    updateRequested = j.duplicatePolicy === 'update';
  }
  const parsed = parseOrderCsv(csv);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const sid = ctx.store.id;
  // Deterministic rename target. When number+slug would overflow the
  // 80-char cap, plain truncation cuts the slug tail and two stores
  // sharing a slug prefix collide on one target — keep a slug hash so
  // targets stay distinct per store (unchanged when it already fits).
  const suffixed = (number: string) => {
    const full = `${number}-${slug}`;
    if (full.length <= 80) return full;
    const h = createHash('sha256').update(slug).digest('hex').slice(0, 8);
    const keep = Math.max(0, 80 - number.length - h.length - 2);
    return `${number}-${slug.slice(0, keep)}-${h}`.slice(0, 80);
  };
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
  // Look up both the raw number and its rename target case-INSENSITIVELY
  // (DB uniqueness is case-sensitive, order-number matching here is not):
  // an existing 'AbC-1' must block importing 'aBc-1' as a second order,
  // not just the lower/upper spellings. Chunked OR-equals-insensitive;
  // falls back to exact candidate spellings if the DB rejects the mode.
  const wanted = [...new Set(uniqueRows.flatMap(r =>
    [r.number.toLowerCase(), suffixed(r.number).toLowerCase()]))];
  const lookup = async (where: any, select: any) => {
    const out: any[] = [];
    for (let i = 0; i < wanted.length; i += 100) {
      const chunk = wanted.slice(i, i + 100);
      const rows = await prisma.order.findMany({
        where: { ...where, OR: chunk.map(n => ({ number: { equals: n, mode: 'insensitive' as const } })) },
        select,
      }).catch(() => prisma.order.findMany({
        where: { ...where, number: { in: chunk.flatMap(n => [n, n.toUpperCase()]) } }, select,
      }));
      out.push(...rows);
    }
    return out;
  };
  const [mine, elsewhere] = await Promise.all([
    lookup({ storeId: sid }, { id: true, number: true, status: true, paymentStatus: true, channel: true }),
    lookup({ NOT: { storeId: sid } }, { number: true }),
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

  // Scoped product lookup: only rows this file can reference (by SKU —
  // product or variant — or by title), never the whole catalog. A large
  // store's preview/confirm previously loaded every product+variant on
  // each of 10 imports/hr. Case-insensitive chunked OR, exact fallback.
  const loadFileProducts = async () => {
    const skus = [...new Set(plan.flatMap(p => p.row.items
      .map(i => (i.sku || '').trim().toLowerCase()).filter(Boolean)))];
    const titles = [...new Set(plan.flatMap(p => p.row.items
      .map(i => (i.title || '').trim().toLowerCase()).filter(Boolean)))];
    const select = { id: true, title: true, sku: true, stock: true,
      variants: { select: { id: true, title: true, sku: true, stock: true } } };
    const byId = new Map<string, any>();
    const run = async (where: any) => {
      const rows = await prisma.product.findMany(
        { where: { storeId: sid, ...where }, select,
          orderBy: { createdAt: 'asc' } }).catch(() => []);
      for (const r of rows as any[]) byId.set(r.id, r);
    };
    for (let i = 0; i < skus.length; i += 100) {
      const chunk = skus.slice(i, i + 100);
      const before = byId.size;
      await run({ OR: [
        ...chunk.map(s => ({ sku: { equals: s, mode: 'insensitive' as const } })),
        { variants: { some: { OR: chunk.map(s =>
          ({ sku: { equals: s, mode: 'insensitive' as const } })) } } },
      ] });
      if (byId.size === before) await run({ OR: [
        { sku: { in: chunk.flatMap(s => [s, s.toUpperCase()]) } },
        { variants: { some: { sku: { in: chunk.flatMap(s => [s, s.toUpperCase()]) } } } },
      ] });
    }
    for (let i = 0; i < titles.length; i += 100) {
      const chunk = titles.slice(i, i + 100);
      const before = byId.size;
      await run({ OR: chunk.map(t =>
        ({ title: { equals: t, mode: 'insensitive' as const } })) });
      if (byId.size === before)
        await run({ title: { in: chunk } });
    }
    return [...byId.values()];
  };

  if (preview) {
    const wouldCreate = plan.filter(p => !p.reason).length;
    // Conditional stock preview: simulate confirm's conditional
    // decrements (variant then product, only when stock suffices, in
    // file order) so shortfalls are visible before confirming.
    const stockWarnings: string[] = [];
    if (decrementStock) {
      const prods = await loadFileProducts();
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

  // Product lookup for item linking + optional stock decrement (scoped
  // to this file's SKUs/titles — see loadFileProducts).
  const products = await loadFileProducts();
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
      ...(row.paymentStatus === 'paid' ? { paidMinor: Math.min(2_147_483_647, Math.round(row.total * 100)) } : {}),
    };
    const items = row.items.map(i => ({
      title: i.title, variant: i.variant, price: i.price, quantity: i.quantity,
      productId: (i.sku && bySku.get(i.sku.toLowerCase())?.productId)
        || byTitle.get(i.title.toLowerCase()) || null,
    }));
    // One transaction per order: customer link/create, the order with its
    // timeline, and every stock decrement commit or roll back together —
    // no orphan customer from a failed order, no order whose stock move
    // half-happened. Insufficient stock for an item is still a warning
    // (preview semantics), with that item's variant decrement compensated
    // inside the same transaction so variant+product never diverge.
    let done = false;
    let liveTarget = target;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const rowWarnings: string[] = [];
      try {
        await prisma.$transaction(async (tx: any) => {
          if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'import-orders:' + sid}))`;
          // Re-check the target number case-insensitively under the lock:
          // a concurrent import/checkout that created it wins, this row
          // is a skipped conflict (create-only, never an update).
          const raced = await tx.order.findFirst({
            where: { number: { equals: liveTarget, mode: 'insensitive' } },
            select: { id: true, storeId: true },
          }).catch(() => tx.order.findFirst({
            where: { number: liveTarget }, select: { id: true, storeId: true } }));
          // Same-store winner = true duplicate (skip, create-only).
          // Other-store winner = rename under the suffix and retry.
          if (raced) throw new Error(raced.storeId === sid ? 'DUPLICATE_RACE' : 'DUPLICATE_RACE_OTHER');
          // Link (or create) the customer so migrated history shows on
          // profiles. Create-only here too: an existing customer row is
          // never rewritten by an order import. Email match is
          // case-insensitive so a mixed-case existing customer is linked,
          // not duplicated.
          let customer = await tx.customer.findFirst({
            where: { storeId: sid, email: { equals: row.email, mode: 'insensitive' } },
            select: { id: true },
          }).catch(() => tx.customer.findUnique({
            where: { storeId_email: { storeId: sid, email: row.email } }, select: { id: true },
          }));
          if (!customer) {
            customer = await tx.customer.create({
              data: { storeId: sid, email: row.email, name: row.name, phone: row.phone,
                address: row.address, city: row.city },
              select: { id: true },
            });
          }
          const timeline = JSON.stringify([{
            id: `import-${randomUUID()}`, kind: 'import',
            body: `Imported from ${parsed.source} CSV (original number ${row.number})`,
            actor: ctx.user.email, at: new Date().toISOString(),
          }]);
          await tx.order.create({
            data: {
              storeId: sid, customerId: customer.id, number: liveTarget, channel: 'import', timeline,
              ...data,
              ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
              items: { create: items },
            } as any,
          });
          if (decrementStock) {
            for (const i of row.items) {
              const hit = i.sku ? bySku.get(i.sku.toLowerCase()) : undefined;
              if (!hit) { rowWarnings.push(`Order ${row.number}: no product with SKU "${i.sku || i.title}" — stock not decremented for that item.`); continue; }
              // bySku is a pre-import snapshot: re-validate inside the tx
              // that this product/variant still owns the SKU in THIS store,
              // so a SKU edit/delete during the import cannot move stock
              // on the wrong product.
              const stillOwns = hit.variantId
                ? await tx.variant.findFirst({
                    where: { id: hit.variantId, productId: hit.productId,
                      sku: { equals: i.sku, mode: 'insensitive' },
                      product: { storeId: sid } }, select: { id: true },
                  }).catch(() => null)
                : await tx.product.findFirst({
                    where: { id: hit.productId, storeId: sid,
                      sku: { equals: i.sku, mode: 'insensitive' } }, select: { id: true },
                  }).catch(() => null);
              if (!stillOwns) {
                rowWarnings.push(`Order ${row.number}: SKU "${i.sku}" changed during import — stock not decremented for that item.`);
                continue;
              }
              let variantMoved = false;
              if (hit.variantId) {
                const r = await tx.variant.updateMany({
                  where: { id: hit.variantId, productId: hit.productId, stock: { gte: i.quantity } },
                  data: { stock: { decrement: i.quantity } },
                });
                if (!r.count) {
                  rowWarnings.push(`Order ${row.number}: not enough stock for SKU "${i.sku || i.title}" — stock not decremented for that item.`);
                  continue;
                }
                variantMoved = true;
              }
              const r = await tx.product.updateMany({
                where: { id: hit.productId, storeId: sid, stock: { gte: i.quantity } },
                data: { stock: { decrement: i.quantity } },
              });
              if (!r.count) {
                if (variantMoved) await tx.variant.updateMany({
                  where: { id: hit.variantId, productId: hit.productId },
                  data: { stock: { increment: i.quantity } },
                });
                rowWarnings.push(`Order ${row.number}: not enough stock for SKU "${i.sku || i.title}" — stock not decremented for that item.`);
              }
            }
          }
        }, { timeout: 30000, maxWait: 10000 });
        warnings.push(...rowWarnings);
        created++; done = true;
      } catch (e: any) {
        // Unique race outside the import lock (e.g. checkout creating the
        // customer): retry once — the re-check above then links/skips
        // correctly instead of erroring the row.
        // Cross-store number race: another store claimed the raw number
        // after our plan snapshot. Retry once under the deterministic
        // -<slug> suffix (the in-tx re-check validates that target too)
        // instead of dropping the order as a conflict.
        if (e?.message === 'DUPLICATE_RACE_OTHER'
          && liveTarget === row.number && attempt < 2) {
          liveTarget = suffixed(row.number);
          warnings.push(`Order ${row.number}: number was claimed during import — saved as ${liveTarget}.`);
          continue;
        }
        if (e?.code === 'P2002' && attempt === 0) continue;
        if (e?.message === 'DUPLICATE_RACE' || e?.message === 'DUPLICATE_RACE_OTHER' || e?.code === 'P2002') {
          conflicts.push({ number: row.number, reason: 'exists-race' });
        } else {
          errors.push(`Order ${row.number}: could not save.`);
        }
        skipped++; done = true;
      }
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
