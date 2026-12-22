import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getStore } from '@/lib/store';
import { AbandonedRecover } from '@/components/abandoned-recover';

export const dynamic = 'force-dynamic';
export const metadata={title:'Recover your cart',robots:{index:false,follow:false}};

export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const store = await getStore(storeSlug);
  if (!store) notFound();
  return (
    <Suspense fallback={<div className="card" style={{ textAlign: 'center', padding: 50 }}><h2>Restoring your cart…</h2></div>}>
      <AbandonedRecover slug={storeSlug} />
    </Suspense>
  );
}
