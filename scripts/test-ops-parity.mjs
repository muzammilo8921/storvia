#!/usr/bin/env node
// Ops parity engines: inventory forecast, packaging, fulfilment ops, backup
// manifest. Compiles the four pure libs with repo TypeScript, then asserts.
// Usage: node scripts/test-ops-parity.mjs
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = mkdtempSync(join(tmpdir(), 'storvia-ops-'));
execSync(`npx tsc lib/inventory-forecast.ts lib/packaging.ts lib/fulfilment-ops.ts lib/backup-manifest.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --skipLibCheck --esModuleInterop`,
  { cwd: ROOT, stdio: 'pipe' });
const F = await import(pathToFileURL(join(out, 'inventory-forecast.js')).href);
const P = await import(pathToFileURL(join(out, 'packaging.js')).href);
const O = await import(pathToFileURL(join(out, 'fulfilment-ops.js')).href);
const B = await import(pathToFileURL(join(out, 'backup-manifest.js')).href);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got=${JSON.stringify(got)} want=${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
};
const near = (name, got, want, tol = 0.05) => {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got=${got} want≈${want}`}`);
  ok ? pass++ : fail++;
};

// ---- Inventory forecast ----------------------------------------------------
// 300 sold / 30d = 10/day, stock 50, lead 7 + review 7 -> target ~140+safety
const fast = F.analyzeSku({ id: '1', sku: 'A', title: 'Fast', stock: 50, unitsSold: 300, periodDays: 30, price: 100, cost: 60 });
near('daily rate', fast.dailyRate, 10);
near('days of cover', fast.daysOfCover, 5);
near('sell-through %', fast.sellThroughPercent, 85.71);
eq('reorder status', fast.status, 'reorder_now');
eq('suggested covers lead+review', fast.suggestedOrderQty >= 90, true);
eq('value at cost', [fast.inventoryValue, fast.valueIsCost], [3000, true]);
near('z 95%', F.zForServiceLevel(0.95), 1.645, 0.01);
near('z 99%', F.zForServiceLevel(0.99), 2.326, 0.01);
const pack = F.analyzeSku({ id: '2', stock: 0, unitsSold: 60, periodDays: 30, packSize: 12, moq: 24 });
eq('out of stock + pack/MOQ rounding', [pack.status, pack.suggestedOrderQty % 12, pack.suggestedOrderQty >= 24], ['out_of_stock', 0, true]);
const dead = F.analyzeSku({ id: '3', stock: 40, unitsSold: 0, lastSoldDaysAgo: 200, price: 500 });
eq('dead stock', [dead.status, dead.suggestedOrderQty, dead.daysOfCover], ['dead_stock', 0, null]);
const incoming = F.analyzeSku({ id: '4', stock: 10, incoming: 500, unitsSold: 300, periodDays: 30 });
eq('incoming counts toward cover, no double order', incoming.suggestedOrderQty, 0);
const catalogue = F.forecastCatalogue([
  { id: 'a', stock: 100, unitsSold: 100, price: 100, dailySales: Array(14).fill(7) },
  { id: 'b', stock: 100, unitsSold: 10, price: 100 },
  { id: 'c', stock: 100, unitsSold: 1, price: 100, dailySales: [0, 0, 20, 0, 0, 0, 15, 0, 0, 0, 0, 25, 0, 0] },
]);
eq('ABC by revenue share', catalogue.map((r) => r.abc), ['A', 'B', 'C']);
eq('XYZ steady vs erratic', [catalogue[0].xyz, catalogue[2].xyz], ['X', 'Z']);
const pos = F.draftPurchaseOrders(F.forecastCatalogue([
  { id: 'x', sku: 'X', stock: 0, unitsSold: 90, periodDays: 30, cost: 10, supplier: 'Supplier One' },
  { id: 'y', sku: 'Y', stock: 0, unitsSold: 30, periodDays: 30, supplier: 'Supplier Two' },
]));
eq('draft POs grouped by supplier', pos.map((p) => p.supplier).sort(), ['Supplier One', 'Supplier Two']);
eq('PO cost only when cost known', pos.find((p) => p.supplier === 'Supplier Two').estimatedCost, null);

// ---- Packaging -------------------------------------------------------------
near('dimensional weight 60x45x40/5000', P.dimensionalWeightKg({ lengthCm: 60, widthCm: 45, heightCm: 40 }), 21.6);
eq('billable = max(actual, dim)', P.billableWeightKg(2, { lengthCm: 60, widthCm: 45, heightCm: 40 }), 21.6);
eq('rotation fit', P.fitsInBox(
  { lengthCm: 30, widthCm: 10, heightCm: 20, weightKg: 1 },
  { id: 'b', name: 'B', lengthCm: 20, widthCm: 30, heightCm: 10 }), true);
const packed = P.packOrder(
  [{ id: 'shoe', title: 'Shoes', lengthCm: 30, widthCm: 20, heightCm: 12, weightKg: 0.8, quantity: 2 }],
  P.STARTER_PACKAGES);
eq('two shoeboxes in one medium parcel', [packed.parcels.length, packed.parcels[0].box.id, packed.parcels[0].placements.length], [1, 'medium', 2]);
eq('placements do not overlap', (() => {
  const [a, b] = packed.parcels[0].placements;
  return a.x + a.lengthCm <= b.x || b.x + b.lengthCm <= a.x || a.y + a.widthCm <= b.y
    || b.y + b.widthCm <= a.y || a.z + a.heightCm <= b.z || b.z + b.heightCm <= a.z;
})(), true);
const unpackable = P.packOrder(
  [{ id: 'sofa', title: 'Sofa', lengthCm: 200, widthCm: 90, heightCm: 90, weightKg: 40 },
   { id: 'nodims', title: 'Mystery', lengthCm: 0, widthCm: 0, heightCm: 0, weightKg: 1 }],
  P.STARTER_PACKAGES);
