import { requireStore } from '@/lib/auth';
import { isOwnerAdmin } from '@/lib/tenant';
import { ReturnsQueue } from '@/components/returns-queue';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Returns' };
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx) return null;
  return <div><h1 style={{ marginBottom: 4 }}>Returns & refunds</h1>
    <p className="muted">Customer requests, inspection, exchanges and payouts.</p>
    <ReturnsQueue slug={storeSlug} canWrite={isOwnerAdmin(ctx.role)} /></div>;
}
