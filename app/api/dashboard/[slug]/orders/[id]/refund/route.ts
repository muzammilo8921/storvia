import { NextResponse } from 'next/server';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sellerCtx, returnErrorResponse, caseDto, refundDto } from '@/lib/returns-http';
import { createReturnCase, receiveCase, settleCase, loadOrder, orderReturnables, createRefundLedger } from '@/lib/returns-server';
import { toMinor } from '@/lib/returns';
import {jsonRoute} from '@/lib/api-error';
export const dynamic = 'force-dynamic';
const Body = z.object({
  kind: z.enum(['refund', 'return']),
  amount: strictNumber(z.number()),
  reason: z.string().min(1).max(300),
  restock: z.boolean().optional().default(false),
  idempotencyKey: z.string().max(120).optional(),
});
// Legacy whole-order endpoint, now a thin wrapper over the refund ledger:
// partial amounts stay partial (partially_refunded), cumulative cap applies,
// COD becomes a pending payout, provider orders refund via the provider.
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { ctx, error } = await sellerCtx(slug, true);
  if (error) return error;
  const p = Body.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Choose refund/return, an amount and a reason.' }, { status: 400 });
  try {
    const order = await loadOrder(ctx!.store.id, id);
    if (order.status === 'draft')
      return NextResponse.json({ error: 'This is a draft order — convert or delete it instead of refunding.' }, { status: 409 });
    if (['cancelled', 'refunded', 'returned'].includes(order.status))
      return NextResponse.json({ error: `This order is already ${order.status}.` }, { status: 400 });
    const amountMinor = toMinor(p.data.amount, order.currency || 'PKR');
    if (amountMinor <= 0) return NextResponse.json({ error: 'Enter a refund amount greater than 0.' }, { status: 400 });
    const lines = orderReturnables(order)
      .filter((r: any) => r.refundableQty > 0)
      .map((r: any) => ({ orderItemId: r.item.id, qty: r.refundableQty }));
    if (!lines.length) {
      const refunds = await createRefundLedger({ store: ctx!.store, order, actor: ctx!.user.email,
        amountMinor, reason: p.data.reason, idempotencyKey: p.data.idempotencyKey });
      const updated = await (prisma as any).order.findFirst({ where: { id, storeId: ctx!.store.id } });
      return NextResponse.json({ ok: true, order: updated ? { ...updated, checkoutKey: null } : updated, refunds: refunds.map((r: any) => refundDto(r, true)) });
    }
    const created = await createReturnCase({ store: ctx!.store, orderId: id, createdBy: 'seller',
      kind: p.data.kind === 'return' ? 'return' : 'refund_only', outcome: 'refund',
      reasonCode: 'other', reasonNote: p.data.reason, lines });
    if (p.data.kind === 'return' || p.data.restock) {
      await receiveCase({ store: ctx!.store, caseId: created.id, actor: ctx!.user.email,
        lines: created.lines.map((l: any) => ({ lineId: l.id, qtyReceived: l.qtyRequested,
          qtyRestock: l.qtyRequested, qtyDamaged: 0 })) });
    }
    const settled = await settleCase({ store: ctx!.store, caseId: created.id, actor: ctx!.user.email,
      amountOverrideMinor: amountMinor, restockingFeePercent: 0, returnShippingFeeMinor: 0,
      idempotencyKey: p.data.idempotencyKey });
    const updated = await (prisma as any).order.findFirst({ where: { id, storeId: ctx!.store.id } });
    return NextResponse.json({ ok: true, order: updated ? { ...updated, checkoutKey: null } : updated, case: caseDto(settled.case, true), refunds: settled.refunds.map((r: any) => refundDto(r, true)) });
  } catch (e) { return returnErrorResponse(e); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
