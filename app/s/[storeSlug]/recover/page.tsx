import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import { AbandonedRecover } from '@/components/abandoned-recover';
import { hasApp } from '@/lib/apps';
import { whatsappConfig } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';
export const metadata={title:'Recover your cart',robots:{index:false,follow:false}};

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const store = await getStore(storeSlug);
  if (!store) notFound();
  return (
    <Suspense fallback={<div className="card" style={{ textAlign: 'center', padding: 'clamp(20px,5vw,50px) clamp(14px,4vw,50px)' }}><h2>Restoring your cart…</h2></div>}>
      <AbandonedRecover slug={storeSlug} currency={(store.settingsObj as any).currency||store.themeObj.currency||'Rs'} whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''} />
    </Suspense>
  );
}
