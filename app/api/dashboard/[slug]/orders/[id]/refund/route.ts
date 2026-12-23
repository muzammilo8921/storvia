import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { validateRefund, refundNoteLine } from '@/lib/refunds';

export const dynamic = 'force-dynamic';

const Body = z.object({
  kind: z.enum(['refund', 'return']),
  amount: z.coerce.number(),
  reason: z.string().min(1).max(300),
  restock: z.boolean().optional().default(false),
});

// POST /api/dashboard/:slug/orders/:id/refund — owner/admin only.
// Records a refund/return: status + note + audit, optional restock.
// COD/bank money moves outside Storvia; no gateway is charged back here.
export async function POST(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!isOwnerAdmin(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Choose refund/return, an amount and a reason.' }, { status: 400 });

  const order = await prisma.order.findFirst({
    where: { id, storeId: ctx.store.id }, include: { items: true },
  });
  if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  const v = validateRefund({
    kind: p.data.kind, amount: p.data.amount, reason: p.data.reason,
    orderStatus: order.status, orderTotal: order.total,
  });
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  const restock = p.data.restock || v.kind === 'return';
  const note = [order.note, refundNoteLine(v.kind, v.amount, v.reason, ctx.user.email, restock)]
    .filter(Boolean).join(' ');
  // Conditional status flip: a concurrent refund/return cannot double-restock.
  const updated = await prisma.$transaction(async tx => {
    const r = await tx.order.updateMany({
      where: { id: order.id, storeId: ctx.store.id, status: order.status },
      data: { status: v.nextStatus, note },
    });
    if (r.count === 0) return null;
    if (restock) {
      for (const item of order.items) {
        if (!item.productId) continue;
        const prod = await tx.product.findFirst({
          where: { id: item.productId, storeId: ctx.store.id }, include: { variants: true },
        });
        if (!prod) continue;
        const variant = prod.variants.find(x => x.title === item.variant) || (prod.variants.length === 1 ? prod.variants[0] : null);
        if (variant) {
          await tx.variant.update({ where: { id: variant.id }, data: { stock: { increment: item.quantity } } });
          const vars = await tx.variant.findMany({ where: { productId: prod.id }, select: { stock: true } });
          await tx.product.update({ where: { id: prod.id }, data: { stock: vars.reduce((s, v) => s + Math.max(0, v.stock), 0) } });
        } else {
          await tx.product.update({ where: { id: prod.id }, data: { stock: { increment: item.quantity } } });
        }
      }
    }
    return tx.order.findUnique({ where: { id: order.id } });
  });
  if (!updated)
    return NextResponse.json({ error: 'Order status changed just now. Refresh and try again.' }, { status: 409 });
  await logActivity(ctx.user.email, `order.${v.kind}`,
    `${slug} ${order.number} amount=${v.amount} restock=${restock} reason=${v.reason}`);
  return NextResponse.json({ ok: true, order: updated });
}
