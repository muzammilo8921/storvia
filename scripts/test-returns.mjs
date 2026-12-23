#!/usr/bin/env node
// Returns/refunds unit tests (jan refunds-import test list, pure layer).
// Compiles lib/returns.ts (+ deps) with the repo TypeScript, then asserts.
// Usage: node scripts/test-returns.mjs
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = mkdtempSync(join(tmpdir(), 'storvia-returns-'));
execSync(`npx tsc lib/returns.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --skipLibCheck --esModuleInterop`,
  { cwd: ROOT, stdio: 'pipe' });
const R = await import(pathToFileURL(join(out, 'returns.js')).href);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got=${JSON.stringify(got)} want=${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
};

// Allocation with discount: 2 lines 1000x1 + 500x2, discount 200 -> paid 1800
const alloc = R.allocatePaid(
  [{ price: 1000, quantity: 1 }, { price: 500, quantity: 2 }],
  { subtotal: 2000, discount: 200, currency: 'PKR' });
eq('allocation sums to paid', alloc.reduce((s, a) => s + a.linePaidMinor, 0), 180000);
eq('allocation pro-rata', alloc.map(a => a.linePaidMinor), [90000, 90000]);
// Gift portion excluded from discount allocation (restored separately)
const allocGift = R.allocatePaid([{ price: 1000, quantity: 1 }],
  { subtotal: 1000, discount: 300, giftCardMinor: 30000, currency: 'PKR' });
eq('gift not double-counted in allocation', allocGift[0].linePaidMinor, 100000);

// Partial refund math with fees + shipping
const calc = R.computeRefund({ lines: [{ unitPaidMinor: 90000, qty: 1 }],
  shippingMinor: 25000, restockingFeePercent: 10, returnShippingFeeMinor: 5000 });
eq('partial refund math', calc.amountMinor, 90000 + 25000 - 9000 - 5000);
// Cumulative cap
eq('cumulative cap ok', R.cumulativeCheck(200000, 150000, 50000).ok, true);
eq('cumulative cap blocks over-refund', R.cumulativeCheck(200000, 150000, 50001).ok, false);
eq('zero refund blocked', R.cumulativeCheck(200000, 0, 0).ok, false);
// Partial keeps order live; full is terminal
eq('partial state', R.orderStateAfterRefund({ status: 'delivered', paymentStatus: 'paid',
  paidMinor: 200000, refundedMinor: 50000 }),
  { status: 'delivered', paymentStatus: 'partially_refunded' });
eq('full state', R.orderStateAfterRefund({ status: 'delivered', paymentStatus: 'partially_refunded',
  paidMinor: 200000, refundedMinor: 200000 }).status, 'refunded');
eq('returned state', R.orderStateAfterRefund({ status: 'delivered', paymentStatus: 'paid',
  paidMinor: 200000, refundedMinor: 200000, allLinesReturned: true }).status, 'returned');
// Refundable qty across cases; declined frees qty
eq('refundable qty', R.refundableQty(3, [
  { status: 'completed', qtyRequested: 1 }, { status: 'declined', qtyRequested: 1 },
  { status: 'requested', qtyRequested: 1 }]), 1);
// Window from delivery
eq('window inside', R.windowCheck({ windowDays: 7, deliveredAt: '2026-12-20T00:00:00Z',
  createdAt: '2026-12-18T00:00:00Z', now: new Date('2026-12-26T00:00:00Z') }).ok, true);
eq('window expired', R.windowCheck({ windowDays: 7, deliveredAt: '2026-12-20T00:00:00Z',
  createdAt: '2026-12-18T00:00:00Z', now: new Date('2026-12-28T00:00:00Z') }).ok, false);
eq('window unlimited', R.windowCheck({ windowDays: 0, createdAt: '2020-01-01', now: new Date() }).ok, true);
// Exchange difference both directions
eq('exchange balance due', R.exchangeDifference(90000, 120000),
  { diffMinor: 30000, balanceDueMinor: 30000, refundDueMinor: 0 });
eq('exchange refund due', R.exchangeDifference(120000, 90000).refundDueMinor, 30000);
// Gift split first
eq('gift split', R.giftSplit(50000, 30000, 10000), { giftMinor: 20000, restMinor: 30000 });
// Transitions
eq('transition requested->approved', R.canTransition('requested', 'approved'), true);
eq('transition declined terminal', R.canTransition('declined', 'approved'), false);
eq('transition completed terminal', R.canTransition('completed', 'approved'), false);
// Settings normalize clamps
const s = R.normalizeReturnSettings({ windowDays: -5, restockingFeePercent: 250, returnShippingPayer: 'bogus' });
eq('settings clamp', [s.windowDays, s.restockingFeePercent, s.returnShippingPayer], [0, 100, 'customer']);
// paidMinor legacy backfill includes gift
eq('paid legacy', R.paidMinorOf({ total: 700, giftCardAmount: 300, currency: 'PKR' }), 100000);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
