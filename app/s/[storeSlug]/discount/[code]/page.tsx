import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { normalizeCode, isExpired, isScheduled } from '@/lib/discounts';
import { DiscountShare } from '@/components/discount-share';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Discount code', robots: { index: false, follow: false } };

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
      <div className="card" style={{ maxWidth: 420, margin: 'clamp(16px,6vw,48px) auto', textAlign: 'center' }}>
        <p style={{ margin: 0, overflowWrap: 'anywhere' }}><b>{code || 'Discount code'}</b></p>
        <p className="muted">Ye code ab nahi chal raha — muddat khatam ho sakti hai ya code ghalat likha gaya hai. Baghair code ke bhi order ho jayega.</p>
        <a className="btn" style={{ minHeight: 52, justifyContent: 'center' }} href={`/s/${storeSlug}/shop`}>Shopping karein</a>
      </div>
    );
  }
  return <DiscountShare slug={storeSlug} code={code} />;
}
