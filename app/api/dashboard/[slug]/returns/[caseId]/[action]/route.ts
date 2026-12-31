import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { sellerCtx, returnErrorResponse, caseDto, refundDto } from '@/lib/returns-http';
import { decideCase, receiveCase, settleCase } from '@/lib/returns-server';
import { toMinor } from '@/lib/returns';
import {jsonRoute} from '@/lib/api-error';
export const dynamic = 'force-dynamic';
const Body = z.object({
  instructions: z.string().max(1000).optional().default(''),
  declineReason: z.string().max(500).optional().default(''),
  returnTracking: z.string().max(100).optional().default(''),
  lines: z.array(z.object({ lineId: z.string(), qtyReceived: z.number().int().min(0).max(999),
    qtyRestock: z.number().int().min(0).max(999), qtyDamaged: z.number().int().min(0).max(999) })).max(50).optional().default([]),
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
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string; caseId: string; action: string }> }) {
  const { slug, caseId, action } = await params;
  const { ctx, error } = await sellerCtx(slug, true);
  if (error) return error;
  const p = Body.safeParse((await readJsonCapped(req,1048576))??{});
  if (!p.success) return NextResponse.json({ error: 'Check the values and try again.' }, { status: 400 });
  try {
    if (action === 'approve' || action === 'decline') {
      const c = await decideCase({ store: ctx!.store, caseId,
        action: action === 'approve' ? 'approve' : 'decline',
        instructions: p.data.instructions, declineReason: p.data.declineReason, actor: ctx!.user.email });
      return NextResponse.json({ ok: true, case: caseDto(c, true) });
    }
    if (action === 'receive') {
      const c = await receiveCase({ store: ctx!.store, caseId, actor: ctx!.user.email,
        lines: p.data.lines, returnTracking: p.data.returnTracking });
      return NextResponse.json({ ok: true, case: caseDto(c, true) });
    }
    if (action === 'settle') {
      const existing: any = await (prisma as any).returnCase.findFirst({
        where: { id: caseId, storeId: ctx!.store.id }, include: { order: true } });
      if (!existing) return NextResponse.json({ error: 'Return not found.' }, { status: 404 });
      const cur = existing.order.currency || 'PKR';
      const settled = await settleCase({ store: ctx!.store, caseId, actor: ctx!.user.email,
        method: p.data.method, includeShipping: p.data.includeShipping, includeTax: p.data.includeTax,
        restockingFeePercent: p.data.restockingFeePercent,
        returnShippingFeeMinor: p.data.returnShippingFee != null ? toMinor(p.data.returnShippingFee, cur) : undefined,
        amountOverrideMinor: p.data.amountOverride != null ? toMinor(p.data.amountOverride, cur) : null,
        storeCreditMinor: p.data.storeCreditAmount != null ? toMinor(p.data.storeCreditAmount, cur) : 0,
        idempotencyKey: p.data.idempotencyKey, note: p.data.note });
      return NextResponse.json({ ok: true, case: caseDto(settled.case, true), refunds: settled.refunds.map((r: any) => refundDto(r, true)),
        replacementOrder: (settled as any).replacementOrder ? { id: (settled as any).replacementOrder.id, number: (settled as any).replacementOrder.number, total: (settled as any).replacementOrder.total } : undefined,
        ...((settled as any).warning ? { warning: (settled as any).warning } : {}) });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 404 });
  } catch (e) { return returnErrorResponse(e); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
