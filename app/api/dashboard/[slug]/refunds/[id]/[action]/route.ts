import { NextResponse } from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import { sellerCtx, returnErrorResponse, refundDto } from '@/lib/returns-http';
import { markRefundPaid, releaseRefund } from '@/lib/returns-server';
import { prisma } from '@/lib/prisma';
import {jsonRoute} from '@/lib/api-error';
export const dynamic = 'force-dynamic';
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string; id: string; action: string }> }) {
  const { slug, id, action } = await params;
  const { ctx, error } = await sellerCtx(slug, true);
  if (error) return error;
  const body = (await readJsonCapped(req,1048576))??{};
  try {
    if (action === 'mark-paid') {
      const refund = await markRefundPaid({ store: ctx!.store, refundId: id,
        actor: ctx!.user.email, note: String(body?.note || '') });
      return NextResponse.json({ ok: true, refund: refundDto(refund, true) });
    }
    if (action === 'cancel') {
      const row: any = await (prisma as any).refund.findFirst({ where: { id, storeId: ctx!.store.id } });
      if (!row) return NextResponse.json({ error: 'Refund not found.' }, { status: 404 });
      if (row.status !== 'pending')
        return NextResponse.json({ error: `Only a pending payout can be cancelled (this one is ${row.status}).` }, { status: 409 });
      const refund = await releaseRefund(id, 'cancelled', String(body?.note || 'Cancelled by seller'));
      return NextResponse.json({ ok: true, refund: refundDto(refund, true) });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 404 });
  } catch (e) { return returnErrorResponse(e); }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
