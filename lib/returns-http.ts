import { NextResponse } from 'next/server';
import { requireStore } from './auth';
import { isOwnerAdmin, requireWritableStore } from './tenant';
import { ReturnError } from './returns-server';

/** Seller returns auth: staff may read the queue; money/decisions owner/admin.
 *  fulfil:true — refunds/returns work on every plan and after trial expiry. */
export async function sellerCtx(slug: string, write: boolean) {
  const ctx = await requireStore(slug);
  if (!ctx) return { error: NextResponse.json({ error: 'Not allowed' }, { status: 403 }) };
  if (write && !isOwnerAdmin(ctx.role))
    return { error: NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 }) };
  // Writes only: a suspended store blocks refunds/returns decisions, but
  // reads (GET queue/detail) stay available. fulfil:true only relaxes
  // plan-pause, never suspension (lib/tenant requireWritableStore).
  if (write) {
    const writable = requireWritableStore(ctx.store as any, { fulfil: true });
    if (!writable.ok) return { error: NextResponse.json({ error: writable.error, code: writable.code }, { status: writable.status }) };
  }
  return { ctx };
}
export function returnErrorResponse(e: any) {
  if (e instanceof ReturnError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error('[returns]', e);
  return NextResponse.json({ error: 'Could not complete that. Try again.' }, { status: 500 });
}
/** Refund DTO allowlist. storeCreditCode is a live bearer gift-card code:
 *  only owner/admin (the roles that can issue/settle refunds) may read it.
 *  Staff read the queue read-only, so handing them the code let any staff
 *  login redeem a customer's store credit. Internal fields
 *  (idempotencyKey, providerRef, actorEmail) never leave the server here. */
export const refundDto = (r: any, canSeeCode: boolean) => ({
  id: r.id, number: r.number, orderId: r.orderId, returnCaseId: r.returnCaseId,
  amountMinor: r.amountMinor, currency: r.currency, method: r.method, status: r.status,
  provider: r.provider, reason: r.reason, reasonCode: r.reasonCode,
  itemsMinor: r.itemsMinor, shippingMinor: r.shippingMinor, taxMinor: r.taxMinor,
  restockingFeeMinor: r.restockingFeeMinor, returnShippingFeeMinor: r.returnShippingFeeMinor,
  giftCardMinor: r.giftCardMinor,
  storeCreditCode: canSeeCode && r.method === 'store_credit' && r.status === 'paid' ? (r.storeCreditCode || '') : '',
  note: r.note, paidAt: r.paidAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
  ...(r.order ? { order: { id: r.order.id, number: r.order.number, email: r.order.email, name: r.order.name } } : {}),
});
export const caseDto = (c: any, canSeeCode = false) => ({
  id: c.id, number: c.number, kind: c.kind, status: c.status, outcome: c.outcome,
  reasonCode: c.reasonCode, reasonNote: c.reasonNote, photoUrl: c.photoUrl,
  instructions: c.instructions, declineReason: c.declineReason,
  returnTracking: c.returnTracking, createdBy: c.createdBy,
  replacementOrderId: c.replacementOrderId, balanceDueMinor: c.balanceDueMinor,
  createdAt: c.createdAt, receivedAt: c.receivedAt, completedAt: c.completedAt,
  order: c.order ? { id: c.order.id, number: c.order.number, email: c.order.email,
    name: c.order.name, total: c.order.total, currency: c.order.currency,
    status: c.order.status, paymentMethod: c.order.paymentMethod,
    paymentStatus: c.order.paymentStatus, refundedMinor: c.order.refundedMinor } : undefined,
  lines: (c.lines || []).map((l: any) => ({ ...l })),
  refunds: (c.refunds || []).map((r: any) => refundDto(r, canSeeCode)),
});
