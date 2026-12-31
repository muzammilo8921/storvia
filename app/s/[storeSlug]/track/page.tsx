import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import OrderTracking from '@/components/order-tracking';
import { PaymentRetryForm } from '@/components/payment-retry';
import { whatsappConfig } from '@/lib/whatsapp';
import { hasApp } from '@/lib/apps';
import '../storefront-polish.css';
import {ShopperHelp} from '../shopper-help';

// Order tracking page (agent 88). Supports /s/<slug>/track?order=SV-… prefill
// (linked from confirmation / emails); mobile number ya email, dono chalte hain.
export const metadata={title:'Order track karein',robots:{index:false,follow:false}};
export default async function Page({ params, searchParams }: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const { storeSlug } = await params;
  const sp = await searchParams;
  const store = await getStore(storeSlug).catch(() => null);
  if (!store) notFound();
  const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77 duplicate param
  const initialNumber = firstParam(sp.order).slice(0, 64);
  return <><OrderTracking slug={storeSlug} storeName={store.name} initialNumber={initialNumber} whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''} />
    <PaymentRetryForm slug={storeSlug} initialNumber={initialNumber} codEnabled={(store.settingsObj as any)?.codEnabled===true} /><ShopperHelp slug={storeSlug} context="order tracking" whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''}/></>;
}
