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
export const caseDto = (c: any) => ({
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
  refunds: (c.refunds || []).map((r: any) => ({ ...r })),
});
