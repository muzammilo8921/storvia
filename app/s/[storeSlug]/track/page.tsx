import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import OrderTracking from '@/components/order-tracking';
import { PaymentRetryForm } from '@/components/payment-retry';
import { whatsappConfig } from '@/lib/whatsapp';
import { hasApp } from '@/lib/apps';
import '../storefront-polish.css';

// Order tracking page (agent 88). Supports /s/<slug>/track?order=SV-… prefill
// (linked from the confirmation page / order emails); email still required.
export const metadata={title:'Track your order',robots:{index:false,follow:false}};
export default async function Page({ params, searchParams }: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const { storeSlug } = await params;
  const sp = await searchParams;
  const store = await getStore(storeSlug).catch(() => null);
  if (!store) notFound();
  const initialNumber = typeof sp.order === 'string' ? sp.order.slice(0, 64) : '';
  return <><OrderTracking slug={storeSlug} storeName={store.name} initialNumber={initialNumber} whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''} />
    <PaymentRetryForm slug={storeSlug} initialNumber={initialNumber} /></>;
}
