import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { normalizeCode, isExpired, isScheduled } from '@/lib/discounts';
import { DiscountShare } from '@/components/discount-share';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Discount', robots: { index: false, follow: false } };

// Shareable auto-apply link: /s/[slug]/discount/[code]
// Valid codes are remembered client-side and applied at checkout; anything
// unknown/paused/scheduled/expired gets a plain glass notice, no leak of
// other codes.
export default async function Page({ params }: { params: Promise<{ storeSlug: string; code: string }> }) {
  const { storeSlug, code: raw } = await params;
  const store = await prisma.store.findUnique({ where: { slug: storeSlug }, select: { id: true, name: true } });
  if (!store) notFound();
  const code = normalizeCode(decodeURIComponent(raw));
  const disc = code.length >= 2
    ? await prisma.discount.findFirst({ where: { storeId: store.id, code, method: 'code' } })
    : null;
  const valid = !!disc && disc.active && !isScheduled(disc) && !isExpired(disc);
  if (!valid) {
    return (
      <div className="card" style={{ maxWidth: 420, margin: '48px auto', textAlign: 'center' }}>
        <p style={{ margin: 0 }}><b>{code || 'Discount'}</b></p>
        <p className="muted">This discount is not available.</p>
        <a className="btn" href={`/s/${storeSlug}/shop`}>Continue shopping</a>
      </div>
    );
  }
  return <DiscountShare slug={storeSlug} code={code} />;
}
