import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sellerCtx, returnErrorResponse, caseDto, refundDto } from '@/lib/returns-http';
import { isOwnerAdmin } from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
export const dynamic = 'force-dynamic';
// GET queue (staff read-only) + pending payout list + reason report counts.
async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { ctx, error } = await sellerCtx(slug, false);
  if (error) return error;
  const status = new URL(req.url).searchParams.get('status') || '';
  const db: any = prisma;
  const [cases, pendingPayouts, byReason, byProduct] = await Promise.all([
    db.returnCase.findMany({ where: { storeId: ctx!.store.id, ...(status ? { status } : {}) },
      include: { lines: true, refunds: true, order: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.refund.findMany({ where: { storeId: ctx!.store.id, status: { in: ['pending', 'processing'] } },
      include: { order: { select: { id: true, number: true, email: true, name: true } } },
      orderBy: { createdAt: 'asc' }, take: 200 }),
    db.returnCase.groupBy({ by: ['reasonCode'], where: { storeId: ctx!.store.id }, _count: true }),
    db.returnLine.groupBy({ by: ['title'], where: { returnCase: { storeId: ctx!.store.id, status: { notIn: ['declined', 'cancelled'] } } },
      _sum: { qtyRequested: true }, orderBy: { _sum: { qtyRequested: 'desc' } }, take: 10 }),
  ]);
  const canSeeCode = isOwnerAdmin(ctx!.role);
  return NextResponse.json({ ok: true, cases: cases.map((c: any) => caseDto(c, canSeeCode)),
    pendingPayouts: pendingPayouts.map((r: any) => refundDto(r, canSeeCode)),
    report: { byReason: byReason.map((r: any) => ({ reasonCode: r.reasonCode, count: r._count })),
      topReturned: byProduct.map((r: any) => ({ title: r.title, qty: r._sum.qtyRequested || 0 })) } });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
