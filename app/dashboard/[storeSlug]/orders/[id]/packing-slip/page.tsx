import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { OrderDocument } from '@/components/order-document';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ storeSlug: string; id: string }> }) {
  const { storeSlug, id } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const order = await prisma.order.findFirst({
    where: { id, storeId: ctx.store.id }, include: { items: true } });
  if (!order) notFound();
  return <OrderDocument kind="packing-slip" slug={storeSlug} store={ctx.store as any} order={order} />;
}
