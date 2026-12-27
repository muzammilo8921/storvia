import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sellerCtx, returnErrorResponse, caseDto, refundDto } from '@/lib/returns-http';
import { isOwnerAdmin } from '@/lib/tenant';
import { createReturnCase, receiveCase, settleCase, loadOrder, orderReturnables, createRefundLedger } from '@/lib/returns-server';
import { toMinor } from '@/lib/returns';
import {jsonRoute} from '@/lib/api-error';
export const dynamic = 'force-dynamic';
const Line = z.object({ orderItemId: z.string().min(1), qty: z.number().int().min(0).max(999),
  restock: z.boolean().optional(), damagedQty: z.number().int().min(0).max(999).optional(),
  exchangeProductId: z.string().optional().default(''), exchangeVariant: z.string().max(200).optional().default(''),
  exchangeQty: z.number().int().min(0).max(999).optional() });
const Body = z.object({
  kind: z.enum(['return', 'exchange', 'refund_only', 'cancel_request']).default('return'),
  outcome: z.enum(['refund', 'store_credit', 'exchange', 'replacement']).default('refund'),
  reasonCode: z.string().max(40).optional().default('other'),
  reasonNote: z.string().max(500).optional().default(''),
  lines: z.array(Line).min(1).max(50),
  settle: z.boolean().optional().default(false),
  method: z.string().max(30).optional(),
  includeShipping: z.boolean().optional().default(false),
  includeTax: z.boolean().optional().default(false),
  restockingFeePercent: z.number().min(0).max(100).optional(),
  returnShippingFee: z.number().min(0).optional(),
  amountOverride: z.number().min(0).optional(),
  storeCreditAmount: z.number().min(0).optional(),
  idempotencyKey: z.string().max(120).optional(),
  note: z.string().max(500).optional().default(''),
});
async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { ctx, error } = await sellerCtx(slug, false);
  if (error) return error;
  try {
    const order = await loadOrder(ctx!.store.id, id);
    return NextResponse.json({ ok: true,
      cases: order.returnCases.map((c: any) => caseDto(c, isOwnerAdmin(ctx!.role))),
      refunds: (order.refunds || []).map((r: any) => refundDto(r, isOwnerAdmin(ctx!.role))),
      returnables: orderReturnables(order).map((r: any) => ({
        orderItemId: r.item.id, title: r.item.title, variant: r.item.variant,
        quantity: r.item.quantity, refundableQty: r.refundableQty, unitPaidMinor: r.unitPaidMinor })),
      refundedMinor: order.refundedMinor, paidMinor: order.paidMinor, currency: order.currency });
  } catch (e) { return returnErrorResponse(e); }
}
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { ctx, error } = await sellerCtx(slug, true);
  if (error) return error;
  const p = Body.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Choose items and quantities.' }, { status: 400 });
  try {
    const order = await (prisma as any).order.findFirst({ where: { id, storeId: ctx!.store.id } });
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    // Shipping/amount-only refund (no items): straight to the ledger.
    if (!p.data.lines.some(l => l.qty > 0) && p.data.amountOverride) {
      const refunds = await createRefundLedger({ store: ctx!.store, order, actor: ctx!.user.email,
        amountMinor: toMinor(p.data.amountOverride, order.currency || 'PKR'),
        method: p.data.method, reason: p.data.reasonNote, reasonCode: p.data.reasonCode,
        shippingMinor: p.data.includeShipping ? toMinor(order.shipping, order.currency || 'PKR') : 0,
        idempotencyKey: p.data.idempotencyKey, note: p.data.note });
      return NextResponse.json({ ok: true, refunds: refunds.map((r: any) => refundDto(r, true)) });
    }
    const created = await createReturnCase({ store: ctx!.store, orderId: id, createdBy: 'seller',
      kind: p.data.kind, outcome: p.data.outcome, reasonCode: p.data.reasonCode,
      reasonNote: p.data.reasonNote, lines: p.data.lines.filter(l => l.qty > 0) });
    if (!p.data.settle) return NextResponse.json({ ok: true, case: caseDto(created, true) });
    // Seller one-shot: items in hand -> receive (restock per line) -> settle.
    if (['return', 'exchange'].includes(p.data.kind) || p.data.lines.some(l => l.qty > 0 && l.restock)) {
      const byItem = new Map(p.data.lines.map(l => [l.orderItemId, l]));
      await receiveCase({ store: ctx!.store, caseId: created.id, actor: ctx!.user.email,
        lines: created.lines.map((l: any) => { const src: any = byItem.get(l.orderItemId) || {};
          const damaged = Math.min(l.qtyRequested, src.damagedQty || 0);
          return { lineId: l.id, qtyReceived: l.qtyRequested, qtyDamaged: damaged,
            qtyRestock: src.restock === false ? 0 : l.qtyRequested - damaged }; }) });
    }
    const cur = order.currency || 'PKR';
    const settled = await settleCase({ store: ctx!.store, caseId: created.id, actor: ctx!.user.email,
      method: p.data.method, includeShipping: p.data.includeShipping, includeTax: p.data.includeTax,
      restockingFeePercent: p.data.restockingFeePercent,
      returnShippingFeeMinor: p.data.returnShippingFee != null ? toMinor(p.data.returnShippingFee, cur) : undefined,
      amountOverrideMinor: p.data.amountOverride != null ? toMinor(p.data.amountOverride, cur) : null,
      storeCreditMinor: p.data.storeCreditAmount != null ? toMinor(p.data.storeCreditAmount, cur) : 0,
      idempotencyKey: p.data.idempotencyKey, note: p.data.note });
    return NextResponse.json({ ok: true, case: caseDto(settled.case, true), refunds: settled.refunds.map((r: any) => refundDto(r, true)),
      replacementOrder: (settled as any).replacementOrder ? { id: (settled as any).replacementOrder.id, number: (settled as any).replacementOrder.number, total: (settled as any).replacementOrder.total } : undefined });
  } catch (e) { return returnErrorResponse(e); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