eq('unpackable reported, not dropped', unpackable.unpackable.map((u) => u.id), ['sofa', 'nodims']);
const heavy = P.packOrder(
  [{ id: 'h', lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 9, quantity: 3 }],
  [{ id: 's', name: 'S', lengthCm: 25, widthCm: 20, heightCm: 10, emptyWeightKg: 0.1, maxWeightKg: 10 }]);
eq('max weight splits parcels', heavy.parcels.length, 3);
eq('validate packages rejects dupes', P.validatePackages([
  { name: 'Box', lengthCm: 1, widthCm: 1, heightCm: 1 },
  { name: 'box', lengthCm: 1, widthCm: 1, heightCm: 1 }]).ok, false);
// Fri 2026-12-25 10:00 UTC, cutoff 16, 1d processing, transit 2-3 business
// days, Sunday-only weekend (Sat works): ship Sat 26 -> arrive Tue 29–Wed 30
const promise = P.deliveryPromise({
  orderedAt: '2026-12-25T10:00:00Z', processingBusinessDays: 1,
  transitMinBusinessDays: 2, transitMaxBusinessDays: 3 });
eq('delivery promise skips Sunday', [promise.shipDate, promise.earliestDate, promise.latestDate],
  ['2026-12-26', '2026-12-29', '2026-12-30']);
const afterCutoff = P.deliveryPromise({
  orderedAt: '2026-12-25T18:00:00Z', cutoffHour: 16, processingBusinessDays: 0,
  transitMinBusinessDays: 1, transitMaxBusinessDays: 1, holidays: ['2026-12-26'] });
eq('after cutoff + holiday rolls forward', afterCutoff.shipDate, '2026-12-28');

// ---- Fulfilment ops ----------------------------------------------------------
const orders = [
  { id: 'o1', orderNumber: 101, createdAt: '2026-12-24T00:00:00Z', status: 'confirmed', items: [
    { title: 'Shirt', variantTitle: 'M', sku: 'SH-M', quantity: 2, price: 1500, binLocation: 'B2-03' },
    { title: 'Cap', sku: 'CAP', quantity: 1, price: 800, binLocation: 'A1-01' }] },
  { id: 'o2', orderNumber: 102, createdAt: '2026-12-25T00:00:00Z', status: 'pending', express: true, items: [
    { title: 'Shirt', variantTitle: 'M', sku: 'SH-M', quantity: 3, price: 1500, binLocation: 'B2-03' },
    { title: 'Gift wrap', quantity: 0 }] },
];
const pick = O.buildPickList(orders);
eq('pick list merges SKU across orders', pick.lines.find((l) => l.sku === 'SH-M').totalQuantity, 5);
eq('pick walk sorted by bin', pick.lines[0].sku, 'CAP');
eq('pick totals + exceptions', [pick.totalUnits, pick.totalOrders, pick.exceptions.length], [6, 2, 1]);
const slip = O.packingSlip(orders[0], { storeName: 'Test Store' });
eq('packing slip hides prices by default', ['unitPrice' in slip.lines[0], slip.totalUnits], [false, 3]);
eq('packing slip can show prices', O.packingSlip(orders[0], { hidePrices: false }).lines[0].lineTotal, 3000);
const now = new Date('2026-12-25T12:00:00Z');
eq('SLA breached after 24h', O.slaStatus(orders[0], now, 24).state, 'breached');
eq('SLA done orders excluded', O.dispatchQueue(
  [...orders, { id: 'o3', createdAt: '2026-12-20T00:00:00Z', status: 'shipped', items: [] }], now)
  .map((r) => r.order.id), ['o1', 'o2']);

// ---- Backup manifest ---------------------------------------------------------
eq('sha256 known vector', B.sha256Hex('abc'),
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
eq('canonical json sorts keys', B.canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
const backup = B.buildBackup({
  products: [{ id: 'p1', title: 'Shirt', apiKey: 'should-not-ship' }],
  orders: [{ id: 'o1', total: 1500 }],
  collections: [{ id: 'c1', title: 'New' }],
}, { storeSlug: 'test-store', exportedAt: '2026-12-25T00:00:00Z' });
eq('secrets stripped on build', backup.strippedPaths, ['products[0].apiKey']);
eq('manifest counts', [backup.manifest.totalRecords, backup.manifest.collections.products.count], [3, 1]);
eq('verify clean backup', B.verifyBackup(backup).ok, true);
const tampered = JSON.parse(JSON.stringify(backup));
tampered.data.products[0].title = 'Changed';
eq('verify catches tampering', B.verifyBackup(tampered).ok, false);
const withSecret = JSON.parse(JSON.stringify(backup));
withSecret.data.orders[0].password = 'x';
eq('verify rejects secret fields', B.verifyBackup(withSecret).errors.some((e) => e.includes('secret')), true);
const plan = B.restorePlan(backup, { excludeOrdersAndCustomers: true });
eq('restore plan order + clone exclusion',
  [plan.ok, plan.steps[0].collection, plan.steps.find((s) => s.collection === 'orders').action, plan.totalRecords],
  [true, 'collections', 'skip', 2]);
eq('restore plan refuses tampered file', B.restorePlan(tampered).ok, false);
const backup2 = B.buildBackup({ products: [{ id: 'p1' }, { id: 'p2' }], orders: [] });
eq('diff backups', B.diffBackups(backup, backup2).find((d) => d.collection === 'products'),
  { collection: 'products', before: 1, after: 2, change: 'changed' });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
