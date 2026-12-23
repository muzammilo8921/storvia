#!/usr/bin/env node
// Backfill refund ledger for legacy one-shot refunded/returned orders
// (parity 05 migration check). Dry-run by default; --apply writes.
// Amount parsed from the legacy order-note audit line
// "[Refund 1234 on 2026-12-01 by x: reason]"; unparseable = full total
// (legacy flips were terminal). Idempotent via Refund.idempotencyKey.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');
const orders = await prisma.order.findMany({
  where: { status: { in: ['refunded', 'returned'] }, refundedMinor: 0 },
  select: { id: true, storeId: true, number: true, total: true, currency: true, note: true, giftCardAmount: true },
});
console.log(`${orders.length} legacy refunded/returned orders${apply ? '' : ' (dry run — pass --apply to write)'}`);
for (const o of orders) {
  const m = String(o.note || '').match(/\[(?:Refund|Return) ([\d.]+) on /);
  const exp = ['JPY', 'KRW', 'VND'].includes((o.currency || 'PKR').toUpperCase()) ? 0 : 2;
  const paidMinor = Math.round((o.total + (o.giftCardAmount || 0)) * 10 ** exp);
  const amountMinor = Math.min(paidMinor, m ? Math.round(Number(m[1]) * 10 ** exp) : paidMinor);
  console.log(`${o.number}: refundedMinor=${amountMinor} paidMinor=${paidMinor}${m ? '' : ' (note unparseable, assumed full)'}`);
  if (!apply) continue;
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: o.id }, data: { refundedMinor: amountMinor, paidMinor } });
    await tx.refund.upsert({
      where: { idempotencyKey: `legacy:${o.id}` },
      update: {},
      create: { storeId: o.storeId, orderId: o.id, number: `RF-LEGACY-${o.number}`,
        amountMinor, currency: o.currency || 'PKR', method: 'manual', status: 'paid',
        idempotencyKey: `legacy:${o.id}`, reason: 'Legacy refund backfill', paidAt: new Date() },
    });
  });
}
await prisma.$disconnect();
