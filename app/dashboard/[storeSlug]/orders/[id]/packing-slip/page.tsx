import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireStore } from '@/lib/auth';
import { OrderDocument } from '@/components/order-document';
export const dynamic = 'force-dynamic';
export const metadata={title:'Packing slip'}; // dec30-next99 own tab title (was layout default)
export default async function Page({ params }: { params: Promise<{ storeSlug: string; id: string }> }) {
  const { storeSlug, id } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  const order = await prisma.order.findFirst({
    where: { id, storeId: ctx.store.id }, include: { items: true } });
  if (!order) notFound();
  return <OrderDocument kind="packing-slip" slug={storeSlug} store={ctx.store as any} order={order} />;
}
