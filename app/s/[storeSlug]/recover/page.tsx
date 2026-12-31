import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import { AbandonedRecover } from '@/components/abandoned-recover';
import { hasApp } from '@/lib/apps';
import { whatsappConfig } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';
export const metadata={title:'Cart wapas layein',robots:{index:false,follow:false}};

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const store = await getStore(storeSlug);
  if (!store) notFound();
  return (
    <div className="sv-recover"><Suspense fallback={<div className="card" style={{ textAlign: 'center', padding: 'clamp(20px,5vw,50px) clamp(14px,4vw,50px)' }}><h2>Cart wapas la rahe hain…</h2><p className="muted">Ek minute — page band na karein.</p></div>}>
      <AbandonedRecover slug={storeSlug} currency={store.themeObj.currency||(store.settingsObj as any).currency||'Rs'} whatsappNumber={hasApp(store as any,'whatsapp')?whatsappConfig(store.settingsObj).number:''} />
    </Suspense></div>
  );
}
