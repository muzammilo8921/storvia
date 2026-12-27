import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { GiftBalanceCheck } from '@/components/gift-balance-check';

// Customer gift-card balance lookup (D10): enter code -> balance/expiry.
// Rate-limited preview API; checking never spends the card.
export const metadata = { title: 'Gift card balance dekhein', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const store = await getStore(storeSlug).catch(() => null);
  if (!store) notFound();
  const currency = parseJSON<any>((store as any).settings, defaultSettings).currency || 'Rs';
  return <div className="card" style={{ maxWidth: 520, margin: 'clamp(12px,4vw,24px) auto' }}>
    <h1 style={{ marginTop: 0 }}>Gift card ka balance</h1>
    <GiftBalanceCheck slug={storeSlug} currency={currency} />
  </div>;
}
